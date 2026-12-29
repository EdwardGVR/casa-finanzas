import { formatUSD } from "../../lib/format";
import type { LoanItem } from "./queries";
import type { Loan, LoanPerson } from "./schemas";

// Qué dice la imagen que se comparte de un préstamo.
//
// Va aparte del dibujo a propósito: aquí está todo lo que hay que acertar
// —los textos, las cifras y el estado—, y así se puede probar sin un canvas.
// `share-image.ts` solo se encarga de pintarlo.

export type LoanShareItem = {
  name: string;
  detail: string;
  payments: string[];
};

export type LoanShareCard = {
  person: string;
  emoji: string;
  color: string;
  /** El nombre con que se registró, si la persona se renombró después. */
  alias: string | null;
  status: string;
  paid: boolean;
  /** Vencido o incobrable: lo que conviene que salte a la vista. */
  alert: boolean;
  heading: string;
  amount: string;
  caption: string;
  dates: string;
  origin: string | null;
  notes: string | null;
  items: LoanShareItem[];
  filename: string;
};

const slug = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase() || "prestamo";

function statusLabel(loan: Loan, owed: boolean) {
  if (loan.status === "paid") return owed ? "Pagada" : "Pagado";
  if (loan.status === "written_off") return "Incobrable";
  return loan.overdue ? "Vencido" : "Activo";
}

export function loanShareCard(input: {
  loan: Loan;
  person?: LoanPerson | null;
  items?: LoanItem[];
  timezone: string;
}): LoanShareCard {
  const { loan, person, timezone } = input;
  const owed = loan.direction === "borrowed";
  const name = person?.name ?? loan.debtor;
  const registered = new Intl.DateTimeFormat("es-SV", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: timezone,
  });

  return {
    person: name,
    emoji: person?.emoji ?? (owed ? "💳" : "🤝"),
    color: person?.color ?? "#6542ac",
    alias: person && person.name !== loan.debtor ? loan.debtor : null,
    status: statusLabel(loan, owed),
    paid: loan.status === "paid",
    alert:
      loan.status === "written_off" ||
      (loan.status === "active" && loan.overdue),
    heading: owed ? "Pendiente por pagar" : "Pendiente por cobrar",
    amount: formatUSD(loan.pending),
    caption: owed
      ? `Te prestó ${formatUSD(loan.amount)} · Abonado ${formatUSD(loan.recovered)}`
      : `Prestado ${formatUSD(loan.lent)} · Recuperado ${formatUSD(loan.recovered)}`,
    dates:
      `Fecha: ${loan.date}` +
      (loan.expected_payment_date
        ? ` · ${owed ? "Pagar antes de" : "Pago esperado"}: ${loan.expected_payment_date}`
        : ""),
    origin:
      !owed && loan.source_account_name
        ? `Origen: ${loan.source_account_name}` +
          (loan.source_account_type === "credit_card"
            ? " · Tarjeta de crédito"
            : "")
        : null,
    notes: loan.notes?.trim() ? loan.notes.trim() : null,
    items: (input.items ?? []).map((item) => ({
      name: item.name,
      detail: `${item.quantity} × ${formatUSD(item.unitCents / 100)} · Pendiente ${formatUSD(item.pendingCents / 100)}`,
      payments: item.payments.map(
        (payment) =>
          `Abono ${formatUSD(payment.cents / 100)}` +
          (payment.date ? ` · Fecha del abono ${payment.date}` : "") +
          (payment.createdAt
            ? ` · Registrado ${registered.format(new Date(payment.createdAt))}`
            : ""),
      ),
    })),
    filename: `Quipu-prestamo-${slug(name)}-${loan.date}.png`,
  };
}
