import "server-only";
import { requireAdmin } from "@/lib/auth";
import { getDataMode, type DataMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { suggestForFile, type ProductMatch } from "@/services/catalog/matching";

export type MatchingFilter = "unlinked" | "linked" | "all";

export type MatchingRow = {
  id: string;
  driveFileId: string;
  fileName: string;
  mediaKind: "video" | "image";
  status: string;
  /** Captions are already written: a new link affects future captions only. */
  captioned: boolean;
  linked: {
    name: string;
    url: string;
    imageUrl: string | null;
    website: string;
    source: "filename" | "ai" | "manual" | null;
    confidence: number | null;
    removed: boolean;
  } | null;
  suggestions: ProductMatch[];
};

export type MatchingPageData = {
  mode: DataMode;
  filter: MatchingFilter;
  rows: MatchingRow[];
  productCount: number;
  threshold: number;
};

const LIMIT = 60;
const SUGGEST_FOR = 24;

export async function getMatchingPage(filter: MatchingFilter): Promise<MatchingPageData> {
  if (getDataMode() === "preview") return { mode: "preview", filter, rows: [], productCount: 0, threshold: 0.75 };
  await requireAdmin();
  const supabase = await createClient();

  let reels = supabase
    .from("reels")
    .select(
      "id, drive_file_id, file_name, media_kind, status, product_source, product_confidence, product_id, products(product_name, product_url, image_url, removed_at, product_websites(name)), generated_content(is_selected)",
    )
    .is("drive_removed_at", null)
    .neq("status", "rejected")
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (filter === "unlinked") reels = reels.is("product_id", null);
  if (filter === "linked") reels = reels.not("product_id", "is", null);

  const [reelsRes, productsRes, settingsRes] = await Promise.all([
    reels,
    supabase.from("products").select("id", { count: "exact", head: true }).is("removed_at", null),
    supabase.from("app_settings").select("match_confidence_threshold").single(),
  ]);
  if (reelsRes.error) throw new Error(`Could not load files: ${reelsRes.error.message}`);
  const productCount = productsRes.count ?? 0;

  let suggestBudget = productCount > 0 ? SUGGEST_FOR : 0;
  const rows = await Promise.all(
    reelsRes.data.map(async (r): Promise<MatchingRow> => {
      const p = r.products;
      const wantSuggestions = !r.product_id && suggestBudget-- > 0;
      return {
        id: r.id,
        driveFileId: r.drive_file_id,
        fileName: r.file_name,
        mediaKind: r.media_kind === "image" ? "image" : "video",
        status: r.status,
        captioned: r.generated_content.some((g) => g.is_selected),
        linked: p
          ? {
              name: p.product_name,
              url: p.product_url,
              imageUrl: p.image_url,
              website: p.product_websites?.name ?? "",
              source: r.product_source,
              confidence: r.product_confidence,
              removed: !!p.removed_at,
            }
          : null,
        suggestions: wantSuggestions ? await suggestForFile(supabase, r.file_name, 3).catch(() => []) : [],
      };
    }),
  );

  return {
    mode: "live",
    filter,
    rows,
    productCount,
    threshold: Number(settingsRes.data?.match_confidence_threshold ?? 0.75),
  };
}
