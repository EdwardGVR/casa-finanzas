import { purchaseStatementDates } from "../finance/card-cycle";
import { statementCycleFor, type CycleDates } from "../finance/statement-label";

// Las compras de una tarjeta que todavía no sigues, con el corte en que caen.
//
// Vive aparte de la consulta porque la pestaña de reservas las pide también de
// corte en corte: la carga inicial y la de cada tramo posterior tienen que
// resolver el corte igual, y aquí se resuelve una sola vez.

export type PurchaseOption = {
  id: string;
  description: string;
  date: string;
  amount: number;
  due: { close: string; date: string; expected: string };
  loan: { lent: number; recovered: number; people: string[] } | null;
};

export type PurchaseLoans = Record<
  string,
  { lent: number; recovered: number; people: string[] }
>;

export function purchaseOptions(input: {
  rows: {
    id: string;
    description: string;
    amount: number | string;
    date: string;
  }[];
  /** Las que ya sigues: esas tienen su propia ficha y no se ofrecen. */
  followed: Set<string>;
  closingDay: number;
  paymentDay: number;
  cycleDates?: CycleDates[];
  statements?: { closesOn: string; dueOn: string }[];
  loans?: PurchaseLoans;
}): PurchaseOption[] {
  const { closingDay, paymentDay } = input;
  return input.rows
    .filter((row) => !input.followed.has(row.id))
    .map((row) => {
      const dates = purchaseStatementDates(
        row.date,
        closingDay,
        paymentDay,
        null,
      );
      const cycle = statementCycleFor(
        row.date,
        closingDay,
        input.cycleDates ?? [],
      );
      if (cycle) {
        dates.close = cycle.closesOn;
        if (cycle.dueOn) dates.due = cycle.dueOn;
      }
      return {
        id: row.id,
        description: row.description,
        date: row.date,
        amount: Number(row.amount),
        due: {
          close: dates.close,
          expected: cycle?.expectedClosesOn ?? dates.close,
          // La fecha que fijó el banco manda sobre la calculada.
          date:
            (input.statements ?? []).find(
              (item) => item.closesOn === dates.close,
            )?.dueOn ?? dates.due,
        },
        loan: input.loans?.[row.id] ?? null,
      };
    });
}
