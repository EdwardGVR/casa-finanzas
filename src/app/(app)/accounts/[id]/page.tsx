import { BankNumber } from "@/features/accounts/components/bank-number";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TransactionDialog } from "@/features/transactions/components/transaction-dialog";
import { getTransactionOptions } from "@/features/transactions/queries";
import { archiveAccount } from "@/features/accounts/actions";
import { AccountForm } from "@/features/accounts/components/account-form";
import { getAccount, getBankNumbers } from "@/features/accounts/queries";
import { randomUUID } from "node:crypto";

import { CreditCardDetail } from "@/features/accounts/components/credit-card-detail";
import { AccountMovements } from "@/features/accounts/components/account-movements";

export const metadata = { title: "Detalle de cuenta" };
const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
export default async function AccountPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ section?: string }>;
}) {
  const { id } = await params;
  const { section } = await searchParams;
  const [result, numbers] = await Promise.all([
    getAccount(id),
    getBankNumbers(id),
  ]);
  const number = numbers.get(id);
  if (!result?.account) notFound();
  const {
    account,
    canEdit,
    statement,
    history,
    historyFrom,
    historyCategories,
    plans,
    schedule,
    today,
    firstClose,
    categories,
    canTransact,
    paymentAccounts,
    statements,
    payments,
    tracked,
    trackable,
    purchasesFrom,
    fundingAccount,
    fundingAvailable,
    cycleDates,
  } = result;
  const newMovement =
    canTransact && !account.is_archived ? (
      <TransactionDialog
        options={await getTransactionOptions()}
        initialAccountId={account.id}
      />
    ) : null;
  const card = account.type === "credit_card";
  const movements = (
    <AccountMovements
      accountId={account.id}
      items={history.map((item) => ({ ...item, amount: Number(item.amount) }))}
      categories={historyCategories}
      closingDay={account.statement_closing_day}
      from={historyFrom}
      editable={canTransact && canEdit && account.type === "credit_card"}
    />
  );
  if (card && statement)
    return (
      <CreditCardDetail
        newMovement={newMovement}
        initialSection={section}
        account={account}
        canEdit={canEdit}
        canTransact={canTransact}
        today={today}
        firstClose={firstClose}
        requestId={randomUUID()}
        estimate={statement}
        plans={plans}
        schedule={schedule}
        categories={categories}
        paymentAccounts={paymentAccounts}
        statements={statements}
        payments={payments}
        tracked={tracked}
        trackable={trackable}
        purchasesFrom={purchasesFrom}
        fundingAccount={fundingAccount}
        fundingAvailable={fundingAvailable}
        cycleDates={cycleDates}
        movements={movements}
      />
    );
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/accounts"
          className="text-muted-foreground hover:text-foreground text-sm"
        >
          ← Billetera
        </Link>
        {newMovement}
      </div>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {account.name}
          </h1>
          {number && <BankNumber value={number} name={account.name} />}
          <p className="text-muted-foreground mt-1 text-sm">
            {account.is_archived ? "Cuenta archivada" : "Cuenta activa"}
          </p>
        </div>
        <div className="bg-card rounded-xl border px-5 py-3 text-right">
          <p className="text-muted-foreground text-xs">Saldo actual</p>
          <p className="text-2xl font-semibold tabular-nums">
            {money.format(account.balance)}
          </p>
        </div>
      </header>
      {movements}
      {canEdit && !account.is_archived && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Editar cuenta</h2>
          <div className="bg-card rounded-2xl border p-5 sm:p-6">
            <AccountForm bankNumber={number} account={account} />
          </div>
          <form action={archiveAccount} className="pt-2">
            <input type="hidden" name="id" value={account.id} />
            <button
              type="submit"
              className="text-destructive focus-visible:ring-ring rounded text-sm font-medium underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
            >
              Archivar cuenta
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
