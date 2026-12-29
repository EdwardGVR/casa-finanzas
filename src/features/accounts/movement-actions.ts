"use server";

import { z } from "zod";
import { requireModule } from "@/features/permissions/queries";
import { canAccess } from "@/features/permissions/modules";
import { MOVEMENT_COLUMNS, type Movement } from "./movement-columns";

const input = z.object({
  account: z.string().uuid(),
  from: z.string().date(),
  to: z.string().date(),
});

/**
 * Los movimientos de un tramo concreto, para seguir hacia atrás sin cargar de
 * entrada todo el historial de la cuenta.
 */
export async function loadAccountMovements(
  values: z.input<typeof input>,
): Promise<Movement[]> {
  const parsed = input.safeParse(values);
  if (!parsed.success) return [];
  const { supabase, profile, permissions } = await requireModule("accounts");
  if (!canAccess(profile.role, permissions, "transactions", "view")) return [];
  const { account, from, to } = parsed.data;
  const { data, error } = await supabase
    .from("transactions")
    .select(MOVEMENT_COLUMNS)
    .eq("household_id", profile.household_id)
    .or(`account_id.eq.${account},destination_account_id.eq.${account}`)
    .gte("date", from)
    .lte("date", to)
    .order("date", { ascending: false });
  if (error) throw new Error("No se pudieron cargar los movimientos.");
  return (data ?? []).map((row) => ({ ...row, amount: Number(row.amount) }));
}
