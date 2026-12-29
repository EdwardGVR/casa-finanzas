import { purchaseStatementDates } from "./card-cycle";
import {
  statementCloseFor,
  statementCycleFor,
  type CycleDates,
} from "./statement-label";

// A qué corte pertenece una compra de tarjeta.
//
// Normalmente lo dice su fecha, pero los bancos a veces cobran una compra en el
// corte siguiente al que le tocaba. Cuando eso pasa se guarda el corte a mano
// en `transactions.statement_closes_on` y es ese el que manda. La fecha de la
// compra no se toca: ocurrió cuando ocurrió.
//
// Vive aquí y no en cada consulta porque el corte se resuelve en cuatro sitios
// —la lista de movimientos, las compras por reservar, las que ya sigues e
// Inicio— y que uno se quedara atrás significaba ver la misma compra en dos
// cortes distintos según la pestaña.

export type PurchaseCycle = {
  /** Cierre real del corte, ya con los desplazamientos del banco aplicados. */
  close: string;
  /** Cierre del día fijo: la clave con la que se agrupan y se guardan. */
  expected: string;
  /** Fecha límite de pago de ese corte. */
  due: string;
  /** Si la fecha de pago la fijó el banco en un estado de cuenta. */
  bank: boolean;
  /** Si el corte se eligió a mano en vez de deducirse de la fecha. */
  moved: boolean;
};

function dayAfter(date: string) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString().slice(0, 10);
}

/**
 * Los cortes a los que se puede llevar una compra: el que le toca por fecha y
 * los siguientes.
 *
 * Hacia atrás no se ofrece ninguno. Un banco puede retrasar el cobro de una
 * compra, no cobrarla en un corte que cerró antes de que la compra existiera.
 */
export function cutOptions(date: string, closingDay: number, ahead = 3) {
  const first = statementCloseFor(date, closingDay);
  if (!first) return [];
  const options = [first];
  for (let step = 0; step < Math.max(0, ahead); step += 1) {
    const next = statementCloseFor(
      dayAfter(options[options.length - 1]),
      closingDay,
    );
    if (!next) break;
    options.push(next);
  }
  return options;
}

/**
 * El corte y la fecha de pago de una compra, con el corte elegido a mano por
 * delante del calculado y el estado del banco por delante de los dos.
 */
export function purchaseCycle(input: {
  date: string;
  closingDay: number;
  paymentDay: number;
  /** El corte elegido a mano, si lo hay: siempre un cierre del día fijo. */
  assignedClose?: string | null;
  cycles?: CycleDates[];
  statements?: { closesOn: string; dueOn: string }[];
}): PurchaseCycle {
  const assigned = input.assignedClose ?? null;
  const dates = purchaseStatementDates(
    input.date,
    input.closingDay,
    input.paymentDay,
    assigned,
  );
  const cycle = assigned
    ? (input.cycles ?? []).find((item) => item.expectedClosesOn === assigned)
    : statementCycleFor(input.date, input.closingDay, input.cycles ?? []);
  if (cycle) {
    dates.close = cycle.closesOn;
    if (cycle.dueOn) dates.due = cycle.dueOn;
  }
  const bank = (input.statements ?? []).find(
    (item) => item.closesOn === dates.close,
  );
  return {
    close: dates.close,
    expected: assigned ?? cycle?.expectedClosesOn ?? dates.close,
    due: bank?.dueOn ?? dates.due,
    bank: Boolean(bank),
    moved: Boolean(assigned),
  };
}
