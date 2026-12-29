"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { CategoryIcon } from "@/features/catalogs/components/category-icon";
import { PaymentMethodBadge } from "@/features/transactions/components/payment-method-badge";
import { statementLabel } from "@/features/finance/statement-label";
import { earlierWindow } from "../movement-window";
import { loadAccountMovements } from "../movement-actions";
import { useStatementLabelFormat } from "@/lib/theme/use-statement-label";
import { formatUSD } from "@/lib/format";
import { groupMovements, monthLabel, type GroupMode } from "../movement-groups";
export type { Movement } from "../movement-columns";
import type { Movement } from "../movement-columns";

const LABELS: Record<string, string> = {
  income: "Ingreso",
  expense: "Gasto",
  transfer: "Transferencia",
  loan_out: "Préstamo",
  loan_repayment: "Abono",
  goal_contribution: "Aporte",
  goal_withdrawal: "Retiro",
};

function style(type: string) {
  if (type === "income" || type === "loan_repayment")
    return {
      chip: "bg-income/15 text-income",
      amount: "text-income",
      sign: "+",
    };
  if (type === "expense")
    return {
      chip: "bg-destructive/15 text-destructive",
      amount: "text-destructive",
      sign: "−",
    };
  if (type === "loan_out")
    return {
      chip: "bg-warning/15 text-warning",
      amount: "text-warning",
      sign: "−",
    };
  return {
    chip: "bg-muted text-muted-foreground",
    amount: "text-info",
    sign: "",
  };
}

const dateLabel = new Intl.DateTimeFormat("es", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export function AccountMovements({
  accountId,
  items,
  categories,
  closingDay,
  from,
}: {
  accountId: string;
  items: Movement[];
  categories: { id: string; name: string; icon: string; color: string }[];
  closingDay: number | null;
  /** Desde cuándo está cargado el historial; null si se cargó entero. */
  from: string | null;
}) {
  const [mode, setMode] = useState<GroupMode>(
    closingDay ? "statement" : "month",
  );
  const [loaded, setLoaded] = useState(items);
  const [since, setSince] = useState(from);
  const [emptyRuns, setEmptyRuns] = useState(0);
  const [loading, start] = useTransition();
  const { format } = useStatementLabelFormat();
  const period = closingDay ? "corte" : "mes";

  function older() {
    const window = since && earlierWindow(since, closingDay);
    if (!window) return;
    start(async () => {
      const rows = await loadAccountMovements({
        account: accountId,
        from: window.from,
        to: window.to,
      });
      setSince(window.from);
      // Un período vacío no quiere decir que no quede nada detrás: puede ser
      // un mes sin usar la cuenta. Dos seguidos ya se avisan, sin bloquear el
      // botón, porque el dato cierto solo lo tiene la base.
      setEmptyRuns(rows.length ? 0 : emptyRuns + 1);
      if (rows.length) setLoaded((current) => [...current, ...rows]);
    });
  }

  const byId = new Map(categories.map((category) => [category.id, category]));
  const groups = groupMovements(loaded, mode, closingDay);
  const heading = (key: string) =>
    mode === "day"
      ? key
      : mode === "month"
        ? monthLabel(key)
        : statementLabel(key, closingDay ?? 1, format);

  const modes: [GroupMode, string][] = [
    ["day", "Día"],
    ["month", "Mes"],
    ...(closingDay ? ([["statement", "Corte"]] as [GroupMode, string][]) : []),
  ];

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Movimientos recientes</h2>
        <div
          role="radiogroup"
          aria-label="Agrupar movimientos"
          className="bg-muted/40 flex rounded-lg p-1 text-sm"
        >
          {modes.map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mode === value}
              onClick={() => setMode(value)}
              className={`min-h-9 rounded-md px-3 font-medium transition-colors ${
                mode === value
                  ? "bg-background shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {!groups.length && (
        <p className="text-muted-foreground rounded-xl border border-dashed p-4 text-sm">
          Sin movimientos en{" "}
          {closingDay ? "los últimos cortes" : "los últimos meses"}.
        </p>
      )}
      {groups.map((group) => (
        <div key={group.key} className="space-y-2">
          <div className="text-muted-foreground flex flex-wrap items-baseline justify-between gap-x-4 px-1 text-xs">
            <span className="text-foreground text-sm font-medium">
              {heading(group.key)}
            </span>
            <span className="tabular-nums">
              {group.items.length}{" "}
              {group.items.length === 1 ? "movimiento" : "movimientos"}
              {group.expense > 0 && ` · Gastos ${formatUSD(group.expense)}`}
              {group.income > 0 && ` · Ingresos ${formatUSD(group.income)}`}
            </span>
          </div>
          <ul className="divide-border divide-y rounded-xl border">
            {group.items.map((item) => {
              const tone = style(item.type);
              const category = item.category_id
                ? byId.get(item.category_id)
                : undefined;
              return (
                <li key={item.id}>
                  <Link
                    href={`/transactions/${item.id}`}
                    className="hover:bg-muted/50 flex items-center justify-between gap-3 px-4 py-3 text-sm"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">
                        {item.description || LABELS[item.type] || "Movimiento"}
                      </span>
                      <span className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-xs">
                        <span
                          className={`rounded-full px-1.5 py-0.5 font-medium ${tone.chip}`}
                        >
                          {LABELS[item.type] ?? "Movimiento"}
                        </span>
                        <PaymentMethodBadge
                          transactionType={item.type}
                          method={item.method}
                          accountType={
                            item.source?.type ?? item.destination?.type
                          }
                        />
                        {category && (
                          <span className="flex items-center gap-1.5">
                            <CategoryIcon
                              icon={category.icon}
                              color={category.color}
                              className="size-3.5"
                            />
                            {category.name}
                          </span>
                        )}
                        {item.date}
                        {item.status === "pending" && "· Pendiente"}
                      </span>
                    </span>
                    <strong className={`shrink-0 tabular-nums ${tone.amount}`}>
                      {tone.sign}
                      {formatUSD(Number(item.amount))}
                    </strong>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {since && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-muted-foreground text-xs">
            Cargado desde el {dateLabel.format(new Date(`${since}T00:00:00Z`))}
            {emptyRuns >= 2 &&
              ` · sin movimientos en los ${emptyRuns} ${period === "corte" ? "cortes" : "meses"} anteriores`}
          </p>
          <div className="flex items-center gap-3">
            <Link
              href={`/transactions?account=${accountId}`}
              className="text-primary text-sm font-medium"
            >
              Ver todo
            </Link>
            <button
              type="button"
              onClick={older}
              disabled={loading}
              className="bg-muted hover:bg-muted/70 min-h-9 rounded-lg px-3 text-sm font-medium disabled:opacity-50"
            >
              {loading ? "Cargando…" : `Cargar ${period} anterior`}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
