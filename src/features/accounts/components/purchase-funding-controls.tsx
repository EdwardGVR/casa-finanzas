"use client";

import { useState } from "react";
import { Wallet } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MoneyInput } from "@/components/ui/money-input";
import { useConfirmedAction } from "@/components/ui/use-confirmed-action";
import { formatUSD } from "@/lib/format";
import { fundingRemaining, fundingState, type FundableRow } from "../funding";
import {
  releaseCardPurchaseFunding,
  reserveCardPurchase,
  setCardFundingAccount,
} from "../card-actions";

const input =
  "border-input bg-background h-10 w-full rounded-lg border px-3 text-sm";
const primary =
  "bg-primary text-primary-foreground h-10 rounded-lg px-4 text-sm font-medium disabled:opacity-50";

// El botón dice de un vistazo cómo va la compra, como la casilla del cuadro:
// sin reservar, lo que falta, o reservada del todo.
const styles: Record<string, string> = {
  none: "border-input hover:bg-muted border",
  partial:
    "border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  full: "border-income/40 bg-income/10 text-income border",
};

export function PurchaseFundingControls({
  cardId,
  purchase: track,
  fundingAccount,
  available,
  accounts,
  today,
  editable,
}: {
  cardId: string;
  purchase: FundableRow;
  fundingAccount: { id: string; name: string } | null;
  available: number;
  accounts: { id: string; name: string; type?: string }[];
  today: string;
  editable: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [suggested, setSuggested] = useState<number | null>(null);
  const [state, action, pending] = useConfirmedAction(
    (
      previous: Awaited<ReturnType<typeof reserveCardPurchase>>,
      form: FormData,
    ) => {
      form.set("request_id", crypto.randomUUID());
      return reserveCardPurchase(previous, form);
    },
    undefined,
  );
  const [released, release] = useConfirmedAction(
    releaseCardPurchaseFunding,
    undefined,
  );
  const status = fundingState(track.amount, track.funded);
  const left = fundingRemaining(track.amount, track.funded);
  const label =
    status === "full"
      ? "Reservado"
      : status === "partial"
        ? formatUSD(left)
        : "Reservar";
  const sources = accounts.filter(
    (account) =>
      account.id !== fundingAccount?.id &&
      (!account.type || ["cash", "checking", "savings"].includes(account.type)),
  );
  const name = (id: string) =>
    accounts.find((account) => account.id === id)?.name ?? "Cuenta";
  // Lo que ya te devolvieron de esta compra y todavía no has apartado.
  const fromLoan = track.loan ? Math.min(track.loan.recovered, left) : 0;

  if (!editable && status === "none") return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={!editable}
        aria-label={`Reserva de ${track.description || "la compra"}: ${
          status === "full"
            ? "completa"
            : status === "partial"
              ? `faltan ${formatUSD(left)}`
              : "sin reservar"
        }`}
        className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium tabular-nums disabled:opacity-60 ${styles[status]}`}
      >
        <Wallet className="size-4" aria-hidden />
        {label}
      </button>
      {status === "partial" && (
        <span className="text-muted-foreground text-xs tabular-nums">
          Reservado {formatUSD(track.funded)} de {formatUSD(track.amount)}
        </span>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[calc(100svh-2rem)] max-w-[calc(100%-1rem)] overflow-y-auto p-5 sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{track.description || "Compra"}</DialogTitle>
            <DialogDescription>
              Aparta el dinero de esta compra sin pagarle todavía a la tarjeta.
            </DialogDescription>
          </DialogHeader>

          <dl className="grid grid-cols-3 gap-2 text-center text-sm">
            {[
              ["Monto", track.amount, "bg-muted"],
              ["Reservado", track.funded, "bg-income/10 text-income"],
              [
                "Restante",
                left,
                "bg-amber-500/10 text-amber-700 dark:text-amber-300",
              ],
            ].map(([title, value, tone]) => (
              <div
                key={String(title)}
                className={`rounded-lg px-2 py-1.5 ${tone}`}
              >
                <dt className="text-xs">{String(title)}</dt>
                <dd className="font-semibold tabular-nums">
                  {formatUSD(Number(value))}
                </dd>
              </div>
            ))}
          </dl>

          {track.loan && (
            <div className="rounded-xl border border-dashed p-3 text-sm">
              <p>
                Prestada a {track.loan.people.join(", ")}:{" "}
                <strong className="tabular-nums">
                  {formatUSD(track.loan.lent)}
                </strong>
                , ya te devolvieron{" "}
                <strong className="tabular-nums">
                  {formatUSD(track.loan.recovered)}
                </strong>
                .
              </p>
              {fromLoan > 0 && (
                <button
                  type="button"
                  onClick={() => setSuggested(fromLoan)}
                  className="text-primary mt-1 text-xs underline-offset-4 hover:underline"
                >
                  Reservar lo que ya te devolvieron ({formatUSD(fromLoan)})
                </button>
              )}
            </div>
          )}

          {!fundingAccount ? (
            <p className="text-muted-foreground rounded-xl border border-dashed p-4 text-sm">
              Primero elige en <strong>Configurar tarjeta</strong> la cuenta
              donde juntas el dinero de esta tarjeta.
            </p>
          ) : left === 0 ? (
            <p className="text-income text-sm">
              Esta compra ya está reservada por completo.
            </p>
          ) : (
            <form action={action} className="grid gap-3">
              <input type="hidden" name="card_id" value={cardId} />
              <input
                type="hidden"
                name="transaction_id"
                value={track.transactionId}
              />
              <label className="grid gap-1 text-sm">
                Fecha
                <input
                  className={input}
                  type="date"
                  name="date"
                  min={track.date}
                  max={today}
                  defaultValue={today}
                  required
                />
              </label>
              <label className="grid gap-1 text-sm">
                Cuenta
                <select className={input} name="account_id" defaultValue="">
                  <option value="">
                    Ya está en {fundingAccount.name} · {formatUSD(available)}{" "}
                    libres
                  </option>
                  {sources.map((account) => (
                    <option key={account.id} value={account.id}>
                      Transferir desde {account.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                Monto
                <MoneyInput
                  name="amount"
                  key={suggested ?? "libre"}
                  defaultValue={(suggested ?? left).toFixed(2)}
                  max={left}
                  required
                />
              </label>
              <label className="grid gap-1 text-sm">
                Concepto
                <input
                  className={input}
                  name="description"
                  maxLength={240}
                  placeholder={`Reserva · ${track.description || "compra"}`}
                />
              </label>
              <label className="grid gap-1 text-sm">
                Notas
                <input className={input} name="notes" maxLength={500} />
              </label>
              <FundingHint
                fundingAccount={fundingAccount.name}
                available={available}
              />
              {state?.error && (
                <p role="alert" className="text-destructive text-sm">
                  {state.error}
                </p>
              )}
              <button className={primary} disabled={pending}>
                {pending ? "Guardando…" : "Reservar"}
              </button>
            </form>
          )}

          {track.funding.length > 0 && (
            <div className="space-y-2 border-t pt-3">
              <h4 className="text-sm font-medium">Reservas de esta compra</h4>
              {track.funding.map((row) => (
                <div
                  key={row.id}
                  className="flex items-center justify-between gap-3 text-sm"
                >
                  <span className="text-muted-foreground">
                    {row.date} · {formatUSD(row.amount)} ·{" "}
                    {row.transferId
                      ? `desde ${name(row.accountId)}`
                      : "del saldo de la cuenta"}
                  </span>
                  {editable && (
                    <form action={release}>
                      <input type="hidden" name="card_id" value={cardId} />
                      <input type="hidden" name="funding_id" value={row.id} />
                      <button className="text-muted-foreground hover:text-foreground text-xs underline-offset-4 hover:underline">
                        Liberar
                      </button>
                    </form>
                  )}
                </div>
              ))}
              {released?.error && (
                <p role="alert" className="text-destructive text-sm">
                  {released.error}
                </p>
              )}
              <p className="text-muted-foreground text-xs">
                Liberar quita la marca; la transferencia que movió el dinero se
                conserva.
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// El pie cambia según el modo elegido, para que nadie mueva dinero sin querer.
function FundingHint({
  fundingAccount,
  available,
}: {
  fundingAccount: string;
  available: number;
}) {
  return (
    <p className="text-muted-foreground text-xs">
      Si eliges una cuenta, se creará una transferencia hacia{" "}
      <strong>{fundingAccount}</strong>. Si dejas la primera opción, la reserva
      se toma de los {formatUSD(available)} que ya tienes libres ahí.
    </p>
  );
}

// La cuenta donde se junta el dinero de esta tarjeta, por ejemplo «Agrícola - Credit Cards».
export function CardFundingAccountForm({
  cardId,
  current,
  accounts,
}: {
  cardId: string;
  current: string | null;
  accounts: { id: string; name: string; type?: string }[];
}) {
  const [state, action, pending] = useConfirmedAction(
    setCardFundingAccount,
    undefined,
  );
  const options = accounts.filter(
    (account) => !account.type || account.type !== "credit_card",
  );
  return (
    <form
      action={action}
      className="grid gap-2 border-t pt-4 sm:grid-cols-[1fr_auto] sm:items-end"
    >
      <input type="hidden" name="card_id" value={cardId} />
      <label className="grid gap-1 text-sm">
        Cuenta donde reservas el dinero de esta tarjeta
        <select
          className={input}
          name="account_id"
          defaultValue={current ?? ""}
        >
          <option value="">Sin cuenta de reserva</option>
          {options.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
      </label>
      <button className={primary} disabled={pending}>
        {pending ? "…" : "Guardar"}
      </button>
      {state?.error && (
        <p role="alert" className="text-destructive text-sm sm:col-span-2">
          {state.error}
        </p>
      )}
    </form>
  );
}
