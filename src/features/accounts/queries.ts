import "server-only";
import { requireModule } from "@/features/permissions/queries";
import { canAccess } from "@/features/permissions/modules";
import {
  cardStatementCycle,
  purchaseStatementDates,
} from "@/features/finance/card-cycle";
import {
  statementCycleFor,
  type CycleDates,
} from "@/features/finance/statement-label";
import { signCardImages } from "./card-image";
import { todayInTimeZone } from "@/features/recurring/processing";
import { initialFrom } from "./movement-window";
import { MOVEMENT_COLUMNS } from "./movement-columns";
import type { Database } from "@/lib/supabase/database.types";
import { accountIdSchema } from "./schemas";
import { collectPages } from "../exports/format";
import {
  installmentSettlementStatus,
  statementSettlementStatus,
  type CardStatementSummary,
} from "./card-settlement";

function shiftDay(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export type Account = Database["public"]["Tables"]["accounts"]["Row"];
// La foto propia llega firmada: el bucket es privado y la URL caduca.
export type AccountWithBalance = Account & {
  balance: number;
  card_image_url?: string | null;
};
export type TrackedPurchase = {
  id: string;
  transactionId: string;
  description: string;
  date: string;
  amount: number;
  paid: number;
  staged: boolean;
  funded: number;
  funding: {
    id: string;
    amount: number;
    date: string;
    accountId: string;
    transferId: string | null;
  }[];
  loan: { lent: number; recovered: number; people: string[] } | null;
  assignedClose: string | null;
  due: {
    date: string;
    bank: boolean;
    close: string;
    expected: string;
    settled: boolean;
  };
  applied: { paymentId: string; amount: number }[];
  plans: Pick<
    Database["public"]["Tables"]["staged_purchase_plans"]["Row"],
    | "id"
    | "account_id"
    | "planned_on"
    | "amount"
    | "fixed"
    | "automatic_transfer_id"
  >[];
};
export type PurchaseOption = {
  id: string;
  description: string;
  date: string;
  amount: number;
  due: { close: string; date: string; expected: string };
  loan: { lent: number; recovered: number; people: string[] } | null;
};
export type CardPaymentSummary = {
  id: string;
  date: string;
  amount: number;
  canCorrect: boolean;
  sources: { id: string; name: string; amount: number }[];
  allocations: { statementId: string; amount: number }[];
};

export async function getPurchasePaymentOptions(
  cardId: string,
  transactionId: string,
  date: string,
) {
  const { supabase, profile } = await requireModule("accounts", "edit");
  const [tracking, payments] = await Promise.all([
    supabase
      .from("card_purchase_tracks")
      .select("id,staged")
      .eq("household_id", profile.household_id)
      .eq("card_id", cardId)
      .eq("transaction_id", transactionId)
      .maybeSingle(),
    supabase
      .from("card_payments")
      .select("id,date,transactions(amount)")
      .eq("household_id", profile.household_id)
      .eq("card_id", cardId)
      .gte("date", date)
      .order("date", { ascending: false })
      .limit(50),
  ]);
  if (tracking.error || payments.error) return null;
  const track = tracking.data;
  const [links, scheduled, deadline] = await Promise.all([
    track &&
      supabase
        .from("card_purchase_track_payments")
        .select("card_payment_id,amount")
        .eq("track_id", track.id),
    track?.staged &&
      supabase
        .from("staged_purchase_plans")
        .select("id,planned_on,amount,account_id,fixed,automatic_transfer_id")
        .eq("track_id", track.id)
        .order("planned_on"),
    track?.staged &&
      supabase.rpc("staged_purchase_due_on", { p_track_id: track.id }),
  ]);
  if (
    links?.error ||
    (scheduled && scheduled.error) ||
    (deadline && deadline.error)
  )
    return null;
  const applied = links?.data ?? [];
  const confirmed = new Set(applied.map((payment) => payment.card_payment_id));
  const plans = (scheduled ? (scheduled.data ?? []) : []).filter(
    (plan) => !confirmed.has(plan.id),
  );
  return {
    track: track ? { id: track.id, staged: track.staged } : null,
    paid: applied.map((payment) => Number(payment.amount)),
    plans,
    dueOn: deadline ? deadline.data : null,
    payments: payments.data.map((payment) => ({
      id: payment.id,
      date: payment.date,
      amount: payment.transactions.reduce(
        (sum, row) => sum + Number(row.amount),
        0,
      ),
    })),
  };
}

export async function getAccounts() {
  const { supabase, profile, permissions } = await requireModule(
    "accounts",
    "view",
  );
  const [accountsResult, balancesResult] = await Promise.all([
    supabase
      .from("accounts")
      .select("*")
      .eq("household_id", profile.household_id)
      .order("is_archived")
      .order("sort_rank")
      .order("name"),
    supabase.rpc("account_balances"),
  ]);
  if (accountsResult.error || balancesResult.error)
    throw new Error("No se pudieron cargar las cuentas.");
  const balances = new Map(
    (balancesResult.data ?? []).map(({ account_id, balance }) => [
      account_id,
      Number(balance),
    ]),
  );
  const images = await signCardImages(
    supabase,
    (accountsResult.data ?? []).map((account) => account.card_image_path),
  );
  return {
    accounts: (accountsResult.data ?? []).map((account) => ({
      ...account,
      balance: balances.get(account.id) ?? Number(account.opening_balance),
      card_image_url: account.card_image_path
        ? (images.get(account.card_image_path) ?? null)
        : null,
    })),
    canEdit: profile.role === "admin" || permissions.accounts === "edit",
  };
}

export async function getAccount(id: string) {
  if (!accountIdSchema.safeParse(id).success) return null;
  const { supabase, profile, permissions } = await requireModule("accounts");
  const canEdit = canAccess(profile.role, permissions, "accounts", "edit");
  const record = await supabase
    .from("accounts")
    .select("*")
    .eq("id", id)
    .eq("household_id", profile.household_id)
    .maybeSingle();
  if (record.error) throw new Error("No se pudo cargar la cuenta.");
  if (!record.data)
    return {
      account: null,
      canEdit,
      statement: null,
      history: [],
      historyFrom: null,
    };
  const isCard = record.data.type === "credit_card";
  const accountData = isCard
    ? getAccounts().then(({ accounts }) => ({
        accounts,
        balance: accounts.find((row) => row.id === id)?.balance,
      }))
    : supabase
        .rpc("account_balances")
        .eq("account_id", id)
        .maybeSingle()
        .then(({ data, error }) => {
          if (error) throw new Error("No se pudo cargar el saldo.");
          return { accounts: [], balance: data?.balance };
        });
  const canViewTransactions = canAccess(
    profile.role,
    permissions,
    "transactions",
    "view",
  );
  // El historial se carga por períodos completos, no por número de filas: el
  // corte más viejo que se ve está entero y desde la pantalla se piden los
  // anteriores. La fecha de hoy en UTC basta para elegir el tramo; si la zona
  // del hogar va un día por detrás, solo cambia cuál es el período más antiguo
  // que entra, y los recientes siempre están.
  const historyFrom = initialFrom(
    new Date().toISOString().slice(0, 10),
    record.data.statement_closing_day,
  );
  const historyPromise = canViewTransactions
    ? supabase
        .from("transactions")
        .select(MOVEMENT_COLUMNS)
        .eq("household_id", profile.household_id)
        .or(`account_id.eq.${id},destination_account_id.eq.${id}`)
        .gte("date", historyFrom ?? "0001-01-01")
        .order("date", { ascending: false })
    : null;
  const timezonePromise = isCard
    ? supabase
        .from("households")
        .select("timezone")
        .eq("id", profile.household_id)
        .single()
    : null;
  const historyCategoriesPromise = canViewTransactions
    ? supabase
        .from("categories")
        .select("id,name,color,icon")
        .eq("household_id", profile.household_id)
    : null;
  const [
    { accounts, balance },
    historyResult,
    timezoneResult,
    historyCategoriesResult,
  ] = await Promise.all([
    accountData,
    historyPromise,
    timezonePromise,
    historyCategoriesPromise,
  ]);
  if (
    historyResult?.error ||
    timezoneResult?.error ||
    historyCategoriesResult?.error
  )
    throw new Error("No se pudo cargar el detalle de la cuenta.");
  const images = await signCardImages(supabase, [record.data.card_image_path]);
  const account = {
    ...record.data,
    balance: Number(balance ?? record.data.opening_balance),
    card_image_url: record.data.card_image_path
      ? (images.get(record.data.card_image_path) ?? null)
      : null,
  };
  let statement: {
    startsOn: string;
    closesOn: string;
    dueOn: string;
    balance: number;
    unpaid: number;
    future: number;
  } | null = null;
  let today = "";
  let firstClose = "";
  let plans: Database["public"]["Tables"]["card_installment_plans"]["Row"][] =
    [];
  let schedule: Database["public"]["Functions"]["card_installment_schedule"]["Returns"] =
    [];
  let categories: { id: string; name: string }[] = [];
  let statements: CardStatementSummary[] = [];
  let payments: CardPaymentSummary[] = [];
  let tracked: TrackedPurchase[] = [];
  let trackable: PurchaseOption[] = [];
  let cycleDates: (CycleDates & { note: string })[] = [];
  const canTransact = canAccess(
    profile.role,
    permissions,
    "transactions",
    "edit",
  );
  if (account.type === "credit_card" && timezoneResult?.data) {
    today = todayInTimeZone(new Date(), timezoneResult.data.timezone);
    // Cortes que el banco movió: mandan sobre el día fijo de la tarjeta.
    const adjusted = await supabase
      .from("card_cycle_dates")
      .select("expected_closes_on,closes_on,due_on,note")
      .eq("card_id", id)
      .order("expected_closes_on");
    if (adjusted.error)
      throw new Error("No se pudieron cargar los cortes ajustados.");
    cycleDates = (adjusted.data ?? []).map((row) => ({
      expectedClosesOn: row.expected_closes_on,
      closesOn: row.closes_on,
      dueOn: row.due_on,
      note: row.note,
    }));
    // Un corte reasignado a mano también sigue la fecha real de su ciclo.
    const byExpected = (expected: string) => {
      const match = cycleDates.find(
        (item) => item.expectedClosesOn === expected,
      );
      return match
        ? {
            closesOn: match.closesOn,
            dueOn: match.dueOn,
            expectedClosesOn: expected,
          }
        : { closesOn: expected, dueOn: null, expectedClosesOn: expected };
    };
    // El período también empieza donde terminó de verdad el ciclo anterior.
    const adjust = <
      T extends { startsOn: string; closesOn: string; dueOn: string },
    >(
      dates: T,
    ) => {
      const match = cycleDates.find(
        (item) => item.expectedClosesOn === dates.closesOn,
      );
      const before = cycleDates.find(
        (item) =>
          item.closesOn !== item.expectedClosesOn &&
          item.expectedClosesOn === shiftDay(dates.startsOn, -1),
      );
      if (!match && !before) return dates;
      return {
        ...dates,
        startsOn: before ? shiftDay(before.closesOn, 1) : dates.startsOn,
        closesOn: match?.closesOn ?? dates.closesOn,
        dueOn: match?.dueOn ?? dates.dueOn,
      };
    };
    const cycle = adjust(
      cardStatementCycle(
        today,
        account.statement_closing_day!,
        account.payment_due_day!,
      ),
    );
    const [
      balanceResult,
      unpaid,
      unbilled,
      loadedPlans,
      loadedSchedule,
      categoryResult,
      statementResult,
    ] = await Promise.all([
      supabase.rpc("account_balance_on", {
        p_account_id: id,
        p_date: cycle.closesOn,
      }),
      supabase.rpc("card_statement_unpaid", {
        p_account_id: id,
        p_close: cycle.closesOn,
        p_today: today,
      }),
      supabase.rpc("card_unbilled_installments", {
        p_card_id: id,
        p_date: cycle.closesOn,
      }),
      collectPages(async (offset, size) => {
        const result = await supabase
          .from("card_installment_plans")
          .select("*")
          .eq("card_id", id)
          .order("created_at")
          .order("id")
          .range(offset, offset + size - 1);
        if (result.error) throw new Error("No se pudieron cargar los planes.");
        return result.data;
      }),
      collectPages(async (offset, size) => {
        const result = await supabase
          .rpc("card_installment_schedule", {
            p_card_id: id,
            p_after: "0001-01-01",
            p_until: "9999-12-31",
          })
          .order("plan_id")
          .order("installment")
          .range(offset, offset + size - 1);
        if (result.error) throw new Error("No se pudieron cargar las cuotas.");
        return result.data;
      }),
      canTransact
        ? supabase
            .from("categories")
            .select("id,name")
            .eq("type", "expense")
            .eq("is_archived", false)
            .order("name")
        : null,
      supabase
        .from("card_statements")
        .select(
          "id,closes_on,due_on,app_total,bank_cash_due,note,card_statement_allocations(amount),card_statement_installments(id,plan_id,installment,close_date,due_date,amount,card_installment_payment_allocations(amount))",
        )
        .eq("card_id", id)
        .order("closes_on"),
    ]);
    if (balanceResult.error)
      throw new Error("No se pudo calcular el estado de cuenta.");
    const balance = balanceResult.data;

    if (
      unpaid.error ||
      unbilled.error ||
      categoryResult?.error ||
      statementResult.error
    )
      throw new Error("No se pudo calcular el pago mensual.");
    plans = loadedPlans;
    schedule = loadedSchedule;
    categories = categoryResult?.data ?? [];
    statements = (statementResult.data ?? []).map((item) => {
      const paid = (item.card_statement_allocations ?? []).reduce(
        (sum, allocation) => sum + Number(allocation.amount),
        0,
      );
      const bankDue = Number(item.bank_cash_due);
      return {
        id: item.id,
        closesOn: item.closes_on,
        dueOn: item.due_on,
        appTotal: Number(item.app_total),
        bankDue,
        paid,
        unpaid: Math.max(0, bankDue - paid),
        note: item.note,
        status: statementSettlementStatus({ bankDue, paid }),
        installments: (item.card_statement_installments ?? []).map((line) => {
          const linePaid = (
            line.card_installment_payment_allocations ?? []
          ).reduce((sum, allocation) => sum + Number(allocation.amount), 0);
          const amount = Number(line.amount);
          return {
            id: line.id,
            planId: line.plan_id,
            installment: line.installment,
            closeOn: line.close_date,
            dueOn: item.due_on,
            amount,
            paid: linePaid,
            needsReview:
              line.close_date !== item.closes_on ||
              (paid >= bankDue &&
                installmentSettlementStatus({ amount, paid: linePaid }) !==
                  "settled"),
            status:
              line.close_date !== item.closes_on
                ? "included"
                : installmentSettlementStatus({
                    amount,
                    paid: linePaid,
                  }),
          };
        }),
      };
    });
    statement = {
      ...cycle,
      balance: Math.max(0, Number(balance ?? 0) - Number(unbilled.data ?? 0)),
      unpaid: Number(unpaid.data ?? 0),
      future: schedule
        .filter((row) => row.close_date > cycle.closesOn)
        .reduce((sum, row) => sum + Number(row.amount), 0),
    };
    const monthEnd = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
    monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1);
    monthEnd.setUTCDate(0);
    firstClose = cardStatementCycle(
      monthEnd.toISOString().slice(0, 10),
      account.statement_closing_day!,
      account.payment_due_day!,
    ).closesOn;
    if (firstClose < today) {
      monthEnd.setUTCDate(1);
      monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 2);
      monthEnd.setUTCDate(0);
      firstClose = cardStatementCycle(
        monthEnd.toISOString().slice(0, 10),
        account.statement_closing_day!,
        account.payment_due_day!,
      ).closesOn;
    }
    if (canViewTransactions) {
      const loadedPayments = await supabase
        .from("card_payments")
        .select(
          "id,date,created_by,transactions(account_id,amount),card_statement_allocations(statement_id,amount)",
        )
        .eq("card_id", id)
        .order("date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(50);
      if (loadedPayments.error)
        throw new Error("No se pudo cargar el historial de pagos.");
      payments = (loadedPayments.data ?? []).map((payment) => ({
        id: payment.id,
        date: payment.date,
        amount: payment.transactions.reduce(
          (sum, tx) => sum + Number(tx.amount),
          0,
        ),
        canCorrect:
          canEdit &&
          canTransact &&
          (profile.role === "admin" || payment.created_by === profile.id),
        sources: payment.transactions.map((tx) => ({
          id: tx.account_id!,
          name:
            accounts.find((item) => item.id === tx.account_id)?.name ??
            "Cuenta",
          amount: Number(tx.amount),
        })),
        allocations: payment.card_statement_allocations.map((line) => ({
          statementId: line.statement_id,
          amount: Number(line.amount),
        })),
      }));
      // Abonos a compras: lo que falta se calcula aquí con los pagos vinculados.
      const [tracks, recent] = await Promise.all([
        supabase
          .from("card_purchase_tracks")
          .select("id,transaction_id,staged,assigned_closes_on")
          .eq("card_id", id),
        supabase
          .from("transactions")
          .select("id,description,amount,date")
          .eq("account_id", id)
          .eq("type", "expense")
          .eq("status", "posted")
          .order("date", { ascending: false })
          .limit(60),
      ]);
      if (tracks.error || recent.error)
        throw new Error("No se pudieron cargar los abonos a compras.");
      const [links, purchases, planned, reserved] = await Promise.all([
        tracks.data.length
          ? supabase
              .from("card_purchase_track_payments")
              .select("track_id,amount,card_payment_id")
              .in(
                "track_id",
                tracks.data.map((t) => t.id),
              )
          : Promise.resolve({ data: [], error: null }),
        tracks.data.length
          ? supabase
              .from("transactions")
              .select("id,description,amount,date")
              .in(
                "id",
                tracks.data.map((t) => t.transaction_id),
              )
          : Promise.resolve({ data: [], error: null }),
        tracks.data.some((track) => track.staged)
          ? supabase
              .from("staged_purchase_plans")
              .select(
                "id,track_id,account_id,planned_on,amount,fixed,automatic_transfer_id",
              )
              .in(
                "track_id",
                tracks.data
                  .filter((track) => track.staged)
                  .map((track) => track.id),
              )
              .order("planned_on")
          : Promise.resolve({ data: [], error: null }),
        tracks.data.length
          ? supabase
              .from("card_purchase_funding")
              .select("id,track_id,amount,funded_on,account_id,transfer_id")
              .in(
                "track_id",
                tracks.data.map((t) => t.id),
              )
              .order("funded_on")
          : Promise.resolve({ data: [], error: null }),
      ]);
      // Compras de esta tarjeta que le prestaste a alguien, con lo ya devuelto.
      const loans = canAccess(profile.role, permissions, "loans", "view")
        ? (((await supabase.rpc("card_purchase_loans", { p_card: id }))
            .data as Record<
            string,
            { lent: number; recovered: number; people: string[] }
          > | null) ?? {})
        : {};
      if (links.error || purchases.error || planned.error || reserved.error)
        throw new Error("No se pudieron cargar los abonos a compras.");
      tracked = tracks.data.flatMap((t) => {
        const tx = purchases.data?.find((x) => x.id === t.transaction_id);
        if (!tx) return [];
        const paid =
          (links.data ?? [])
            .filter((l) => l.track_id === t.id)
            .reduce((sum, l) => sum + Math.round(Number(l.amount) * 100), 0) /
          100;
        const dates = purchaseStatementDates(
          tx.date,
          account.statement_closing_day!,
          account.payment_due_day!,
          t.assigned_closes_on,
        );
        // Si el banco movió ese corte, su fecha real manda sobre la calculada.
        const cycle = t.assigned_closes_on
          ? byExpected(t.assigned_closes_on)
          : statementCycleFor(
              tx.date,
              account.statement_closing_day!,
              cycleDates,
            );
        if (cycle) {
          dates.close = cycle.closesOn;
          if (cycle.dueOn) dates.due = cycle.dueOn;
        }
        const exact = statements.find((item) => item.closesOn === dates.close);
        const applied = (links.data ?? [])
          .filter((item) => item.track_id === t.id)
          .map((item) => ({
            paymentId: item.card_payment_id,
            amount: Number(item.amount),
          }));
        const funding = (reserved.data ?? [])
          .filter((row) => row.track_id === t.id)
          .map((row) => ({
            id: row.id,
            amount: Number(row.amount),
            date: row.funded_on,
            accountId: row.account_id,
            transferId: row.transfer_id,
          }));
        const funded =
          funding.reduce((sum, row) => sum + Math.round(row.amount * 100), 0) /
          100;
        return [
          {
            id: t.id,
            transactionId: tx.id,
            description: tx.description,
            date: tx.date,
            amount: Number(tx.amount),
            paid,
            staged: t.staged,
            funded,
            funding,
            applied,
            assignedClose: t.assigned_closes_on,
            loan: loans[tx.id] ?? null,
            due: {
              date: exact?.dueOn ?? dates.due,
              bank: Boolean(exact),
              close: dates.close,
              expected: cycle?.expectedClosesOn ?? dates.close,
              settled: exact?.status === "settled",
            },
            plans: (planned.data ?? []).filter(
              (plan) =>
                plan.track_id === t.id &&
                !applied.some((payment) => payment.paymentId === plan.id),
            ),
          },
        ];
      });
      tracked.sort((a, b) => b.date.localeCompare(a.date));
      const followed = new Set(tracks.data.map((t) => t.transaction_id));
      trackable = (recent.data ?? [])
        .filter((tx) => !followed.has(tx.id))
        .map((tx) => {
          const dates = purchaseStatementDates(
            tx.date,
            account.statement_closing_day!,
            account.payment_due_day!,
            null,
          );
          const cycle = statementCycleFor(
            tx.date,
            account.statement_closing_day!,
            cycleDates,
          );
          if (cycle) {
            dates.close = cycle.closesOn;
            if (cycle.dueOn) dates.due = cycle.dueOn;
          }
          return {
            id: tx.id,
            description: tx.description,
            date: tx.date,
            amount: Number(tx.amount),
            due: {
              close: dates.close,
              expected: cycle?.expectedClosesOn ?? dates.close,
              date:
                statements.find((item) => item.closesOn === dates.close)
                  ?.dueOn ?? dates.due,
            },
            loan: loans[tx.id] ?? null,
          };
        });
    }
  }
  // Cuenta donde se aparta el dinero de esta tarjeta y lo que queda libre en ella.
  const fundingAccount = account.funding_account_id
    ? accounts.find((item) => item.id === account.funding_account_id)
    : undefined;
  const fundingAvailable = fundingAccount
    ? Number(
        (
          await supabase.rpc("funding_account_available", {
            p_account: fundingAccount.id,
            p_date: today,
          })
        ).data ?? 0,
      )
    : 0;
  return {
    account,
    canEdit,
    statement,
    history: historyResult?.data ?? [],
    historyFrom,
    historyCategories: historyCategoriesResult?.data ?? [],
    today,
    firstClose,
    plans,
    schedule,
    categories,
    statements,
    payments,
    tracked,
    trackable,
    canTransact,
    cycleDates,
    fundingAccount: fundingAccount
      ? { id: fundingAccount.id, name: fundingAccount.name }
      : null,
    fundingAvailable,
    paymentAccounts: accounts.filter(
      (item) => !item.is_archived && item.type !== "credit_card",
    ),
  };
}

export async function getBankNumbers(accountId?: string) {
  const { supabase } = await requireModule("accounts", "view");
  if (accountId && !accountIdSchema.safeParse(accountId).success)
    return new Map<string, string>();
  const query = supabase
    .from("bank_account_numbers")
    .select("account_id,account_number");
  const { data, error } = await (accountId
    ? query.eq("account_id", accountId)
    : query);
  if (error) throw new Error("No se pudieron cargar los números de cuenta.");
  return new Map(data.map((row) => [row.account_id, row.account_number]));
}
