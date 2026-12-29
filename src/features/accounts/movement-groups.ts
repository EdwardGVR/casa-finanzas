import { decimalToCents } from "../finance/balances";
import { statementCloseFor } from "../finance/statement-label";

export type GroupMode = "day" | "month" | "statement";

type Movement = {
  date: string;
  type: string;
  amount: number;
  statement_closes_on?: string | null;
};

const MONTHS = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

function cents(value: number) {
  try {
    const result = decimalToCents(value);
    return Number.isSafeInteger(result) ? result : 0;
  } catch {
    return 0;
  }
}

export function monthLabel(key: string) {
  const [year, month] = key.split("-");
  const name = MONTHS[Number(month) - 1];
  return name ? `${name} ${year}` : key;
}

/**
 * Agrupa los movimientos por día, por mes o por corte de la tarjeta. Las
 * transferencias no suman a gastos ni a ingresos: mueven dinero entre cuentas
 * propias y contarlas inflaría el resumen del grupo.
 *
 * Por corte manda el que se haya elegido a mano: si el banco cobró una compra
 * en el corte siguiente al que le tocaba, aquí aparece donde el banco la puso.
 */
export function groupMovements<T extends Movement>(
  items: T[],
  mode: GroupMode,
  closingDay?: number | null,
) {
  const groups = new Map<string, { key: string; items: T[]; expense: number; income: number }>();
  for (const item of items) {
    const key =
      mode === "day"
        ? item.date
        : mode === "month"
          ? item.date.slice(0, 7)
          : item.statement_closes_on ??
            (closingDay ? statementCloseFor(item.date, closingDay) : null) ??
            item.date;
    const group = groups.get(key) ?? { key, items: [], expense: 0, income: 0 };
    group.items.push(item);
    if (item.type === "expense") group.expense += cents(item.amount);
    if (item.type === "income") group.income += cents(item.amount);
    groups.set(key, group);
  }
  return [...groups.values()]
    .sort((a, b) => b.key.localeCompare(a.key))
    .map((group) => ({ ...group, expense: group.expense / 100, income: group.income / 100 }));
}
