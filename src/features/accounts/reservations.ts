import { purchaseStatementDates } from "../finance/card-cycle";
import { statementCycleFor, type CycleDates } from "../finance/statement-label";
import { statementFunding } from "./funding";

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
  /** Fecha de la compra. */
  date: string;
  amount: number;
  funded: number;
  assignedClose: string | null;
};

export type SettledStatement = { cardId: string; closesOn: string };

export type CardReservations = {
  cardId: string;
  name: string;
  total: number;
  reserved: number;
  remaining: number;
  purchases: number;
};

export type ReservationsSummary = {
  total: number;
  reserved: number;
  remaining: number;
  purchases: number;
  /** De mayor a menor restante: lo que falta por apartar manda. */
  cards: CardReservations[];
};

export function summarizeReservations(input: {
  cards: ReservationCard[];
  tracks: ReservationTrack[];
  settled: SettledStatement[];
  cycles: Map<string, CycleDates[]>;
}): ReservationsSummary {
  const closed = new Set(
    input.settled.map((item) => `${item.cardId}|${item.closesOn}`),
  );
  const live = new Map<string, ReservationTrack[]>();

  for (const track of input.tracks) {
    const card = input.cards.find((item) => item.id === track.cardId);
    if (!card) continue;
    const cycles = input.cycles.get(card.id) ?? [];
    const cycle = track.assignedClose
      ? cycles.find((item) => item.expectedClosesOn === track.assignedClose)
      : statementCycleFor(track.date, card.closingDay, cycles);
    const close =
      cycle?.closesOn ??
      purchaseStatementDates(
        track.date,
        card.closingDay,
        card.paymentDay,
        track.assignedClose,
      ).close;
    if (closed.has(`${card.id}|${close}`)) continue;
    live.set(card.id, [...(live.get(card.id) ?? []), track]);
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
    return [{ cardId: card.id, name: card.name, purchases: tracks.length, ...totals }];
  });

  cards.sort((a, b) => b.remaining - a.remaining || a.name.localeCompare(b.name));
  const sum = (pick: (card: CardReservations) => number) =>
    Math.round(cards.reduce((total, card) => total + pick(card) * 100, 0)) / 100;

  return {
    total: sum((card) => card.total),
    reserved: sum((card) => card.reserved),
    remaining: sum((card) => card.remaining),
    purchases: cards.reduce((total, card) => total + card.purchases, 0),
    cards,
  };
}
