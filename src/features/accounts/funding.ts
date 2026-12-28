import { decimalToCents } from "../finance/balances";

// Reservar es apartar el dinero de una compra en la cuenta de la tarjeta, antes
// de pagarle al banco. El estado sale de comparar lo reservado con el monto.
export type FundingState = "none" | "partial" | "full";

export type FundedPurchase = {
  amount: number;
  funded: number;
  // `expected` es el cierre que tocaba por el día de la tarjeta: identifica el
  // ciclo aunque el banco lo haya movido.
  due: { close: string; date: string; expected: string };
};

// La base solo guarda importes de dos decimales; cualquier otra cosa no cuenta.
function cents(value: number) {
  try {
    const result = decimalToCents(value);
    return Number.isSafeInteger(result) ? result : 0;
  } catch {
    return 0;
  }
}

export function fundingState(amount: number, funded: number): FundingState {
  const total = cents(amount);
  const reserved = cents(funded);
  if (reserved <= 0) return "none";
  return reserved >= total ? "full" : "partial";
}

export function fundingRemaining(amount: number, funded: number) {
  const left = cents(amount) - cents(funded);
  return left > 0 ? left / 100 : 0;
}

// Total, reservado y restante de un corte: la cabecera del estado de cuenta.
export function statementFunding(purchases: FundedPurchase[]) {
  const total = purchases.reduce((sum, item) => sum + cents(item.amount), 0);
  const reserved = purchases.reduce(
    (sum, item) => sum + Math.min(cents(item.amount), cents(item.funded)),
    0,
  );
  return {
    total: total / 100,
    reserved: reserved / 100,
    remaining: Math.max(0, total - reserved) / 100,
  };
}

// Las compras del corte van juntas y los cortes, del más reciente al más viejo.
export function groupByStatement<T extends FundedPurchase>(purchases: T[]) {
  const groups = new Map<
    string,
    { close: string; due: string; expected: string; purchases: T[] }
  >();
  for (const purchase of purchases) {
    const group = groups.get(purchase.due.close) ?? {
      close: purchase.due.close,
      due: purchase.due.date,
      expected: purchase.due.expected,
      purchases: [],
    };
    group.purchases.push(purchase);
    groups.set(purchase.due.close, group);
  }
  return [...groups.values()]
    .sort((a, b) => b.close.localeCompare(a.close))
    .map((group) => ({ ...group, totals: statementFunding(group.purchases) }));
}

// Una fila del corte: la compra que sigues y la que todavía no, se reservan igual.
export type FundableRow = {
  transactionId: string;
  description: string;
  date: string;
  amount: number;
  funded: number;
  funding: {
    id: string;
    amount: number;
    date: string;
    accountId: string;
    transferId: string | null;
  }[];
  loan: { lent: number; recovered: number; people: string[] } | null;
};
