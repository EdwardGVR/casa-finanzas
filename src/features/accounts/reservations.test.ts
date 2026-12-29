import { describe, expect, it } from "vitest";
import { summarizeReservations, type ReservationCard } from "./reservations";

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
const track = (over: Partial<Parameters<typeof summarizeReservations>[0]["tracks"][number]> = {}) => ({
  cardId: "bac",
  date: "2026-12-20",
  amount: 100,
  funded: 0,
  assignedClose: null,
  ...over,
});

const run = (input: Partial<Parameters<typeof summarizeReservations>[0]>) =>
  summarizeReservations({
    cards: [bac],
    tracks: [],
    settled: [],
    cycles: new Map(),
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
    // Ordenadas por lo que falta por apartar: BAC debe 60 y Cuscatlán 30.
    expect(summary.cards.map((card) => card.cardId)).toEqual(["bac", "cusca"]);
    expect(summary.cards[0]).toMatchObject({ total: 150, reserved: 90, remaining: 60 });
  });

  it("deja fuera las compras cuyo corte ya está saldado", () => {
    const summary = run({
      tracks: [
        track({ date: "2026-12-20", amount: 100, funded: 10 }),
        track({ date: "2026-12-03", amount: 70, funded: 70 }),
      ],
      settled: [{ cardId: "bac", closesOn: "2026-12-06" }],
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
        [{ expectedClosesOn: "2027-01-06", closesOn: "2027-01-09", dueOn: "2027-01-30" }],
      ],
    ]);
    // El corte que saldó el banco es el desplazado, no el del día fijo.
    expect(
      run({ tracks: [track()], cycles, settled: [{ cardId: "bac", closesOn: "2027-01-09" }] }),
    ).toMatchObject({ purchases: 0, total: 0 });
    expect(
      run({ tracks: [track()], cycles, settled: [{ cardId: "bac", closesOn: "2027-01-06" }] }),
    ).toMatchObject({ purchases: 1, total: 100 });
  });

  it("respeta la compra movida a otro corte a mano", () => {
    expect(
      run({
        tracks: [track({ assignedClose: "2026-12-06" })],
        settled: [{ cardId: "bac", closesOn: "2026-12-06" }],
      }),
    ).toMatchObject({ purchases: 0 });
  });

  it("ignora los seguimientos de tarjetas que no vienen en la lista", () => {
    expect(run({ tracks: [track({ cardId: "otra" })] })).toMatchObject({
      purchases: 0,
      cards: [],
    });
  });
});
