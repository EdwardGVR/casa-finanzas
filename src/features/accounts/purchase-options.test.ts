import { describe, expect, it } from "vitest";
import { purchaseOptions } from "./purchase-options";

const row = (
  over: Partial<{
    id: string;
    description: string;
    amount: number;
    date: string;
  }> = {},
) => ({
  id: "tx",
  description: "Compra",
  amount: 100,
  date: "2026-12-20",
  ...over,
});

const run = (input: Partial<Parameters<typeof purchaseOptions>[0]> = {}) =>
  purchaseOptions({
    rows: [row()],
    followed: new Set<string>(),
    closingDay: 6,
    paymentDay: 28,
    ...input,
  });

describe("purchaseOptions", () => {
  it("deja fuera las compras que ya sigues", () => {
    expect(run({ followed: new Set(["tx"]) })).toEqual([]);
  });

  // Con cierre el 6, una compra del 20 cae en el corte del mes siguiente.
  it("resuelve el corte con el día fijo de la tarjeta", () => {
    expect(run()[0]).toMatchObject({
      id: "tx",
      amount: 100,
      due: { close: "2027-01-06", expected: "2027-01-06", date: "2027-01-28" },
    });
  });

  it("el ciclo que el banco movió manda sobre el día fijo", () => {
    const [option] = run({
      cycleDates: [
        {
          expectedClosesOn: "2027-01-06",
          closesOn: "2027-01-09",
          dueOn: "2027-01-30",
        },
      ],
    });
    expect(option?.due).toEqual({
      close: "2027-01-09",
      expected: "2027-01-06",
      date: "2027-01-30",
    });
  });

  it("la fecha del estado del banco manda sobre la calculada", () => {
    const [option] = run({
      statements: [{ closesOn: "2027-01-06", dueOn: "2027-02-02" }],
    });
    expect(option?.due.date).toBe("2027-02-02");
  });

  it("adjunta el préstamo de la compra cuando lo hay", () => {
    const loan = { lent: 40, recovered: 10, people: ["Ana"] };
    expect(run({ loans: { tx: loan } })[0]?.loan).toEqual(loan);
    expect(run()[0]?.loan).toBeNull();
  });

  it("convierte el monto venga como venga de la base", () => {
    expect(
      run({ rows: [row({ amount: "12.50" as unknown as number })] })[0]?.amount,
    ).toBe(12.5);
  });
});
