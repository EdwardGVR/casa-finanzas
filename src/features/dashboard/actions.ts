"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireModule } from "@/features/permissions/queries";
import { DASHBOARD_SECTION_IDS } from "./sections";

const sectionId = z.enum(
  DASHBOARD_SECTION_IDS as unknown as [string, ...string[]],
);
const schema = z.object({
  order: z.array(sectionId).max(50),
  hidden: z.array(sectionId).max(50),
});

export async function saveDashboardLayout(input: {
  order: string[];
  hidden: string[];
}) {
  const { supabase, profile } = await requireModule("dashboard");
  const parsed = schema.safeParse(input);
  if (!parsed.success) return false;
  const unique = (list: string[]) => [...new Set(list)];
  const { error } = await supabase.from("dashboard_preferences").upsert(
    {
      user_id: profile.id,
      household_id: profile.household_id,
      card_order: unique(parsed.data.order),
      hidden: unique(parsed.data.hidden),
    },
    { onConflict: "user_id" },
  );
  if (error) return false;
  revalidatePath("/dashboard");
  return true;
}
