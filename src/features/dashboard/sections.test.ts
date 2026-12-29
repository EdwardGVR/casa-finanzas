import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DASHBOARD_SECTIONS,
  DASHBOARD_SECTION_IDS,
  spanClasses,
} from "./sections";

// El catálogo solo sirve si coincide con lo que la página pinta de verdad.
const page = readFileSync("src/app/(app)/dashboard/page.tsx", "utf8");
const enLaPagina = [...page.matchAll(/^\s*id: "([a-z-]+)",$/gm)].map(
  (match) => match[1],
);

// El trozo del archivo que pinta cada tarjeta, para leer de ahí su ancho.
const bloques = new Map(
  page
    .split(/^    \{\n      id: "/m)
    .slice(1)
    .map((bloque) => [bloque.slice(0, bloque.indexOf('"')), bloque]),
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

  // Si el ancho declarado y el pintado se separan, el diálogo de ajustes
  // prometería una rejilla que la página no cumple.
  it("pinta cada tarjeta con el ancho que declara", () => {
    for (const section of DASHBOARD_SECTIONS) {
      const bloque = bloques.get(section.id) ?? "";
      const clases = [...bloque.matchAll(/(?:lg:)?col-span-\d/g)].map(
        (match) => match[0],
      );
      // Las cifras sacan su `col-span-1` de la constante que comparten.
      const esperado =
        section.span === 1 ? [] : spanClasses(section.span).split(" ");
      expect([section.id, clases]).toEqual([section.id, esperado]);
    }
  });
});
