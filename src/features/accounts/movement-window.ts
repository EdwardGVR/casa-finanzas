import { statementCloseFor, statementStart } from "../finance/statement-label";

// Qué tramo de movimientos carga la cuenta, y cuál es el anterior.
//
// La lista no se corta por número de filas sino por período: así el grupo más
// viejo que se ve está completo. Cortar por filas dejaba el corte más antiguo
// a medias y sin avisar, que es justo lo que escondía los cortes viejos de una
// tarjeta con mucho movimiento.
//
// En una tarjeta el período es su corte; en el resto de cuentas, el mes.

export type MovementWindow = { from: string; to: string };

const parse = (date: string) => {
  const value = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(value.getTime()) &&
    value.toISOString().slice(0, 10) === date
    ? value
    : null;
};

const iso = (value: Date) => value.toISOString().slice(0, 10);

export function dayBefore(date: string): string | null {
  const value = parse(date);
  if (!value) return null;
  value.setUTCDate(value.getUTCDate() - 1);
  return iso(value);
}

const monthStart = (date: string) => `${date.slice(0, 7)}-01`;

/** El primer día del período al que pertenece esa fecha. */
function periodStart(date: string, closingDay: number | null): string | null {
  if (!closingDay) return parse(date) ? monthStart(date) : null;
  const close = statementCloseFor(date, closingDay);
  return close ? statementStart(close, closingDay) : null;
}

/**
 * Desde cuándo cargar al abrir la cuenta: los `periods` períodos más recientes.
 * Sin tope por arriba, para que lo programado a futuro siga apareciendo.
 */
export function initialFrom(
  today: string,
  closingDay: number | null,
  periods = 3,
): string | null {
  let from = periodStart(today, closingDay);
  for (let step = 1; from && step < Math.max(1, periods); step++) {
    const previous = earlierWindow(from, closingDay);
    if (!previous) return from;
    from = previous.from;
  }
  return from;
}

/** El período inmediatamente anterior al tramo que ya está cargado. */
export function earlierWindow(
  from: string,
  closingDay: number | null,
): MovementWindow | null {
  const to = dayBefore(from);
  if (!to) return null;
  const start = periodStart(to, closingDay);
  return start ? { from: start, to } : null;
}
