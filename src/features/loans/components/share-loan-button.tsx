"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Share2 } from "lucide-react";
import { getLoanItems } from "../actions";
import { loanShareCard } from "../share-card";
import type { Loan, LoanPerson } from "../schemas";

export function ShareLoanButton({
  loan,
  person,
  linked,
  timezone,
}: {
  loan: Loan;
  person?: LoanPerson | null;
  linked: boolean;
  timezone: string;
}) {
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    try {
      // El dibujo se carga solo al pedirlo: no hace falta en cada préstamo.
      const [{ shareLoanCard }, items] = await Promise.all([
        import("../share-image"),
        linked ? getLoanItems(loan.id) : Promise.resolve([]),
      ]);
      const result = await shareLoanCard(
        loanShareCard({ loan, person, items, timezone }),
      );
      if (result === "saved") toast.success("Imagen descargada.");
    } catch {
      toast.error("No se pudo crear la imagen.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={run}
      aria-label="Compartir como imagen"
      title="Compartir como imagen"
      className="bg-muted hover:bg-muted/70 text-muted-foreground inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md disabled:opacity-50"
    >
      <Share2 className="size-3.5" aria-hidden />
    </button>
  );
}
