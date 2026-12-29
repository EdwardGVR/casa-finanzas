import { describe, expect, it } from "vitest";
import { loanShareCard } from "./share-card";
import type { Loan, LoanPerson } from "./schemas";

const loan = (over: Partial<Loan> = {}): Loan => ({
  id: "11111111-1111-1111-1111-111111111111",
  person_id: null,
  direction: "lent",
  debtor: "Shuwanos",
  amount: 3.01,
  date: "2026-12-18",
  expected_payment_date: "2026-12-31",
  notes: "Ingredientes cupcakes super",
  status: "paid",
  lent: 3.01,
  recovered: 3.01,
  pending: 0,
  overdue: false,
  source_account_id: null,
  source_account_name: null,
  source_account_type: null,
  has_purchase_items: true,
  already_recorded: false,
  ...over,
});

const persona: LoanPerson = {
  id: "22222222-2222-2222-2222-222222222222",
  name: "Shuwanos",
  emoji: "🐱",
  color: "#2fbf71",
};

const card = (over: Partial<Loan> = {}, extra = {}) =>
  loanShareCard({
    loan: loan(over),
    person: persona,
    timezone: "America/El_Salvador",
    ...extra,
  });

describe("loanShareCard", () => {
  it("resume un préstamo saldado como lo hace la tarjeta", () => {
    expect(card()).toMatchObject({
      person: "Shuwanos",
      emoji: "🐱",
      status: "Pagado",
      paid: true,
      heading: "Pendiente por cobrar",
      amount: "$0.00",
      caption: "Prestado $3.01 · Recuperado $3.01",
      dates: "Fecha: 2026-12-18 · Pago esperado: 2026-12-31",
      notes: "Ingredientes cupcakes super",
      alias: null,
    });
  });

  it("invierte el texto cuando la deuda es tuya", () => {
    expect(
      card({ direction: "borrowed", status: "active", pending: 3.01 }),
    ).toMatchObject({
      status: "Activo",
      heading: "Pendiente por pagar",
      caption: "Te prestó $3.01 · Abonado $3.01",
      dates: "Fecha: 2026-12-18 · Pagar antes de: 2026-12-31",
    });
  });

  it("omite el pago esperado cuando no hay fecha", () => {
    expect(card({ expected_payment_date: null }).dates).toBe(
      "Fecha: 2026-12-18",
    );
  });

  it("marca lo vencido y lo incobrable", () => {
    expect(card({ status: "active", overdue: true })).toMatchObject({
      status: "Vencido",
      alert: true,
    });
    expect(card({ status: "written_off" })).toMatchObject({
      status: "Incobrable",
      alert: true,
    });
    expect(card({ direction: "borrowed" })).toMatchObject({
      status: "Pagada",
      alert: false,
    });
    // Un préstamo al día no es una alerta aunque la fecha ya pasara.
    expect(card({ status: "paid", overdue: true }).alert).toBe(false);
  });

  it("conserva el nombre con que se registró si la persona se renombró", () => {
    expect(card({ debtor: "Los shuwanos" }).alias).toBe("Los shuwanos");
  });

  it("muestra el origen solo en lo que prestaste", () => {
    const origen = {
      source_account_name: "BAC",
      source_account_type: "credit_card",
    };
    expect(card(origen).origin).toBe("Origen: BAC · Tarjeta de crédito");
    expect(card({ ...origen, direction: "borrowed" }).origin).toBeNull();
  });

  it("escribe cada ítem con su pendiente y sus abonos", () => {
    const hecho = card(
      {},
      {
        items: [
          {
            id: "item",
            purchaseId: "compra",
            name: "Crema chantilly",
            quantity: 0.5,
            unitCents: 95,
            pendingCents: 0,
            payments: [
              {
                transactionId: "abono",
                cents: 48,
                date: "2026-12-23",
                createdAt: "2026-12-24T02:15:00.000Z",
              },
            ],
          },
        ],
      },
    );
    expect(hecho.items[0]).toMatchObject({
      name: "Crema chantilly",
      detail: "0.5 × $0.95 · Pendiente $0.00",
    });
    expect(hecho.items[0]?.payments[0]).toContain(
      "Abono $0.48 · Fecha del abono 2026-12-23 · Registrado 23/12/26",
    );
  });

  it("nombra el archivo sin tildes ni espacios", () => {
    expect(card({ debtor: "Jo Ramírez" }, { person: null }).filename).toBe(
      "Quipu-prestamo-jo-ramirez-2026-12-18.png",
    );
  });

  it("sin persona usa un icono según la dirección", () => {
    expect(card({}, { person: null }).emoji).toBe("🤝");
    expect(card({ direction: "borrowed" }, { person: null }).emoji).toBe("💳");
  });
});
