"use client";
import { useState, useTransition } from "react";
import { useConfirmedAction } from "@/components/ui/use-confirmed-action";

import { CheckCircle2 } from "lucide-react";
import { MoneyInput } from "@/components/ui/money-input";
import { formatUSD } from "@/lib/format";
import {
  payTrackedPurchase,
  trackPurchase,
  untrackPurchase,
} from "../card-actions";
import { StagedPurchaseControls } from "./staged-purchase-controls";
import { PurchaseCutControl } from "./purchase-cut-control";
import { PurchaseFundingControls } from "./purchase-funding-controls";
import { CycleDatesForm, type CycleOverride } from "./cycle-dates-form";
import { fundingRemaining, fundingState, groupByStatement } from "../funding";
import {
  statementCloseFor,
  statementLabel,
} from "@/features/finance/statement-label";
import { useStatementLabelFormat } from "@/lib/theme/use-statement-label";
import { earlierWindow } from "../movement-window";
import { loadCardPurchases } from "../movement-actions";
import type {
  CardPaymentSummary,
  PurchaseOption,
  TrackedPurchase,
} from "../queries";

const field =
  "border-input bg-background h-10 w-full rounded-lg border px-3 text-sm";
const primary =
  "bg-primary text-primary-foreground h-10 rounded-lg px-4 text-sm font-medium disabled:opacity-50";

function Feedback({
  state,
}: {
  state: { error?: string; ok?: string } | undefined;
}) {
  if (state?.error)
    return (
      <p role="alert" className="text-destructive text-sm">
        {state.error}
      </p>
    );
  if (state?.ok)
    return (
      <p role="status" className="text-income text-sm">
        {state.ok}
      </p>
    );
  return null;
}

function PayForm({
  cardId,
  track,
  remaining,
  today,
  accounts,
}: {
  cardId: string;
  track: TrackedPurchase;
  remaining: number;
  today: string;
  accounts: { id: string; name: string }[];
}) {
  // Un id por envío (el botón se bloquea mientras procesa): el servidor ignora reintentos.
  const [state, action, pending] = useConfirmedAction(
    (prev: Awaited<ReturnType<typeof payTrackedPurchase>>, form: FormData) => {
      form.set("request_id", crypto.randomUUID());
      return payTrackedPurchase(prev, form);
    },
    undefined,
  );
  return (
    <form
      action={action}
      className="grid gap-2 sm:grid-cols-[1fr_1fr_1.4fr_auto] sm:items-end"
    >
      <input type="hidden" name="card_id" value={cardId} />
      <input type="hidden" name="track_id" value={track.id} />
      <label className="grid gap-1 text-xs">
        Abono
        <MoneyInput
          name="amount"
          type="number"
          inputMode="decimal"
          min="0.01"
          max={remaining}
          step="0.01"
          required
          defaultValue={remaining}
          key={remaining}
          className={field}
        />
      </label>
      <label className="grid gap-1 text-xs">
        Fecha
        <input
          type="date"
          name="date"
          max={today}
          defaultValue={today}
          required
          className={field}
        />
      </label>
      <label className="grid gap-1 text-xs">
        Sale de
        <select name="account_id" required defaultValue="" className={field}>
          <option value="" disabled>
            Elige una cuenta
          </option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      <button className={primary} disabled={pending}>
        {pending ? "…" : "Abonar"}
      </button>
      <div className="sm:col-span-4">
        <Feedback state={state} />
      </div>
    </form>
  );
}

