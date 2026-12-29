import { describe, expect, it } from "vitest";
import {
  summarizeReservations,
  type ReservationCard,
  type ReservationStatement,
  type ReservationTrack,
} from "./reservations";

const bac: ReservationCard = {
  id: "bac",
  name: "BAC EconoMía",
  closingDay: 6,
  paymentDay: 28,
};
const cusca: ReservationCard = {
  id: "cusca",
  name: "Cuscatlán Multipuntos",
  closingDay: 20,
  paymentDay: 10,
};

// Con cierre el 6: una compra del 3 cae en el corte de ese mes y una del 20 en
// el del mes siguiente.
let serial = 0;
const track = (over: Partial<ReservationTrack> = {}): ReservationTrack => ({
  cardId: "bac",
  transactionId: `tx-${++serial}`,
  description: "Compra",
  date: "2026-12-20",
  amount: 100,
  funded: 0,
  assignedClose: null,
  ...over,
});

const settled = (closesOn: string, cardId = "bac"): ReservationStatement => ({
  cardId,
  closesOn,
  dueOn: "2027-01-28",
  settled: true,
});

const abierto = (
  closesOn: string,
  dueOn: string,
  cardId = "bac",
): ReservationStatement => ({ cardId, closesOn, dueOn, settled: false });

const run = (input: Partial<Parameters<typeof summarizeReservations>[0]>) =>
  summarizeReservations({
    cards: [bac],
    tracks: [],
    statements: [],
    cycles: new Map(),
    today: "2026-12-29",
    ...input,
  });

