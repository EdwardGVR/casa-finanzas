import { describe, expect, it } from "vitest";
import {
  fundingRemaining,
  fundingState,
  groupByStatement,
  statementFunding,
} from "./funding";

const purchase = (
  amount: number,
  funded: number,
  close: string,
  due = "2026-12-28",
) => ({
  amount,
  funded,
  due: { close, date: due, expected: close },
});

describe("estado de la reserva de una compra", () => {
  it("distingue sin reservar, parcial y reservada", () => {
    expect(fundingState(104.32, 0)).toBe("none");
    expect(fundingState(104.32, 81.03)).toBe("partial");
    expect(fundingState(104.32, 104.32)).toBe("full");
  });

  it("no cuenta importes imposibles como reserva", () => {
    expect(fundingState(10, -5)).toBe("none");
    expect(fundingState(10, Number.NaN)).toBe("none");
  });

  it("calcula lo que falta por reservar sin arrastrar decimales", () => {
    expect(fundingRemaining(104.32, 81.03)).toBe(23.29);
    expect(fundingRemaining(0.3, 0.1)).toBe(0.2);
    expect(fundingRemaining(50, 60)).toBe(0);
  });
});

describe("totales de un corte", () => {
  it("suma total, reservado y restante como el cuadro del estado de cuenta", () => {
    expect(
      statementFunding([
        purchase(711.01, 711.01, "2026-12-06"),
        purchase(103.7, 0, "2026-12-06"),
      ]),
    ).toEqual({
      total: 814.71,
      reserved: 711.01,
      remaining: 103.7,
    });
  });

  it("una reserva nunca cuenta más que su compra", () => {
    expect(statementFunding([purchase(20, 50, "2026-12-06")])).toEqual({
      total: 20,
      reserved: 20,
      remaining: 0,
    });
  });

  it("sin compras el corte queda en cero", () => {
    expect(statementFunding([])).toEqual({
      total: 0,
      reserved: 0,
      remaining: 0,
    });
  });
});

describe("agrupación por corte", () => {
  it("junta las compras de cada corte y pone el más reciente primero", () => {
    const groups = groupByStatement([
      purchase(10, 10, "2026-11-06", "2026-11-28"),
      purchase(20, 5, "2026-12-06"),
      purchase(30, 0, "2026-11-06", "2026-11-28"),
    ]);
    expect(groups.map((g) => g.close)).toEqual(["2026-12-06", "2026-11-06"]);
    expect(groups[0].totals).toEqual({ total: 20, reserved: 5, remaining: 15 });
    expect(groups[1].purchases).toHaveLength(2);
    expect(groups[1].totals).toEqual({
      total: 40,
      reserved: 10,
      remaining: 30,
    });
    expect(groups[1].due).toBe("2026-11-28");
  });
});
