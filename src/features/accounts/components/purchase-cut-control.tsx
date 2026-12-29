"use client";

import { useActionState, useState } from "react";
import { CalendarSync } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { cutOptions } from "@/features/finance/purchase-cut";
import { statementLabel } from "@/features/finance/statement-label";
import { useStatementLabelFormat } from "@/lib/theme/use-statement-label";
import { setPurchaseCut } from "../card-actions";

// Mover una compra al corte en que el banco la cobró.
//
// No se toca la fecha de la compra: ocurrió cuando ocurrió, y cambiarla
// falsearía el gasto del mes, el saldo de ese día y cualquier informe. Lo que
// cambia es a qué corte pertenece, que es justo lo que el banco decidió de otra
// forma.

export function PurchaseCutControl({
  cardId,
  transactionId,
  description,
  date,
  closingDay,
  assignedClose,
  onMoved,
}: {
  cardId: string;
  transactionId: string;
  description: string;
  /** Fecha de la compra: de ella salen los cortes que se pueden elegir. */
  date: string;
  closingDay: number;
  /** El corte elegido a mano, si ya se movió. */
  assignedClose: string | null;
  /** Para que la lista se actualice sin recargar el tramo entero. */
  onMoved?: (closesOn: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const { format } = useStatementLabelFormat();
  const [state, submit, pending] = useActionState(
    async (previous: Awaited<ReturnType<typeof setPurchaseCut>>, form: FormData) => {
      const result = await setPurchaseCut(previous, form);
      if (result?.ok) {
        toast.success(result.ok);
        onMoved?.((form.get("closes_on") as string) || null);
        setOpen(false);
      }
      return result;
    },
    undefined,
  );
  const options = cutOptions(date, closingDay);
  const label = (close: string) => statementLabel(close, closingDay, format);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          title="Mover de corte"
          aria-label={`Mover de corte ${description || "la compra"}`}
          className={`hover:bg-muted flex size-8 shrink-0 items-center justify-center rounded-lg ${
            assignedClose ? "text-primary" : "text-muted-foreground"
          }`}
        >
          <CalendarSync className="size-4" aria-hidden />
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogTitle>Mover de corte</DialogTitle>
        <DialogDescription>
          {description || "Compra"} del {date}. La fecha de la compra no cambia:
          solo en qué corte te la cobra el banco.
        </DialogDescription>
        <form action={submit} className="grid gap-3">
          <input type="hidden" name="card_id" value={cardId} />
          <input type="hidden" name="transaction_id" value={transactionId} />
          <label className="grid gap-1 text-sm">
            Corte
            <select
              name="closes_on"
              key={assignedClose ?? ""}
              defaultValue={assignedClose ?? ""}
              className="border-input bg-background h-10 w-full rounded-lg border px-3 text-sm"
            >
              <option value="">
                El que toca por fecha
                {options[0] ? ` · ${label(options[0])}` : ""}
              </option>
              {options.map((close) => (
                <option key={close} value={close}>
                  {label(close)} · cierra el {close}
                </option>
              ))}
            </select>
          </label>
          <p className="text-muted-foreground text-xs">
            Hacia atrás no hay cortes que ofrecer: un banco puede retrasar un
            cobro, no cobrarlo antes de que compraras.
          </p>
          {state?.error && (
            <p role="alert" className="text-destructive text-sm">
              {state.error}
            </p>
          )}
          <button
            disabled={pending}
            className="bg-primary text-primary-foreground min-h-10 rounded-lg px-4 text-sm font-medium disabled:opacity-50"
          >
            {pending ? "Guardando…" : "Guardar"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
