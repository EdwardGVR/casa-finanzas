// Encuadre de la foto dentro del rectángulo de la tarjeta: la imagen entra
// completa y luego se acerca y se mueve. Mismo cálculo al editar y al mostrar.
export type CardFrame = { zoom: number; x: number; y: number };

export const ZOOM_RANGE = [0.5, 4] as const;
export const OFFSET_RANGE = [-150, 150] as const;

const clamp = (value: number, [min, max]: readonly [number, number]) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;

export function cardFrame(values: Partial<CardFrame> | null | undefined): CardFrame {
  return {
    zoom: clamp(Number(values?.zoom ?? 1), ZOOM_RANGE),
    x: clamp(Number(values?.x ?? 0), OFFSET_RANGE),
    y: clamp(Number(values?.y ?? 0), OFFSET_RANGE),
  };
}

export function cardFrameTransform(frame: CardFrame) {
  const { zoom, x, y } = cardFrame(frame);
  return `translate(-50%, -50%) translate(${x}%, ${y}%) scale(${zoom})`;
}

/** Acercamiento con el que la foto cubre el rectángulo sin dejar huecos. */
export function coverZoom(imageWidth: number, imageHeight: number, frameAspect = 1.586) {
  if (!(imageWidth > 0) || !(imageHeight > 0)) return 1;
  const aspect = imageWidth / imageHeight;
  const zoom = aspect > frameAspect ? aspect / frameAspect : frameAspect / aspect;
  return clamp(Math.round(zoom * 1000) / 1000, ZOOM_RANGE);
}
