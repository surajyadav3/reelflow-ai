"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { syncAdminFlag } from "@/services/admin-sync";

export type SetPasswordState = { error: string | null };

const schema = z
  .object({
    password: z.string().min(12, "Use at least 12 characters.").max(200),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "Passwords don't match.", path: ["confirm"] });

export async function setPassword(
  _prev: SetPasswordState,
  formData: FormData,
): Promise<SetPasswordState> {
  const admin = await requireAdmin();
  const parsed = schema.safeParse({
    password: formData.get("password"),
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid password." };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    const weak = error.code === "weak_password" || error.code === "same_password";
    return { error: weak ? error.message : "Could not set the password. Try the link again." };
  }

  if (!(await syncAdminFlag(admin.id, admin.email))) {
    return { error: "Password saved, but the database is not ready. Apply the migrations first." };
  }
  redirect("/dashboard");
}
