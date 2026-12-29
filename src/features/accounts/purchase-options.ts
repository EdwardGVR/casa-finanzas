import { purchaseCycle } from "../finance/purchase-cut";
import { type CycleDates } from "../finance/statement-label";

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
  /** Si su corte se eligió a mano en vez de deducirse de la fecha. */
  moved: boolean;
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
    statement_closes_on?: string | null;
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
      const cycle = purchaseCycle({
        date: row.date,
        closingDay,
        paymentDay,
        assignedClose: row.statement_closes_on,
        cycles: input.cycleDates,
        statements: input.statements,
      });
      return {
        id: row.id,
        description: row.description,
        date: row.date,
        amount: Number(row.amount),
        due: { close: cycle.close, expected: cycle.expected, date: cycle.due },
        moved: cycle.moved,
        loan: input.loans?.[row.id] ?? null,
      };
    });
}
