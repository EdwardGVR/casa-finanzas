import { describe, expect, it } from "vitest";
import {
  statementCloseFor,
  statementCycleFor,
  statementLabel,
  statementStart,
} from "./statement-label";

describe("inicio del período de un corte", () => {
  it("empieza el día después del corte anterior", () => {
    expect(statementStart("2026-12-06", 6)).toBe("2026-11-07");
    expect(statementStart("2026-01-06", 6)).toBe("2025-12-07");
  });

  it("si el día de corte no existe en el mes anterior, toma el último", () => {
    expect(statementStart("2026-03-31", 31)).toBe("2026-03-01");
  });

  it("rechaza fechas y días imposibles", () => {
    expect(statementStart("2026-02-30", 6)).toBeNull();
    expect(statementStart("no es fecha", 6)).toBeNull();
    expect(statementStart("2026-12-06", 0)).toBeNull();
  });
});

describe("etiqueta de un corte", () => {
  it("nombra los dos meses que abarca", () => {
    expect(statementLabel("2026-12-06", 6)).toBe("Nov – Dic 26");
    expect(statementLabel("2026-12-06", 6, "long")).toBe("Noviembre - Diciembre 2026");
  });

  it("muestra ambos años cuando el período cruza de año", () => {
    expect(statementLabel("2027-01-06", 6)).toBe("Dic 26 – Ene 27");
    expect(statementLabel("2027-01-06", 6, "long")).toBe("Diciembre 2026 - Enero 2027");
  });

  it("un corte a fin de mes abarca desde el último día del mes anterior", () => {
    // Cierra el 30 de noviembre, así que el período arrancó el 31 de octubre.
    expect(statementLabel("2026-11-30", 30)).toBe("Oct – Nov 26");
    expect(statementStart("2026-11-30", 30)).toBe("2026-10-31");
  });

  it("devuelve la fecha tal cual si no es válida", () => {
    expect(statementLabel("2026-13-40", 6)).toBe("2026-13-40");
  });
});

describe("corte al que pertenece una fecha", () => {
  it("usa el cierre del propio mes cuando la compra cae antes", () => {
    expect(statementCloseFor("2026-12-02", 6)).toBe("2026-12-06");
    expect(statementCloseFor("2026-12-06", 6)).toBe("2026-12-06");
  });

  it("pasa al mes siguiente cuando la compra cae después del cierre", () => {
    expect(statementCloseFor("2026-12-07", 6)).toBe("2027-01-06");
    expect(statementCloseFor("2026-12-31", 6)).toBe("2027-01-06");
  });

  it("ajusta el día al último del mes cuando no existe", () => {
    expect(statementCloseFor("2026-02-15", 31)).toBe("2026-02-28");
  });
});

describe("ciclo de una compra cuando el banco movió el corte", () => {
  const cycles = [{ expectedClosesOn: "2026-12-06", closesOn: "2026-12-08", dueOn: "2026-12-30" }];

  it("sin ajustes se comporta como el cálculo normal", () => {
    expect(statementCycleFor("2026-12-02", 6)).toEqual({
      closesOn: "2026-12-06",
      expectedClosesOn: "2026-12-06",
      dueOn: null,
    });
  });

  it("las compras entre el cierre viejo y el nuevo pasan al ciclo ajustado", () => {
    expect(statementCycleFor("2026-12-07", 6, cycles)).toMatchObject({
      closesOn: "2026-12-08",
      expectedClosesOn: "2026-12-06",
      dueOn: "2026-12-30",
    });
    expect(statementCycleFor("2026-12-08", 6, cycles)).toMatchObject({ closesOn: "2026-12-08" });
  });

  it("el día siguiente al cierre real ya es del corte siguiente", () => {
    expect(statementCycleFor("2026-12-09", 6, cycles)).toMatchObject({
      closesOn: "2027-01-06",
      expectedClosesOn: "2027-01-06",
    });
  });

  it("lo anterior al ajuste no se mueve", () => {
    expect(statementCycleFor("2026-12-01", 6, cycles)).toMatchObject({ closesOn: "2026-12-08" });
    expect(statementCycleFor("2026-11-20", 6, cycles)).toMatchObject({ closesOn: "2026-12-08" });
    expect(statementCycleFor("2026-11-05", 6, cycles)).toMatchObject({ closesOn: "2026-11-06" });
  });

  it("si el corte se adelanta, las compras de esos días caen en el siguiente", () => {
    const early = [{ expectedClosesOn: "2026-12-06", closesOn: "2026-12-04", dueOn: "2026-12-26" }];
    expect(statementCycleFor("2026-12-05", 6, early)).toMatchObject({ closesOn: "2027-01-06" });
    expect(statementCycleFor("2026-12-04", 6, early)).toMatchObject({ closesOn: "2026-12-04" });
  });
});