/** Pestaña "Abonos": compras de la tarjeta a las que les vas abonando. */
export function CardTrackedPurchases({
  cardId,
  tracked,
  trackable,
  purchasesFrom,
  paymentAccounts,
  payments,
  today,
  editable,
  canTransact,
  fundingAccount,
  fundingAvailable,
  closingDay,
  cycleDates,
}: {
  cardId: string;
  closingDay: number;
  /** Desde cuándo están cargadas las compras que se ofrecen seguir. */
  purchasesFrom: string | null;
  cycleDates: CycleOverride[];
  tracked: TrackedPurchase[];
  trackable: PurchaseOption[];
  paymentAccounts: { id: string; name: string; type?: string }[];
  fundingAccount: { id: string; name: string } | null;
  fundingAvailable: number;
  payments: CardPaymentSummary[];
  today: string;
  editable: boolean;
  canTransact: boolean;
}) {
  const [state, action, pending] = useConfirmedAction(trackPurchase, undefined);
  const { format } = useStatementLabelFormat();
  const [cut, setCut] = useState<string | null>(null);
  const [options, setOptions] = useState(trackable);
  const [since, setSince] = useState(purchasesFrom);
  const [emptyRuns, setEmptyRuns] = useState(0);
  const [loading, startLoading] = useTransition();

  // Las compras ya seguidas se cargan todas; las que no, corte a corte.
  function older() {
    const window = since && earlierWindow(since, closingDay);
    if (!window) return;
    startLoading(async () => {
      const rows = await loadCardPurchases({
        card: cardId,
        from: window.from,
        to: window.to,
      });
      setSince(window.from);
      setEmptyRuns(rows.length ? 0 : emptyRuns + 1);
      if (!rows.length) return;
      setOptions((current) => [...current, ...rows]);
      setCut(rows[0].due.close);
    });
  }

  // Mover una compra de corte la saca de un grupo y la mete en otro: la lista
  // local se actualiza sola para no tener que recargar los tramos cargados.
  function moved(id: string, closesOn: string | null) {
    setOptions((current) =>
      current.map((option) =>
        option.id === id
          ? {
              ...option,
              moved: Boolean(closesOn),
              due: { ...option.due, close: closesOn ?? option.due.close },
            }
          : option,
      ),
    );
  }

  const open = tracked.filter((t) => t.paid < t.amount);
  const done = tracked.filter((t) => t.paid >= t.amount);
  // El corte muestra todos sus cargos: los que sigues y los que no.
  const rows = [
    ...[...open, ...done].map((t) => ({
      amount: t.amount,
      funded: t.funded,
      due: t.due,
      track: t,
      loose: null,
    })),
    ...options.map((p) => ({
      amount: p.amount,
      funded: 0,
      due: p.due,
      track: null,
      loose: p,
    })),
  ];
  const groups = groupByStatement(rows);
  // Se ve un corte a la vez; por defecto el más reciente.
  const current = groups.find((group) => group.close === cut) ?? groups[0];
  const label = (close: string) => statementLabel(close, closingDay, format);
  // Reservar sirve para juntar el dinero antes de pagarle al banco, así que
  // pasada la fecha de pago ya no hay nada que reservar: pagaste o no, pero
  // apartar deja de tener sentido. Por eso un corte vencido no anuncia un
  // restante, que se leería como algo pendiente de hacer. No se afirma que
  // esté pagado, porque eso solo lo sabe el estado del banco.
  const closed = (group: { due: string }) => group.due < today;
  return (
    <section className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold">Reservas del corte</h2>
        <p className="text-muted-foreground mt-1 text-sm">
          Reservar aparta el dinero de una compra en{" "}
          {fundingAccount?.name ?? "la cuenta que elijas"} sin pagarle todavía a
          la tarjeta. Los pagos al banco viven dentro de cada compra, plegados.
        </p>
      </div>

      {editable && (
        <form
          action={action}
          className="bg-card grid gap-2 rounded-2xl border p-4 sm:grid-cols-[1fr_auto] sm:items-end"
        >
          <input type="hidden" name="card_id" value={cardId} />
          <label className="grid gap-1 text-sm">
            Compra que quieres seguir de cerca
            <select
              name="transaction_id"
              required
              defaultValue=""
              className={field}
            >
              <option value="" disabled>
                {options.length
                  ? "Elige una compra"
                  : "No hay compras sin seguir en los cortes cargados"}
              </option>
              {options.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.date} · {p.description || "Compra"} · {formatUSD(p.amount)}
                </option>
              ))}
            </select>
          </label>
          <button className={primary} disabled={pending || !options.length}>
            {pending ? "…" : "Seguir compra"}
          </button>
          <div className="sm:col-span-2">
            <Feedback state={state} />
          </div>
        </form>
      )}

      {!tracked.length && (
        <p className="text-muted-foreground rounded-2xl border border-dashed p-8 text-center text-sm">
          Todavía no sigues ninguna compra.
        </p>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        {groups.length > 1 ? (
          <label className="grid gap-1 text-sm sm:max-w-xs sm:min-w-64 sm:flex-1">
            Corte
            <select
              className={field}
              value={current?.close ?? ""}
              onChange={(event) => setCut(event.target.value)}
            >
              {groups.map((group) => (
                <option key={group.close} value={group.close}>
                  {label(group.close)}
                  {closed(group) ? " · cerrado" : ""}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span />
        )}
        {since && (
          <div className="text-right">
            <button
              type="button"
              onClick={older}
              disabled={loading}
              className="bg-muted hover:bg-muted/70 min-h-9 rounded-lg px-3 text-sm font-medium disabled:opacity-50"
            >
              {loading ? "Cargando…" : "Cargar corte anterior"}
            </button>
            <p className="text-muted-foreground mt-1 text-xs">
              Cargado desde{" "}
              {statementLabel(
                statementCloseFor(since, closingDay) ?? since,
                closingDay,
                format,
              )}
              {emptyRuns >= 2 && ` · ${emptyRuns} cortes seguidos sin compras`}
            </p>
          </div>
        )}
      </div>

      {[current]
        .filter((group) => group !== undefined)
        .map((group) => (
          <section key={group.close} className="space-y-3">
            <header className="bg-muted/40 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-xl px-4 py-3">
              <div className="text-sm">
                <p className="font-semibold">
                  {label(group.close)}
                  {closed(group) && (
                    <span className="text-muted-foreground ml-2 text-xs font-normal">
                      cerrado · venció el {group.due}
                    </span>
                  )}
                </p>
                <CycleDatesForm
                  cardId={cardId}
                  expected={group.expected}
                  closesOn={group.close}
                  dueOn={group.due}
                  override={
                    cycleDates.find(
                      (cycle) => cycle.expectedClosesOn === group.expected,
                    ) ?? null
                  }
                  editable={editable}
                />
              </div>
              <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm tabular-nums">
                {[
                  ["Total", group.totals.total, ""],
                  ["Reservado", group.totals.reserved, "text-income"],
                  ...(closed(group)
                    ? []
                    : [
                        [
                          "Restante",
                          group.totals.remaining,
                          "text-amber-700 dark:text-amber-300",
                        ] as [string, number, string],
                      ]),
                ].map(([title, value, tone]) => (
                  <div key={String(title)} className="text-right">
                    <dt className="text-muted-foreground text-xs">
                      {String(title)}
                    </dt>
                    <dd className={`font-semibold ${tone}`}>
                      {formatUSD(Number(value))}
                    </dd>
                  </div>
                ))}
              </dl>
            </header>
            {group.purchases
              .slice()
              .sort((a, b) =>
                (b.track?.date ?? b.loose!.date).localeCompare(
                  a.track?.date ?? a.loose!.date,
                ),
              )
              .map((row) =>
                row.loose ? (
                  <LooseCharge
                    key={row.loose.id}
                    cardId={cardId}
                    closingDay={closingDay}
                    charge={row.loose}
                    onMoved={moved}
                    fundingAccount={fundingAccount}
                    available={fundingAvailable}
                    accounts={paymentAccounts}
                    today={today}
                    editable={editable && canTransact}
                  />
                ) : (
                  <TrackedArticle
                    key={row.track!.id}
                    track={row.track!}
                    cardId={cardId}
                    closingDay={closingDay}
                    fundingAccount={fundingAccount}
                    fundingAvailable={fundingAvailable}
                    paymentAccounts={paymentAccounts}
                    payments={payments}
                    today={today}
                    editable={editable}
                    canTransact={canTransact}
                  />
                ),
              )}
          </section>
        ))}
    </section>
  );
}

function TrackedArticle({
  track: t,
  cardId,
  closingDay,
  fundingAccount,
  fundingAvailable,
  paymentAccounts,
  payments,
  today,
  editable,
  canTransact,
}: {
  track: TrackedPurchase;
  cardId: string;
  closingDay: number;
  fundingAccount: { id: string; name: string } | null;
  fundingAvailable: number;
  paymentAccounts: { id: string; name: string; type?: string }[];
  payments: CardPaymentSummary[];
  today: string;
  editable: boolean;
  canTransact: boolean;
}) {
  const owed = Math.max(0, Math.round((t.amount - t.paid) * 100) / 100);
  // La barra sigue la reserva: en esta vista importa cuánto dinero ya apartaste.
  const left = fundingRemaining(t.amount, t.funded);
  const percent = Math.min(100, (t.funded / t.amount) * 100);
  const status = fundingState(t.amount, t.funded);
  return (
    <article className="bg-card space-y-3 rounded-2xl border p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate font-medium">{t.description || "Compra"}</h3>
          <p className="text-muted-foreground text-xs">
            {t.date}
            {t.moved && " · movida de corte"}
          </p>
        </div>
        {editable && canTransact && (
          <PurchaseCutControl
            cardId={cardId}
            transactionId={t.transactionId}
            description={t.description}
            date={t.date}
            closingDay={closingDay}
            assignedClose={t.assignedClose}
          />
        )}
        <p className="text-right">
          <span className="block text-lg font-semibold tabular-nums">
            {formatUSD(t.amount)}
          </span>
          {status === "full" ? (
            <span className="text-income text-xs">reservada</span>
          ) : (
            <span className="text-muted-foreground text-xs tabular-nums">
              faltan {formatUSD(left)}
            </span>
          )}
        </p>
      </div>
      <div
        className="bg-muted h-2 overflow-hidden rounded-full"
        role="progressbar"
        aria-label={`Reservado de ${t.description || "la compra"}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
      >
        <div
          className={`grow-x h-full rounded-full ${status === "full" ? "bg-income" : "bg-primary"}`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="text-muted-foreground text-sm tabular-nums">
        Reservado {formatUSD(t.funded)} de {formatUSD(t.amount)}
        {t.paid > 0 && (
          <>
            {" · "}
            <span className="text-income">
              <CheckCircle2 className="mr-1 inline size-3.5" aria-hidden />
              {owed === 0
                ? "pagada a la tarjeta"
                : `abonado ${formatUSD(t.paid)} a la tarjeta`}
            </span>
          </>
        )}
      </p>
      <PurchaseFundingControls
        cardId={cardId}
        purchase={t}
        fundingAccount={fundingAccount}
        available={fundingAvailable}
        accounts={paymentAccounts}
        today={today}
        editable={editable && canTransact}
      />
      {/* Pagarle a la tarjeta es otra cosa que reservar: va aparte y plegado. */}
      <details className="group border-t pt-3">
        <summary className="text-muted-foreground hover:text-foreground cursor-pointer text-sm">
          Pagos a la tarjeta y abonos programados
        </summary>
        <div className="mt-3 space-y-3">
          <p className="text-muted-foreground text-xs">
            Lo de aquí abajo sí le paga al banco o programa ese pago. Reservar
            solo aparta tu dinero.
          </p>
          {owed > 0 && editable && canTransact && (
            <PayForm
              cardId={cardId}
              track={t}
              remaining={owed}
              today={today}
              accounts={paymentAccounts}
            />
          )}
          <StagedPurchaseControls
            cardId={cardId}
            track={t}
            remaining={owed}
            accounts={paymentAccounts}
            payments={payments}
            today={today}
            canTransact={editable && canTransact}
          />
          {editable && (
            <form action={untrackPurchase}>
              <input type="hidden" name="card_id" value={cardId} />
              <input type="hidden" name="track_id" value={t.id} />
              <button className="text-muted-foreground hover:text-foreground text-xs underline-offset-4 hover:underline">
                {owed === 0
                  ? "Quitar de la lista"
                  : "Dejar de seguir (los pagos hechos se conservan)"}
              </button>
            </form>
          )}
        </div>
      </details>
    </article>
  );
}

// Un cargo del corte que todavía no sigues: se puede reservar igual, y al
// hacerlo pasa a seguirse solo.
function LooseCharge({
  cardId,
  closingDay,
  charge,
  fundingAccount,
  available,
  accounts,
  today,
  editable,
  onMoved,
}: {
  cardId: string;
  closingDay: number;
  charge: PurchaseOption;
  onMoved: (id: string, closesOn: string | null) => void;
  fundingAccount: { id: string; name: string } | null;
  available: number;
  accounts: { id: string; name: string; type?: string }[];
  today: string;
  editable: boolean;
}) {
  return (
    <div className="bg-card flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">
          {charge.description || "Compra"}
        </p>
        <p className="text-muted-foreground text-xs">
          {charge.date}
          {charge.moved && " · movida de corte"}
        </p>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-sm font-semibold tabular-nums">
          {formatUSD(charge.amount)}
        </span>
        {editable && (
          <PurchaseCutControl
            cardId={cardId}
            transactionId={charge.id}
            description={charge.description}
            date={charge.date}
            closingDay={closingDay}
            assignedClose={charge.moved ? charge.due.expected : null}
            onMoved={(closesOn) => onMoved(charge.id, closesOn)}
          />
        )}
        <PurchaseFundingControls
          cardId={cardId}
          purchase={{
            transactionId: charge.id,
            description: charge.description,
            date: charge.date,
            amount: charge.amount,
            funded: 0,
            funding: [],
            loan: charge.loan,
          }}
          fundingAccount={fundingAccount}
          available={available}
          accounts={accounts}
          today={today}
          editable={editable}
        />
      </div>
    </div>
  );
}
