import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DASHBOARD_SECTIONS, DASHBOARD_SECTION_IDS } from "./sections";

// El catálogo solo sirve si coincide con lo que la página pinta de verdad.
const page = readFileSync("src/app/(app)/dashboard/page.tsx", "utf8");
const enLaPagina = [...page.matchAll(/^\s*id: "([a-z-]+)",$/gm)].map(
  (match) => match[1],
);

describe("catálogo de tarjetas de Inicio", () => {
  it("no repite identificadores", () => {
    expect(new Set(DASHBOARD_SECTION_IDS).size).toBe(DASHBOARD_SECTIONS.length);
  });

  it("da un título a cada tarjeta", () => {
    for (const section of DASHBOARD_SECTIONS)
      expect(section.title.trim()).not.toBe("");
  });

  it("cubre exactamente las tarjetas que pinta la página", () => {
    expect([...enLaPagina].sort()).toEqual([...DASHBOARD_SECTION_IDS].sort());
  });

  it("las pinta en el orden del catálogo", () => {
    expect(enLaPagina).toEqual([...DASHBOARD_SECTION_IDS]);
  });
});
