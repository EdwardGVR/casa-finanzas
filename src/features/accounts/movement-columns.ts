import type { Database } from "@/lib/supabase/database.types";

type Enums = Database["public"]["Enums"];

// Las columnas que pinta la lista de movimientos de una cuenta. Están aquí
// para que la carga inicial y la de cada tramo posterior no se separen.
export const MOVEMENT_COLUMNS =
  "id,date,type,status,amount,description,category_id,card_payment_id,statement_closes_on,method:payment_methods!transactions_payment_method_id_household_id_fkey(name,type),source:accounts!transactions_account_id_household_id_fkey(type),destination:accounts!transactions_destination_account_id_household_id_fkey(type)";

export type Movement = {
  id: string;
  date: string;
  type: Enums["transaction_type"];
  status: Enums["transaction_status"];
  amount: number;
  description: string;
  category_id: string | null;
  /** Corte elegido a mano, cuando el banco no lo cobró en el que tocaba. */
  statement_closes_on: string | null;
  method: { name: string; type: Enums["payment_method_type"] } | null;
  source: { type: Enums["account_type"] } | null;
  destination: { type: Enums["account_type"] } | null;
};
