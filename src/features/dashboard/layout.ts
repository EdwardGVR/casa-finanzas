import { DASHBOARD_SECTION_IDS, type DashboardSectionId } from "./sections";

// Qué tarjetas de Inicio ve cada quien y en qué orden.
//
// Se guarda como preferencia sobre el catálogo, no como la lista definitiva:
// `order` solo dice qué va antes, y `hidden` qué se esconde. Así, una tarjeta
// nueva aparece sola para todos en vez de quedar invisible hasta que cada
// usuario entre a los ajustes.

export type DashboardLayout = {
  /** Identificadores en el orden preferido. Los que falten van después. */
  order: DashboardSectionId[];
  hidden: DashboardSectionId[];
};

export const EMPTY_LAYOUT: DashboardLayout = { order: [], hidden: [] };

const known = (value: unknown): value is DashboardSectionId =>
  typeof value === "string" &&
  (DASHBOARD_SECTION_IDS as readonly string[]).includes(value);

/** Limpia lo que venga de la base: ids desconocidos y repetidos fuera. */
export function parseLayout(value: unknown): DashboardLayout {
  const list = (input: unknown): DashboardSectionId[] =>
    Array.isArray(input) ? [...new Set(input.filter(known))] : [];
  const row = (value ?? {}) as Record<string, unknown>;
  return { order: list(row.order), hidden: list(row.hidden) };
}

/** El orden final: lo elegido primero, el resto en el orden del catálogo. */
export function arrangeSections(
  layout: DashboardLayout = EMPTY_LAYOUT,
): DashboardSectionId[] {
  const hidden = new Set(layout.hidden);
  const chosen = layout.order.filter((id) => !hidden.has(id));
  const rest = DASHBOARD_SECTION_IDS.filter(
    (id) => !hidden.has(id) && !chosen.includes(id),
  );
  return [...chosen, ...rest];
}

/** Las doce con su estado, para el diálogo de ajustes. */
export function layoutRows(layout: DashboardLayout = EMPTY_LAYOUT) {
  const hidden = new Set(layout.hidden);
  const visible = arrangeSections({ ...layout, hidden: [] });
  return visible.map((id) => ({ id, visible: !hidden.has(id) }));
}

export type LayoutRow = { id: DashboardSectionId; visible: boolean };

/**
 * Lleva una tarjeta al sitio que ocupa otra, arrastrando el resto.
 *
 * Mover es siempre esto, tanto al soltar la fila encima de otra como al
 * pulsar las flechas del teclado, que pasan la vecina como destino.
 */
export function moveTo(
  rows: LayoutRow[],
  id: DashboardSectionId,
  target: DashboardSectionId,
): LayoutRow[] {
  const from = rows.findIndex((row) => row.id === id);
  const to = rows.findIndex((row) => row.id === target);
  if (from < 0 || to < 0 || from === to) return rows;
  const next = [...rows];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
