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

/** Sube o baja una tarjeta una posición dentro de la lista completa. */
export function moveSection(
  rows: { id: DashboardSectionId; visible: boolean }[],
  id: DashboardSectionId,
  direction: -1 | 1,
) {
  const from = rows.findIndex((row) => row.id === id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= rows.length) return rows;
  const next = [...rows];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
