import { purchaseStatementDates } from "../finance/card-cycle";
import { statementCycleFor, type CycleDates } from "../finance/statement-label";
import { fundingRemaining, statementFunding } from "./funding";

// Estado de las reservas de todas las tarjetas a la vez, para Inicio.
//
// Solo cuentan los cortes sin saldar: el modelo de reservas deriva lo vivo al
// leer, así que cuando el corte de una compra queda saldado su reserva deja de
// ocupar saldo (ver 20261228000108_card_purchase_funding.sql). Incluir el
// histórico inflaría tanto lo reservado como lo restante.
//
// La fecha de corte de cada compra se resuelve con los mismos ayudantes que usa
// el detalle de la tarjeta, no con SQL: el cierre depende de `assigned_closes_on`
// y de los ajustes de `card_cycle_dates`, y duplicar esa lógica en la base sería
// garantizarse que las dos versiones se separen.

export type ReservationCard = {
  id: string;
  name: string;
  closingDay: number;
  paymentDay: number;
};

export type ReservationTrack = {
  cardId: string;
  transactionId: string;
  description: string;
  /** Fecha de la compra. */
  date: string;
  amount: number;
  funded: number;
  assignedClose: string | null;
};

export type ReservationStatement = {
  cardId: string;
  closesOn: string;
  dueOn: string;
  settled: boolean;
};

export type PendingPurchase = {
  transactionId: string;
  cardId: string;
  cardName: string;
  description: string;
  date: string;
  amount: number;
  funded: number;
  remaining: number;
  close: string;
  /** Fecha límite de pago del corte en que cae la compra. */
  due: string;
};

export type CardReservations = {
  cardId: string;
  name: string;
  total: number;
  reserved: number;
  remaining: number;
  purchases: number;
  /** El pago más cercano que le queda, o null si ya está todo reservado. */
  due: string | null;
};

export type ReservationsSummary = {
  total: number;
  reserved: number;
  remaining: number;
  purchases: number;
  /** Las más urgentes primero, con el mismo criterio que `pending`. */
  cards: CardReservations[];
  /** Compras sin reservar del todo, las más urgentes primero. */
  pending: PendingPurchase[];
};

const DAY = 86_400_000;

/**
 * Cuánto habría que apartar por día para llegar al pago.
 *
 * Es la forma de que pesen a la vez los dos factores que importan, la cercanía
 * del pago y lo que falta: $400 en cuatro días aprietan ($100 al día) más que
 * $900 en treinta ($30 al día). Ordenar solo por fecha dejaría arriba una
 * compra de $5 que se paga mañana; solo por monto, una grande que no vence
 * hasta dentro de dos meses.
 */
export function reservationRate(
  remaining: number,
  due: string | null,
  today: string,
): number {
  if (!due || remaining <= 0) return 0;
  const days = Math.round((Date.parse(due) - Date.parse(today)) / DAY);
  return remaining / Math.max(days, 1);
}

/** Lo que vence hoy primero; después, lo que exige apartar más por día. */
function compareUrgency(
  a: { remaining: number; due: string | null },
  b: { remaining: number; due: string | null },
  today: string,
): number {
  const duesToday = (row: { remaining: number; due: string | null }) =>
    row.remaining > 0 && row.due && row.due <= today ? 1 : 0;
  return (
    duesToday(b) - duesToday(a) ||
    reservationRate(b.remaining, b.due, today) -
      reservationRate(a.remaining, a.due, today) ||
    b.remaining - a.remaining
  );
}

export function summarizeReservations(input: {
  cards: ReservationCard[];
  tracks: ReservationTrack[];
  statements: ReservationStatement[];
  cycles: Map<string, CycleDates[]>;
  /** Hoy en la zona del hogar: de ahí sale cuántos días quedan. */
  today: string;
}): ReservationsSummary {
  const byClose = new Map(
    input.statements.map((item) => [`${item.cardId}|${item.closesOn}`, item]),
  );
  const live = new Map<string, ReservationTrack[]>();
  const pending: PendingPurchase[] = [];

  for (const track of input.tracks) {
    const card = input.cards.find((item) => item.id === track.cardId);
    if (!card) continue;
    const cycles = input.cycles.get(card.id) ?? [];
    const cycle = track.assignedClose
      ? cycles.find((item) => item.expectedClosesOn === track.assignedClose)
      : statementCycleFor(track.date, card.closingDay, cycles);
    const dates = purchaseStatementDates(
      track.date,
      card.closingDay,
      card.paymentDay,
      track.assignedClose,
    );
    const close = cycle?.closesOn ?? dates.close;
    const statement = byClose.get(`${card.id}|${close}`);
    // El estado del banco manda; si no lo hay, la fecha del ciclo ajustado.
    const due = statement?.dueOn ?? cycle?.dueOn ?? dates.due;
    // Fuera lo saldado y lo vencido: reservar es juntar el dinero antes de
    // pagarle al banco, así que pasada la fecha de pago ya no hay nada que
    // apartar. Dejarlo dentro convertía la historia en una lista de tareas.
    if (statement?.settled || due < input.today) continue;
    live.set(card.id, [...(live.get(card.id) ?? []), track]);

    const remaining = fundingRemaining(track.amount, track.funded);
    if (remaining > 0)
      pending.push({
        transactionId: track.transactionId,
        cardId: card.id,
        cardName: card.name,
        description: track.description,
        date: track.date,
        amount: track.amount,
        funded: track.funded,
        remaining,
        close,
        due,
      });
  }

  const cards = input.cards.flatMap((card) => {
    const tracks = live.get(card.id);
    if (!tracks?.length) return [];
    // `due` no se usa para agregar, pero statementFunding pide la forma completa.
    const totals = statementFunding(
      tracks.map((track) => ({
        amount: track.amount,
        funded: track.funded,
        due: { close: "", date: "", expected: "" },
      })),
    );
    // La tarjeta hereda el pago más cercano de lo que le falta por reservar.
    const due = pending
      .filter((item) => item.cardId === card.id)
      .reduce<string | null>(
        (soonest, item) =>
          !soonest || item.due < soonest ? item.due : soonest,
        null,
      );
    return [
      {
        cardId: card.id,
        name: card.name,
        purchases: tracks.length,
        due,
        ...totals,
      },
    ];
  });

  cards.sort(
    (a, b) => compareUrgency(a, b, input.today) || a.name.localeCompare(b.name),
  );
  pending.sort(
    (a, b) =>
      compareUrgency(a, b, input.today) ||
      a.cardName.localeCompare(b.cardName) ||
      a.description.localeCompare(b.description),
  );
  const sum = (pick: (card: CardReservations) => number) =>
    Math.round(cards.reduce((total, card) => total + pick(card) * 100, 0)) /
    100;

  return {
    total: sum((card) => card.total),
    reserved: sum((card) => card.reserved),
    remaining: sum((card) => card.remaining),
    purchases: cards.reduce((total, card) => total + card.purchases, 0),
    cards,
    pending,
  };
}
