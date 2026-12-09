/**
 * Public store catalogues — pure parsing and URL rules (unit tested).
 *
 * ReelFlow only reads what a store already publishes to everyone, with no
 * store tokens:
 *   Shopify      GET /products.json?limit=250&page=N
 *   WooCommerce  GET /wp-json/wc/store/v1/products?per_page=100&page=N  (Store API)
 * Prices, names and links come from the store itself — never invented.
 */

export type CatalogKind = "shopify" | "woocommerce";

export type CatalogProduct = {
  externalId: string;
  name: string;
  url: string;
  brand: string | null;
  category: string | null;
  description: string | null;
  price: number | null;
  currency: string | null;
  imageUrl: string | null;
  available: boolean | null;
};

export const PAGE_SIZE: Record<CatalogKind, number> = { shopify: 250, woocommerce: 100 };

const BLOCKED_HOST = /^(localhost|.*\.(local|localhost|internal|lan|home|corp))$/i;
const IP_LITERAL = /^(\d{1,3}(\.\d{1,3}){3}|\[[0-9a-f:.]+\])$/i;

/**
 * Normalise what the user typed into the store's origin (https://shop.example).
 * Only public https hostnames: no IP addresses, localhost or internal names,
 * so the server can't be pointed at private services.
 */
export function normaliseStoreUrl(input: string): { ok: true; origin: string } | { ok: false; error: string } {
  let raw = input.trim();
  if (!raw) return { ok: false, error: "Enter the store's web address." };
  if (!/^[a-z]+:\/\//i.test(raw)) raw = `https://${raw}`;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, error: "That isn't a valid web address." };
  }
  if (url.protocol !== "https:") return { ok: false, error: "Use the store's https:// address." };
  if (url.username || url.password) return { ok: false, error: "Remove the username/password from the address." };
  if (url.port && url.port !== "443") return { ok: false, error: "Use the store's normal address (no port)." };
  const host = url.hostname.toLowerCase();
  if (!host.includes(".") || BLOCKED_HOST.test(host) || IP_LITERAL.test(host)) {
    return { ok: false, error: "Use the store's public domain name, not an IP address or local name." };
  }
  return { ok: true, origin: `https://${host}` };
}

/** True when a URL (e.g. after redirects) still points at a public https host. */
export function isPublicHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === "https:" && host.includes(".") && !BLOCKED_HOST.test(host) && !IP_LITERAL.test(host);
  } catch {
    return false;
  }
}

export function catalogPath(kind: CatalogKind, page: number): string {
  return kind === "shopify"
    ? `/products.json?limit=${PAGE_SIZE.shopify}&page=${page}`
    : `/wp-json/wc/store/v1/products?per_page=${PAGE_SIZE.woocommerce}&page=${page}`;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };

/** HTML description → short plain text. */
export function htmlToText(html: unknown, max = 1000): string | null {
  if (typeof html !== "string") return null;
  const text = html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#?\w+);/g, (m, e: string) => ENTITIES[e.toLowerCase()] ?? (/^#\d+$/.test(e) ? String.fromCodePoint(Number(e.slice(1))) : m))
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null);
const httpsUrl = (v: unknown): string | null => {
  const s = str(v);
  if (!s) return null;
  const withScheme = s.startsWith("//") ? `https:${s}` : s;
  return /^https?:\/\//i.test(withScheme) ? withScheme : null;
};
const currencyCode = (v: unknown): string | null => {
  const s = str(v)?.toUpperCase() ?? null;
  return s && /^[A-Z]{3}$/.test(s) ? s : null;
};
const money = (v: number | null): number | null =>
  v === null || !Number.isFinite(v) || v < 0 || v >= 1e10 ? null : Math.round(v * 100) / 100;

