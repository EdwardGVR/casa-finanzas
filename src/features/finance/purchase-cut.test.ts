import { describe, expect, it } from "vitest";
import { cutOptions, purchaseCycle } from "./purchase-cut";

describe("cutOptions", () => {
  it("empieza en el corte que le toca por fecha", () => {
    expect(cutOptions("2026-11-05", 6, 2)).toEqual([
      "2026-11-06",
      "2026-12-06",
      "2027-01-06",
    ]);
  });

  it("una compra del día del corte todavía entra en ese corte", () => {
    expect(cutOptions("2026-11-06", 6, 1)).toEqual(["2026-11-06", "2026-12-06"]);
  });

  it("después del corte arranca en el siguiente", () => {
    expect(cutOptions("2026-11-07", 6, 1)).toEqual(["2026-12-06", "2027-01-06"]);
  });

  it("respeta los meses cortos", () => {
    expect(cutOptions("2027-01-31", 31, 1)).toEqual(["2027-01-31", "2027-02-28"]);
  });
});

describe("purchaseCycle", () => {
  const base = { date: "2026-11-05", closingDay: 6, paymentDay: 28 };

  it("sin corte elegido lo deduce de la fecha", () => {
    expect(purchaseCycle(base)).toMatchObject({
      close: "2026-11-06",
      expected: "2026-11-06",
      due: "2026-11-28",
      moved: false,
    });
  });

  it("el corte elegido a mano manda sobre la fecha", () => {
    expect(purchaseCycle({ ...base, assignedClose: "2026-12-06" })).toMatchObject({
      close: "2026-12-06",
      expected: "2026-12-06",
      due: "2026-12-28",
      moved: true,
    });
  });

  it("el corte elegido se resuelve al cierre real si el banco lo desplazó", () => {
    const cycles = [
      { expectedClosesOn: "2026-12-06", closesOn: "2026-12-08", dueOn: "2026-12-30" },
    ];
    expect(
      purchaseCycle({ ...base, assignedClose: "2026-12-06", cycles }),
    ).toMatchObject({ close: "2026-12-08", expected: "2026-12-06", due: "2026-12-30" });
  });

  it("la fecha de pago del estado del banco manda sobre la calculada", () => {
    expect(
      purchaseCycle({
        ...base,
        statements: [{ closesOn: "2026-11-06", dueOn: "2026-11-30" }],
      }),
    ).toMatchObject({ due: "2026-11-30", bank: true });
  });
});
