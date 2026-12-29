import { describe, expect, it } from "vitest";
import {
  arrangeSections,
  layoutRows,
  moveSection,
  parseLayout,
} from "./layout";
import { DASHBOARD_SECTION_IDS } from "./sections";

describe("parseLayout", () => {
  it("sin preferencia guardada no esconde ni reordena nada", () => {
    expect(parseLayout(null)).toEqual({ order: [], hidden: [] });
    expect(parseLayout({})).toEqual({ order: [], hidden: [] });
  });

  it("descarta identificadores que ya no existen en el catálogo", () => {
    expect(
      parseLayout({
        order: ["metas", "tarjeta-borrada"],
        hidden: ["inventada"],
      }),
    ).toEqual({ order: ["metas"], hidden: [] });
  });

  it("descarta repetidos", () => {
    expect(
      parseLayout({ order: ["metas", "metas"], hidden: [] }).order,
    ).toEqual(["metas"]);
  });

  it("aguanta basura sin reventar", () => {
    expect(parseLayout({ order: "metas", hidden: 7 })).toEqual({
      order: [],
      hidden: [],
    });
  });
});

describe("arrangeSections", () => {
  it("sin preferencia usa el catálogo entero", () => {
    expect(arrangeSections()).toEqual([...DASHBOARD_SECTION_IDS]);
  });

  it("pone delante lo elegido y deja el resto en el orden del catálogo", () => {
    const order = arrangeSections({ order: ["metas", "flujo"], hidden: [] });
    expect(order.slice(0, 2)).toEqual(["metas", "flujo"]);
    expect(order).toHaveLength(DASHBOARD_SECTION_IDS.length);
    expect(order.slice(2)).toEqual(
      DASHBOARD_SECTION_IDS.filter((id) => id !== "metas" && id !== "flujo"),
    );
  });

  it("quita las escondidas, estén o no en el orden", () => {
    const order = arrangeSections({
      order: ["metas", "flujo"],
      hidden: ["metas", "resumen"],
    });
    expect(order).not.toContain("metas");
    expect(order).not.toContain("resumen");
    expect(order[0]).toBe("flujo");
  });

  // Lo que justifica guardar preferencia y no la lista definitiva.
  it("una tarjeta nueva del catálogo aparece sola", () => {
    const vieja = DASHBOARD_SECTION_IDS.filter((id) => id !== "flujo");
    expect(arrangeSections({ order: [...vieja], hidden: [] })).toContain(
      "flujo",
    );
  });
});

describe("layoutRows", () => {
  it("lista las doce con su estado, en el orden elegido", () => {
    const rows = layoutRows({ order: ["metas"], hidden: ["resumen"] });
    expect(rows).toHaveLength(DASHBOARD_SECTION_IDS.length);
    expect(rows[0]).toEqual({ id: "metas", visible: true });
    expect(rows.find((row) => row.id === "resumen")).toEqual({
      id: "resumen",
      visible: false,
    });
  });
});

describe("moveSection", () => {
  const rows = [
    { id: "resumen", visible: true },
    { id: "metas", visible: true },
    { id: "flujo", visible: false },
  ] as const;

  it("intercambia con la vecina", () => {
    expect(moveSection([...rows], "metas", -1).map((row) => row.id)).toEqual([
      "metas",
      "resumen",
      "flujo",
    ]);
    expect(moveSection([...rows], "metas", 1).map((row) => row.id)).toEqual([
      "resumen",
      "flujo",
      "metas",
    ]);
  });

  it("en los extremos no hace nada", () => {
    expect(moveSection([...rows], "resumen", -1)).toEqual([...rows]);
    expect(moveSection([...rows], "flujo", 1)).toEqual([...rows]);
  });
});