/** Shopify /products.json → products. `currency` comes from the site's settings (Shopify doesn't say). */
export function parseShopifyProducts(json: unknown, origin: string, currency: string | null): CatalogProduct[] {
  const products = (json as { products?: unknown })?.products;
  if (!Array.isArray(products)) throw new Error("Not a Shopify products feed");
  const out: CatalogProduct[] = [];
  for (const p of products as Record<string, unknown>[]) {
    const id = str(p?.id);
    const name = str(p?.title);
    const handle = str(p?.handle);
    if (!id || !name || !handle) continue;
    const variants = Array.isArray(p.variants) ? (p.variants as Record<string, unknown>[]) : [];
    const prices = variants.map((v) => Number.parseFloat(String(v?.price ?? ""))).filter((n) => Number.isFinite(n));
    const availability = variants.map((v) => v?.available).filter((a): a is boolean => typeof a === "boolean");
    const images = Array.isArray(p.images) ? (p.images as Record<string, unknown>[]) : [];
    out.push({
      externalId: id,
      name: name.slice(0, 500),
      url: `${origin}/products/${encodeURIComponent(handle)}`,
      brand: str(p.vendor),
      category: str(p.product_type),
      description: htmlToText(p.body_html),
      price: money(prices.length ? Math.min(...prices) : null),
      currency: currencyCode(currency),
      imageUrl: httpsUrl(images[0]?.src),
      available: availability.length ? availability.some(Boolean) : null,
    });
  }
  return out;
}

/** WooCommerce Store API → products. Prices are in minor units with their currency. */
export function parseWooProducts(json: unknown): CatalogProduct[] {
  if (!Array.isArray(json)) throw new Error("Not a WooCommerce Store API feed");
  const out: CatalogProduct[] = [];
  for (const p of json as Record<string, unknown>[]) {
    const id = str(p?.id);
    const name = htmlToText(p?.name, 500);
    const url = httpsUrl(p?.permalink);
    if (!id || !name || !url) continue;
    const prices = (p.prices ?? {}) as Record<string, unknown>;
    const minor = typeof prices.currency_minor_unit === "number" ? prices.currency_minor_unit : 2;
    const rawPrice = Number.parseInt(String(prices.price ?? ""), 10);
    const images = Array.isArray(p.images) ? (p.images as Record<string, unknown>[]) : [];
    const categories = Array.isArray(p.categories) ? (p.categories as Record<string, unknown>[]) : [];
    out.push({
      externalId: id,
      name,
      url,
      brand: null,
      category: htmlToText(categories[0]?.name, 200),
      description: htmlToText(p.short_description) ?? htmlToText(p.description),
      price: money(Number.isFinite(rawPrice) ? rawPrice / 10 ** minor : null),
      currency: currencyCode(prices.currency_code),
      imageUrl: httpsUrl(images[0]?.src),
      available: typeof p.is_in_stock === "boolean" ? p.is_in_stock : null,
    });
  }
  return out;
}

export function parseCatalogPage(kind: CatalogKind, json: unknown, origin: string, currency: string | null): CatalogProduct[] {
  return kind === "shopify" ? parseShopifyProducts(json, origin, currency) : parseWooProducts(json);
}

// ── robots.txt ──────────────────────────────────────────────────────────────

type Rule = { allow: boolean; pattern: string };

function ruleMatches(pattern: string, path: string): boolean {
  if (pattern === "") return false;
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const regex = new RegExp(
    `^${body
      .split("*")
      .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
      .join(".*")}${anchored ? "$" : ""}`,
  );
  return regex.test(path);
}

/**
 * Whether robots.txt lets `userAgent` fetch `path` (RFC 9309: the most
 * specific group for the agent, else `*`; longest matching rule wins; allow
 * wins ties). An empty or missing robots.txt allows everything.
 */
export function robotsAllows(robotsTxt: string, path: string, userAgent: string): boolean {
  const agent = userAgent.toLowerCase();
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let current: { agents: string[]; rules: Rule[] } | null = null;
  let lastWasAgent = false;

  for (const rawLine of robotsTxt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const match = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!match) continue;
    const key = match[1]!.toLowerCase();
    const value = match[2]!.trim();
    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if ((key === "allow" || key === "disallow") && current) {
      current.rules.push({ allow: key === "allow", pattern: value });
      lastWasAgent = false;
    } else {
      lastWasAgent = false;
    }
  }

  const specific = groups.filter((g) => g.agents.some((a) => a !== "*" && agent.includes(a)));
  const chosen = specific.length ? specific : groups.filter((g) => g.agents.includes("*"));
  const rules = chosen.flatMap((g) => g.rules);

  let best: Rule | null = null;
  for (const rule of rules) {
    if (!ruleMatches(rule.pattern, path)) continue;
    if (!best || rule.pattern.length > best.pattern.length || (rule.pattern.length === best.pattern.length && rule.allow)) {
      best = rule;
    }
  }
  return best ? best.allow : true;
}
