// Un corte se nombra por los meses que abarca, no por sus fechas: el que cierra
// el 6 de diciembre cubre del 7 de noviembre al 6 de diciembre, o sea «Nov – Dic 26».
export type StatementLabelFormat = "compact" | "long";

const LONG = [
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
const SHORT = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function parse(date: string) {
  if (!ISO.test(date)) return null;
  const value = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date ? value : null;
}

/** Primer día del período que termina en ese corte. */
export function statementStart(closesOn: string, closingDay: number) {
  const close = parse(closesOn);
  if (!close || !Number.isInteger(closingDay) || closingDay < 1 || closingDay > 31) return null;
  // El día del mes anterior puede no existir (31 en febrero): se toma el último.
  const year = close.getUTCFullYear();
  const month = close.getUTCMonth() - 1;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const previous = new Date(Date.UTC(year, month, Math.min(closingDay, lastDay)));
  previous.setUTCDate(previous.getUTCDate() + 1);
  return previous.toISOString().slice(0, 10);
}

export function statementLabel(
  closesOn: string,
  closingDay: number,
  format: StatementLabelFormat = "compact",
) {
  const close = parse(closesOn);
  if (!close) return closesOn;
  const startsOn = statementStart(closesOn, closingDay);
  const start = startsOn ? parse(startsOn) : null;
  const names = format === "long" ? LONG : SHORT;
  const closeMonth = names[close.getUTCMonth()];
  const closeYear = close.getUTCFullYear();

  if (!start) return format === "long" ? `${closeMonth} ${closeYear}` : `${closeMonth} ${String(closeYear).slice(2)}`;
  const startMonth = names[start.getUTCMonth()];
  const startYear = start.getUTCFullYear();

  if (format === "long") {
    // El año solo se repite cuando el período cruza de un año al siguiente.
    return startYear === closeYear
      ? `${startMonth} - ${closeMonth} ${closeYear}`
      : `${startMonth} ${startYear} - ${closeMonth} ${closeYear}`;
  }
  const short = (year: number) => String(year).slice(2);
  return startYear === closeYear
    ? `${startMonth} – ${closeMonth} ${short(closeYear)}`
    : `${startMonth} ${short(startYear)} – ${closeMonth} ${short(closeYear)}`;
}

/** Corte que contiene esa fecha: el primer cierre que cae en ella o después. */
export function statementCloseFor(date: string, closingDay: number) {
  const value = parse(date);
  if (!value || !Number.isInteger(closingDay) || closingDay < 1 || closingDay > 31) return null;
  const at = (year: number, month: number) => {
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return new Date(Date.UTC(year, month, Math.min(closingDay, lastDay)));
  };
  let close = at(value.getUTCFullYear(), value.getUTCMonth());
  if (close < value) close = at(value.getUTCFullYear(), value.getUTCMonth() + 1);
  return close.toISOString().slice(0, 10);
}

export type CycleDates = { expectedClosesOn: string; closesOn: string; dueOn: string };

/**
 * Corte al que pertenece una fecha cuando algún ciclo cerró en otro día. El
 * ciclo ajustado manda sobre el cálculo del día fijo: una compra cae en él si
 * ocurre después del cierre del ciclo anterior y hasta su propio cierre real.
 */
export function statementCycleFor(date: string, closingDay: number, cycles: CycleDates[] = []) {
  const natural = statementCloseFor(date, closingDay);
  if (!natural) return null;
  const byExpected = new Map(cycles.map((cycle) => [cycle.expectedClosesOn, cycle]));
  const realClose = (expected: string) => byExpected.get(expected)?.closesOn ?? expected;
  const previousOf = (expected: string) => {
    const start = statementStart(expected, closingDay);
    return start ? dayBefore(start) : null;
  };

  // Un ajuste nunca mueve el cierre más de un mes, así que solo el ciclo natural
  // y sus dos vecinos pueden reclamar esta fecha.
  const candidates = [previousOf(natural), natural, statementCloseFor(dayAfter(natural), closingDay)];
  for (const expected of candidates) {
    if (!expected) continue;
    const previous = previousOf(expected);
    const opensAfter = previous ? realClose(previous) : "";
    const closesOn = realClose(expected);
    if (date > opensAfter && date <= closesOn)
      return { closesOn, expectedClosesOn: expected, dueOn: byExpected.get(expected)?.dueOn ?? null };
  }
  return { closesOn: realClose(natural), expectedClosesOn: natural, dueOn: byExpected.get(natural)?.dueOn ?? null };
}

function dayAfter(date: string) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString().slice(0, 10);
}

function dayBefore(date: string) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() - 1);
  return value.toISOString().slice(0, 10);
}
