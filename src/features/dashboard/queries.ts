import "server-only";
import { requireModule } from "@/features/permissions/queries";
import { canAccess } from "@/features/permissions/modules";
import { loanSnapshotSchema } from "@/features/loans/schemas";
import { savingsSnapshotSchema } from "@/features/savings/schemas";
import { getAnalyticsToday } from "@/features/analytics/queries";
import { summarizeReservations } from "@/features/accounts/reservations";
import { statementSettlementStatus } from "@/features/accounts/card-settlement";
import type { CycleDates } from "@/features/finance/statement-label";
import { parseLayout, type DashboardLayout } from "./layout";
export async function getDashboardSavings() {
  const { supabase } = await requireModule("dashboard");
  const [loans, goals] = await Promise.all([
    supabase.rpc("loan_snapshot", { p_module: "dashboard" }),
    supabase.rpc("savings_snapshot", { p_module: "dashboard" }),
  ]);
  if (loans.error || goals.error)
    throw new Error("No se pudo cargar el resumen de préstamos y ahorro.");
  return {
    loans: loanSnapshotSchema.parse(loans.data),
    goals: savingsSnapshotSchema.parse(goals.data),
  };
}

// Reservas de todas las tarjetas. Devuelve null si el usuario no puede ver
// cuentas: la card no debe aparecer en vez de aparecer vacía.
export async function getDashboardReservations() {
  const { supabase, profile, permissions } = await requireModule("dashboard");
  if (!canAccess(profile.role, permissions, "accounts", "view")) return null;

  const [today, cards, tracks] = await Promise.all([
    getAnalyticsToday(),
    supabase
      .from("accounts")
      .select("id,name,statement_closing_day,payment_due_day")
      .eq("type", "credit_card")
      .eq("is_archived", false),
    supabase
      .from("card_purchase_tracks")
      .select("id,card_id,transaction_id"),
  ]);
  if (cards.error || tracks.error)
    throw new Error("No se pudo cargar el estado de las reservas.");
  const usable = (cards.data ?? []).flatMap((card) =>
    card.statement_closing_day && card.payment_due_day
      ? [
          {
            id: card.id,
            name: card.name,
            closingDay: card.statement_closing_day,
            paymentDay: card.payment_due_day,
          },
        ]
      : [],
  );
  const known = new Set(usable.map((card) => card.id));
  const rows = (tracks.data ?? []).filter((track) => known.has(track.card_id));
  if (!rows.length)
    return {
      total: 0,
      reserved: 0,
      remaining: 0,
      purchases: 0,
      cards: [],
      pending: [],
    };

  const [purchases, funding, settled, cycles] = await Promise.all([
    supabase
      .from("transactions")
      .select("id,description,amount,date,statement_closes_on")
      .in(
        "id",
        rows.map((track) => track.transaction_id),
      ),
    supabase
      .from("card_purchase_funding")
      .select("track_id,amount")
      .in(
        "track_id",
        rows.map((track) => track.id),
      ),
    // «Saldado» no es una columna: sale de comparar lo abonado con bank_cash_due.
    supabase
      .from("card_statements")
      .select(
        "card_id,closes_on,due_on,bank_cash_due,card_statement_allocations(amount)",
      )
      .in("card_id", [...known]),
    supabase
      .from("card_cycle_dates")
      .select("card_id,expected_closes_on,closes_on,due_on")
      .in("card_id", [...known]),
  ]);
  if (purchases.error || funding.error || settled.error || cycles.error)
    throw new Error("No se pudo cargar el estado de las reservas.");

  const amountByTrack = new Map<string, number>();
  for (const row of funding.data ?? [])
    amountByTrack.set(
      row.track_id,
      (amountByTrack.get(row.track_id) ?? 0) + Number(row.amount),
    );
  const byId = new Map((purchases.data ?? []).map((tx) => [tx.id, tx]));
  const byCard = new Map<string, CycleDates[]>();
  for (const row of cycles.data ?? [])
    byCard.set(row.card_id, [
      ...(byCard.get(row.card_id) ?? []),
      {
        expectedClosesOn: row.expected_closes_on,
        closesOn: row.closes_on,
        dueOn: row.due_on,
      },
    ]);

  return summarizeReservations({
    today,
    cards: usable,
    tracks: rows.flatMap((track) => {
      const tx = byId.get(track.transaction_id);
      return tx
        ? [
            {
              cardId: track.card_id,
              transactionId: tx.id,
              description: tx.description,
              date: tx.date,
              amount: Number(tx.amount),
              funded: amountByTrack.get(track.id) ?? 0,
              // El corte elegido a mano vive en la compra; el track solo lo
              // refleja para el SQL que ya lo leía.
              assignedClose: tx.statement_closes_on,
            },
          ]
        : [];
    }),
    statements: (settled.data ?? []).map((row) => {
      const paid = (row.card_statement_allocations ?? []).reduce(
        (sum, allocation) => sum + Number(allocation.amount),
        0,
      );
      return {
        cardId: row.card_id,
        closesOn: row.closes_on,
        dueOn: row.due_on,
        settled:
          statementSettlementStatus({
            bankDue: Number(row.bank_cash_due),
            paid,
          }) === "settled",
      };
    }),
    cycles: byCard,
  });
}

// Preferencia personal de Inicio. Si no hay fila, el catálogo manda tal cual.
export async function getDashboardLayout(): Promise<DashboardLayout> {
  const { supabase, profile } = await requireModule("dashboard");
  const { data } = await supabase
    .from("dashboard_preferences")
    .select("card_order,hidden")
    .eq("user_id", profile.id)
    .maybeSingle();
  return parseLayout(
    data ? { order: data.card_order, hidden: data.hidden } : null,
  );
}
