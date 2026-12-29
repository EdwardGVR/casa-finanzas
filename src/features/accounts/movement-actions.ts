"use server";

import { z } from "zod";
import { requireModule } from "@/features/permissions/queries";
import { canAccess } from "@/features/permissions/modules";
import { MOVEMENT_COLUMNS, type Movement } from "./movement-columns";
import {
  purchaseOptions,
  type PurchaseLoans,
  type PurchaseOption,
} from "./purchase-options";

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

const purchases = z.object({
  card: z.string().uuid(),
  from: z.string().date(),
  to: z.string().date(),
});

/**
 * Las compras de un corte que todavía no sigues, para poder reservar sobre
 * cortes viejos sin cargarlos todos al abrir la tarjeta.
 */
export async function loadCardPurchases(
  values: z.input<typeof purchases>,
): Promise<PurchaseOption[]> {
  const parsed = purchases.safeParse(values);
  if (!parsed.success) return [];
  const { supabase, profile, permissions } = await requireModule("accounts");
  if (!canAccess(profile.role, permissions, "transactions", "view")) return [];
  const { card, from, to } = parsed.data;
  const account = await supabase
    .from("accounts")
    .select("statement_closing_day,payment_due_day")
    .eq("id", card)
    .eq("household_id", profile.household_id)
    .eq("type", "credit_card")
    .maybeSingle();
  if (account.error) throw new Error("No se pudo cargar la tarjeta.");
  const closingDay = account.data?.statement_closing_day;
  const paymentDay = account.data?.payment_due_day;
  if (!closingDay || !paymentDay) return [];

  const [rows, tracks, cycles, statements] = await Promise.all([
    supabase
      .from("transactions")
      .select("id,description,amount,date,statement_closes_on")
      .eq("account_id", card)
      .eq("type", "expense")
      .eq("status", "posted")
      .gte("date", from)
      .lte("date", to)
      .order("date", { ascending: false }),
    supabase
      .from("card_purchase_tracks")
      .select("transaction_id")
      .eq("card_id", card),
    supabase
      .from("card_cycle_dates")
      .select("expected_closes_on,closes_on,due_on")
      .eq("card_id", card),
    supabase
      .from("card_statements")
      .select("closes_on,due_on")
      .eq("card_id", card),
  ]);
  if (rows.error || tracks.error || cycles.error || statements.error)
    throw new Error("No se pudieron cargar las compras del corte.");

  const loans = canAccess(profile.role, permissions, "loans", "view")
    ? (((await supabase.rpc("card_purchase_loans", { p_card: card }))
        .data as PurchaseLoans | null) ?? {})
    : {};

  return purchaseOptions({
    rows: rows.data ?? [],
    followed: new Set((tracks.data ?? []).map((row) => row.transaction_id)),
    closingDay,
    paymentDay,
    cycleDates: (cycles.data ?? []).map((row) => ({
      expectedClosesOn: row.expected_closes_on,
      closesOn: row.closes_on,
      dueOn: row.due_on,
    })),
    statements: (statements.data ?? []).map((row) => ({
      closesOn: row.closes_on,
      dueOn: row.due_on,
    })),
    loans,
  });
}
