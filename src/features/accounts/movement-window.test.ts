import { describe, expect, it } from "vitest";
import { dayBefore, earlierWindow, initialFrom } from "./movement-window";

describe("initialFrom", () => {
  // Tarjeta con corte el 6: el 29 de diciembre está en el corte que cierra
  // el 6 de enero, que empezó el 7 de diciembre.
  it("abre con los tres cortes más recientes de una tarjeta", () => {
    expect(initialFrom("2026-12-29", 6)).toBe("2026-10-07");
    expect(initialFrom("2026-12-29", 6, 1)).toBe("2026-12-07");
    expect(initialFrom("2026-12-29", 6, 2)).toBe("2026-11-07");
  });

  it("en una cuenta sin corte usa meses completos", () => {
    expect(initialFrom("2026-12-29", null)).toBe("2026-10-01");
    expect(initialFrom("2026-12-01", null, 1)).toBe("2026-12-01");
  });

  it("no se atraganta con una fecha inválida", () => {
    expect(initialFrom("2026-13-40", 6)).toBeNull();
    expect(initialFrom("", null)).toBeNull();
  });
});

describe("earlierWindow", () => {
  it("devuelve el corte que termina justo antes", () => {
    expect(earlierWindow("2026-12-07", 6)).toEqual({
      from: "2026-11-07",
      to: "2026-12-06",
    });
  });

  it("devuelve el mes anterior cuando no hay corte", () => {
    expect(earlierWindow("2026-12-01", null)).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
    });
  });

  // El día 31 no existe en febrero: el corte se toma el último del mes.
  it("aguanta los meses cortos", () => {
    expect(earlierWindow("2026-03-01", 31)).toEqual({
      from: "2026-02-01",
      to: "2026-02-28",
    });
  });

  it("encadena hacia atrás sin huecos ni solapes", () => {
    const first = earlierWindow("2026-12-07", 6)!;
    const second = earlierWindow(first.from, 6)!;
    expect(second.to).toBe(dayBefore(first.from));
    expect(second).toEqual({ from: "2026-10-07", to: "2026-11-06" });
  });
});
