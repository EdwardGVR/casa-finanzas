import { describe, expect, it } from "vitest";
import { cardFrame, cardFrameTransform, coverZoom } from "./card-frame";

describe("encuadre de la foto de una tarjeta", () => {
  it("usa el encuadre neutro cuando no hay valores guardados", () => {
    expect(cardFrame(null)).toEqual({ zoom: 1, x: 0, y: 0 });
    expect(cardFrame({})).toEqual({ zoom: 1, x: 0, y: 0 });
  });

  it("recorta los valores fuera de rango y los que no son números", () => {
    expect(cardFrame({ zoom: 12, x: 400, y: -900 })).toEqual({
      zoom: 4,
      x: 150,
      y: -150,
    });
    expect(cardFrame({ zoom: Number.NaN, x: Number.NaN, y: 0 })).toEqual({
      zoom: 0.5,
      x: -150,
      y: 0,
    });
  });

  it("mueve y acerca desde el centro, en porcentaje del rectángulo", () => {
    expect(cardFrameTransform({ zoom: 1.4, x: -12.5, y: 8 })).toBe(
      "translate(-50%, -50%) translate(-12.5%, 8%) scale(1.4)",
    );
  });

  it("arranca con el acercamiento que cubre el rectángulo de la tarjeta", () => {
    // Una foto cuadrada necesita acercarse hasta el ancho de la tarjeta.
    expect(coverZoom(1000, 1000)).toBe(1.586);
    // Una panorámica se acerca hasta cubrir el alto.
    expect(coverZoom(3000, 1000)).toBe(1.892);
    // Una foto que ya tiene la proporción de la tarjeta entra tal cual.
    expect(coverZoom(1586, 1000)).toBe(1);
    expect(coverZoom(0, 0)).toBe(1);
  });
});