describe("summarizeReservations", () => {
  it("suma total, reservado y restante de todas las tarjetas", () => {
    const summary = run({
      cards: [bac, cusca],
      tracks: [
        track({ amount: 100, funded: 40 }),
        track({ amount: 50, funded: 50 }),
        track({ cardId: "cusca", amount: 30, funded: 0 }),
      ],
    });
    expect(summary).toMatchObject({
      total: 180,
      reserved: 90,
      remaining: 90,
      purchases: 3,
    });
    expect(summary.cards.map((card) => card.cardId).sort()).toEqual([
      "bac",
      "cusca",
    ]);
    expect(summary.cards.find((card) => card.cardId === "bac")).toMatchObject({
      total: 150,
      reserved: 90,
      remaining: 60,
    });
  });

  it("deja fuera las compras cuyo corte ya está saldado", () => {
    const summary = run({
      tracks: [
        track({ date: "2026-12-20", amount: 100, funded: 10 }),
        track({ date: "2026-12-03", amount: 70, funded: 70 }),
      ],
      statements: [settled("2026-12-06")],
    });
    expect(summary).toMatchObject({ total: 100, reserved: 10, purchases: 1 });
  });

  it("reservar de más no cuenta por encima del monto de la compra", () => {
    expect(run({ tracks: [track({ amount: 40, funded: 90 })] })).toMatchObject({
      total: 40,
      reserved: 40,
      remaining: 0,
    });
  });

  it("sigue el corte ajustado a mano para saber si está saldado", () => {
    const cycles = new Map([
      [
        "bac",
        [
          {
            expectedClosesOn: "2027-01-06",
            closesOn: "2027-01-09",
            dueOn: "2027-01-30",
          },
        ],
      ],
    ]);
    // El corte que saldó el banco es el desplazado, no el del día fijo.
    expect(
      run({ tracks: [track()], cycles, statements: [settled("2027-01-09")] }),
    ).toMatchObject({ purchases: 0, total: 0 });
    expect(
      run({ tracks: [track()], cycles, statements: [settled("2027-01-06")] }),
    ).toMatchObject({ purchases: 1, total: 100 });
  });

  it("respeta la compra movida a otro corte a mano", () => {
    expect(
      run({
        tracks: [track({ assignedClose: "2026-12-06" })],
        statements: [settled("2026-12-06")],
      }),
    ).toMatchObject({ purchases: 0 });
  });

  it("ignora los seguimientos de tarjetas que no vienen en la lista", () => {
    expect(run({ tracks: [track({ cardId: "otra" })] })).toMatchObject({
      purchases: 0,
      cards: [],
      pending: [],
    });
  });

  describe("pendientes", () => {
    it("lista solo las compras a las que les falta reservar", () => {
      const summary = run({
        tracks: [
          track({ description: "Completa", amount: 50, funded: 50 }),
          track({ description: "A medias", amount: 80, funded: 30 }),
          track({ description: "Sin nada", amount: 20, funded: 0 }),
        ],
      });
      expect(summary.pending.map((item) => item.description)).toEqual([
        "A medias",
        "Sin nada",
      ]);
      expect(summary.pending[0]).toMatchObject({
        remaining: 50,
        cardName: "BAC EconoMía",
      });
    });

    // Lo que ordena no es la fecha ni el monto por separado, sino cuánto
    // habría que apartar por día para llegar.
    it("pone arriba lo que exige apartar más por día", () => {
      const summary = run({
        cards: [bac, cusca],
        tracks: [
          track({
            description: "Cerca",
            assignedClose: "2027-01-06",
            amount: 400,
          }),
          track({
            cardId: "cusca",
            description: "Lejos y grande",
            assignedClose: "2027-01-20",
            amount: 900,
          }),
          track({
            cardId: "cusca",
            description: "Lejos y pequeña",
            assignedClose: "2027-01-20",
            amount: 100,
          }),
        ],
        statements: [
          abierto("2027-01-06", "2027-01-02"), // dentro de 4 días: 100 al día
          abierto("2027-01-20", "2027-01-28", "cusca"), // dentro de 30: 30 y 3
        ],
      });
      expect(summary.pending.map((item) => item.description)).toEqual([
        "Cerca",
        "Lejos y grande",
        "Lejos y pequeña",
      ]);
    });

    it("lo que se paga hoy va primero aunque sea poco", () => {
      const summary = run({
        cards: [bac, cusca],
        tracks: [
          track({
            description: "Mucho y cerca",
            assignedClose: "2027-01-06",
            amount: 400,
          }),
          track({
            cardId: "cusca",
            description: "Poco y hoy",
            assignedClose: "2027-01-20",
            amount: 15,
          }),
        ],
        statements: [
          abierto("2027-01-06", "2027-01-02"),
          abierto("2027-01-20", "2026-12-29", "cusca"), // se paga hoy
        ],
      });
      expect(summary.pending.map((item) => item.description)).toEqual([
        "Poco y hoy",
        "Mucho y cerca",
      ]);
    });

    // Reservar sirve para juntar el dinero antes de pagarle al banco: pasada
    // esa fecha ya no hay nada que apartar y la compra sale del resumen.
    it("deja fuera las compras de un corte que ya venció", () => {
      const summary = run({
        cards: [bac, cusca],
        tracks: [
          track({
            description: "Viva",
            assignedClose: "2027-01-06",
            amount: 400,
          }),
          track({
            cardId: "cusca",
            description: "Vencida",
            assignedClose: "2027-01-20",
            amount: 900,
          }),
        ],
        statements: [
          abierto("2027-01-06", "2027-01-02"),
          abierto("2027-01-20", "2026-12-28", "cusca"), // venció ayer
        ],
      });
      expect(summary.pending.map((item) => item.description)).toEqual(["Viva"]);
      // Tampoco cuenta en los totales, o el resumen no cuadraría con la lista.
      expect(summary).toMatchObject({ total: 400, purchases: 1 });
      expect(summary.cards.map((card) => card.cardId)).toEqual(["bac"]);
    });

    it("las tarjetas se ordenan igual, por su pago más cercano", () => {
      const summary = run({
        cards: [bac, cusca],
        tracks: [
          track({ assignedClose: "2027-01-06", amount: 400 }),
          track({ cardId: "cusca", assignedClose: "2027-01-20", amount: 900 }),
        ],
        statements: [
          abierto("2027-01-06", "2027-01-02"),
          abierto("2027-01-20", "2027-01-28", "cusca"),
        ],
      });
      expect(summary.cards.map((card) => card.cardId)).toEqual([
        "bac",
        "cusca",
      ]);
      expect(summary.cards[0]?.due).toBe("2027-01-02");
    });

    it("la tarjeta sin nada que reservar no tiene pago pendiente y va al final", () => {
      const summary = run({
        cards: [bac, cusca],
        tracks: [
          track({ amount: 50, funded: 50 }),
          track({ cardId: "cusca", amount: 30, funded: 0 }),
        ],
      });
      expect(summary.cards.map((card) => card.cardId)).toEqual([
        "cusca",
        "bac",
      ]);
      expect(summary.cards.at(-1)).toMatchObject({ cardId: "bac", due: null });
    });

    it("usa la fecha límite del estado del banco cuando existe", () => {
      const summary = run({
        tracks: [track()],
        statements: [
          {
            cardId: "bac",
            closesOn: "2027-01-06",
            dueOn: "2027-02-02",
            settled: false,
          },
        ],
      });
      expect(summary.pending[0]?.due).toBe("2027-02-02");
    });
  });
});
