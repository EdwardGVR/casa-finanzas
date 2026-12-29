import { describe, expect, it } from "vitest";
import { groupMovements, monthLabel } from "./movement-groups";

const items = [
  { date: "2026-12-07", type: "expense", amount: 10 },
  { date: "2026-12-07", type: "income", amount: 4 },
  { date: "2026-12-02", type: "expense", amount: 20.5 },
  { date: "2026-11-28", type: "transfer", amount: 100 },
  { date: "2026-11-28", type: "expense", amount: 5.25 },
];

describe("agrupación de movimientos", () => {
  it("por día, del más reciente al más viejo", () => {
    const groups = groupMovements(items, "day");
    expect(groups.map((g) => g.key)).toEqual(["2026-12-07", "2026-12-02", "2026-11-28"]);
    expect(groups[0]).toMatchObject({ expense: 10, income: 4 });
    expect(groups[0].items).toHaveLength(2);
  });

  it("por mes", () => {
    const groups = groupMovements(items, "month");
    expect(groups.map((g) => g.key)).toEqual(["2026-12", "2026-11"]);
    expect(groups[0]).toMatchObject({ expense: 30.5, income: 4 });
  });

  it("por corte: el 7 de diciembre ya cae en el corte de enero", () => {
    const groups = groupMovements(items, "statement", 6);
    expect(groups.map((g) => g.key)).toEqual(["2027-01-06", "2026-12-06"]);
    expect(groups[0]).toMatchObject({ expense: 10, income: 4 });
    expect(groups[1]).toMatchObject({ expense: 25.75, income: 0 });
  });

  it("las transferencias cuentan como movimiento pero no como gasto ni ingreso", () => {
    const [, noviembre] = groupMovements(items, "month");
    expect(noviembre.items).toHaveLength(2);
    expect(noviembre).toMatchObject({ expense: 5.25, income: 0 });
  });

  it("por corte: una compra movida a mano cuenta en el corte elegido", () => {
    const movida = {
      date: "2026-12-02",
      type: "expense",
      amount: 30,
      statement_closes_on: "2027-01-06",
    };
    const groups = groupMovements([...items, movida], "statement", 6);
    expect(groups[0]).toMatchObject({ key: "2027-01-06", expense: 40 });
    expect(groups[1]).toMatchObject({ key: "2026-12-06", expense: 25.75 });
  });

  it("el corte elegido no afecta a agrupar por día ni por mes", () => {
    const movida = {
      date: "2026-12-02",
      type: "expense",
      amount: 30,
      statement_closes_on: "2027-01-06",
    };
    const meses = groupMovements([...items, movida], "month");
    // Sigue siendo un gasto de diciembre: moverla de corte no cambia cuándo se
    // compró, y el mes se sigue contando por la fecha.
    expect(meses[0].key).toBe("2026-12");
    expect(meses[0].items).toContain(movida);
    const dias = groupMovements([...items, movida], "day");
    expect(dias.find((group) => group.key === "2026-12-02")?.items).toContain(
      movida,
    );
  });

  it("sin día de corte, agrupar por corte cae de vuelta en el día", () => {
    expect(groupMovements(items, "statement", null).map((g) => g.key)).toEqual([
      "2026-12-07",
      "2026-12-02",
      "2026-11-28",
    ]);
  });
});

describe("nombre del mes", () => {
  it("traduce la clave a mes y año", () => {
    expect(monthLabel("2026-12")).toBe("Diciembre 2026");
    expect(monthLabel("roto")).toBe("roto");
  });
});
