"use client";
import { useState } from "react";
import { Pencil } from "lucide-react";
import { useConfirmedAction } from "@/components/ui/use-confirmed-action";
import { clearCardCycleDates, saveCardCycleDates } from "../card-actions";

const field = "border-input bg-background h-9 w-full rounded-lg border px-2 text-sm";
const primary =
  "bg-primary text-primary-foreground h-9 rounded-lg px-3 text-sm font-medium disabled:opacity-50";
const ghost = "h-9 rounded-lg border px-3 text-sm disabled:opacity-50";

export type CycleOverride = {
  expectedClosesOn: string;
  closesOn: string;
  dueOn: string;
  note: string;
};

/**
 * Fechas reales de un corte. El día configurado en la tarjeta es la regla; los
 * bancos la mueven de un mes a otro, así que cada ciclo puede guardar la suya.
 */
export function CycleDatesForm({
  cardId,
  expected,
  closesOn,
  dueOn,
  override,
  editable,
}: {
  cardId: string;
  expected: string;
  closesOn: string;
  dueOn: string;
  override: CycleOverride | null;
  editable: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [save, saveAction, saving] = useConfirmedAction(saveCardCycleDates, undefined);
  const [reset, resetAction, resetting] = useConfirmedAction(clearCardCycleDates, undefined);
  const state = save ?? reset;

  if (!editable || !open)
    return (
      <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
        <span>
          Corte {closesOn} · Pago {dueOn}
        </span>
        {override && (
          <span
            className="bg-muted rounded-full px-2 py-0.5"
            title={override.note || `El banco movió este corte: tocaba el ${expected}.`}
          >
            ajustado
          </span>
        )}
        {editable && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="hover:text-foreground inline-flex items-center gap-1 underline underline-offset-2"
          >
            <Pencil aria-hidden className="size-3" />
            Ajustar fechas
          </button>
        )}
        {state?.ok && <span className="text-income">{state.ok}</span>}
      </div>
    );

  return (
    <div className="grid gap-2">
      <form action={saveAction} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="card_id" value={cardId} />
        <input type="hidden" name="expected" value={expected} />
        <label className="grid gap-1 text-xs">
          Corte
          <input type="date" name="closes_on" required defaultValue={closesOn} className={field} />
        </label>
        <label className="grid gap-1 text-xs">
          Pago
          <input type="date" name="due_on" required defaultValue={dueOn} className={field} />
        </label>
        <label className="grid min-w-40 flex-1 gap-1 text-xs">
          Nota (opcional)
          <input
            name="note"
            maxLength={240}
            defaultValue={override?.note ?? ""}
            placeholder="El banco movió el corte"
            className={field}
          />
        </label>
        <button className={primary} disabled={saving || resetting}>
          {saving ? "…" : "Guardar"}
        </button>
        <button type="button" className={ghost} onClick={() => setOpen(false)}>
          Cancelar
        </button>
      </form>
      {override && (
        <form action={resetAction}>
          <input type="hidden" name="card_id" value={cardId} />
          <input type="hidden" name="expected" value={expected} />
          <button className="text-muted-foreground hover:text-foreground text-xs underline underline-offset-2" disabled={saving || resetting}>
            {resetting ? "…" : `Volver a la fecha habitual (${expected})`}
          </button>
        </form>
      )}
      {state?.error && (
        <p role="alert" className="text-destructive text-xs">
          {state.error}
        </p>
      )}
      {state?.ok && (
        <p role="status" className="text-income text-xs">
          {state.ok}
        </p>
      )}
    </div>
  );
}
