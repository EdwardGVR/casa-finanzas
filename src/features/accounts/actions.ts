"use server";

import { confirmSaved } from "@/lib/save-confirmation";
import { revalidatePath } from "next/cache";
import { requireModule } from "@/features/permissions/queries";
import type { FormState } from "@/features/auth/schemas";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { accountIdSchema, accountSchema, bankNumberSchema } from "./schemas";
import { cardFrame } from "./card-frame";

export async function saveAccount(
  _: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, profile } = await requireModule("accounts", "edit");
  const parsed = accountSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success)
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  const id = formData.get("id");
  if (id && (typeof id !== "string" || !accountIdSchema.safeParse(id).success))
    return { error: "Cuenta inválida." };
  const values = parsed.data;
  if (id) {
    const { data: current, error } = await supabase
      .from("accounts")
      .select("type")
      .eq("id", id)
      .eq("household_id", profile.household_id)
      .maybeSingle();
    if (error || !current) return { error: "Cuenta no encontrada." };
    if (current.type !== values.type)
      return {
        error: "El tipo de una cuenta no se puede cambiar. Crea otra cuenta.",
      };
  }
  const bank = values.type === "checking" || values.type === "savings";
  const number = bankNumberSchema.safeParse(
    bank ? (formData.get("account_number") ?? "") : "",
  );
  if (!number.success)
    return {
      fieldErrors: {
        account_number: number.error.issues.map((i) => i.message),
      },
    };
  const result = bank
    ? await supabase.rpc("save_bank_account", {
        ...(id ? { p_id: id } : {}),
        p_data: {
          ...values,
          ...(formData.has("account_number")
            ? { account_number: number.data }
            : {}),
        },
      })
    : id
      ? await supabase
          .from("accounts")
          .update(values)
          .eq("id", id)
          .eq("household_id", profile.household_id)
          .eq("is_archived", false)
          .select("id")
          .maybeSingle()
      : await supabase
          .from("accounts")
          .insert({
            ...values,
            household_id: profile.household_id,
            created_by: profile.id,
          })
          .select("id")
          .single();
  if (result.error || !result.data)
    return {
      error:
        "No se pudo guardar la cuenta. Revisa los datos e intenta de nuevo.",
    };
  revalidatePath("/transactions");
  revalidatePath("/accounts");
  if (id) revalidatePath(`/accounts/${id}`);
  return { ok: id ? "Cuenta actualizada." : "Cuenta creada." };
}

export async function archiveAccount(formData: FormData) {
  const { supabase, profile } = await requireModule("accounts", "edit");
  const parsed = accountIdSchema.safeParse(formData.get("id"));
  if (!parsed.success) throw new Error("Cuenta inválida.");
  const { data, error } = await supabase
    .from("accounts")
    .update({ is_archived: true })
    .eq("id", parsed.data)
    .eq("household_id", profile.household_id)
    .eq("is_archived", false)
    .select("id")
    .maybeSingle();
  if (error || !data) throw new Error("No se pudo archivar la cuenta.");
  revalidatePath("/transactions");
  revalidatePath("/accounts");
  revalidatePath(`/accounts/${parsed.data}`);
  await confirmSaved("Cuenta archivada.");
}

// Foto propia de una tarjeta: se sube al bucket privado y la cuenta guarda su
// ruta y el encuadre. Mismo camino que las fotos de inventario.
async function cardAccess(id: string) {
  const { supabase, profile } = await requireModule("accounts", "edit");
  if (!accountIdSchema.safeParse(id).success) throw new Error("Tarjeta inválida.");
  const card = await supabase
    .from("accounts")
    .select("id,card_image_path")
    .eq("id", id)
    .eq("household_id", profile.household_id)
    .eq("type", "credit_card")
    .maybeSingle();
  if (card.error || !card.data) throw new Error("Tarjeta no disponible.");
  return { supabase, profile, card: card.data };
}

function refreshCard(id: string) {
  for (const path of ["/accounts", `/accounts/${id}`, "/dashboard"])
    revalidatePath(path);
}

export async function prepareCardImage(id: string) {
  const { profile } = await cardAccess(id);
  return `${profile.household_id}/${id}/${randomUUID()}.jpg`;
}

export async function saveCardImage(
  id: string,
  path: string,
  size: number,
  frame: { zoom: number; x: number; y: number },
) {
  const { supabase, profile, card } = await cardAccess(id);
  const prefix = `${profile.household_id}/${id}/`;
  if (
    !path.startsWith(prefix) ||
    !z.string().uuid().safeParse(path.slice(prefix.length, -4)).success ||
    !path.endsWith(".jpg") ||
    !Number.isInteger(size) ||
    size < 1 ||
    size > 10 * 1024 * 1024
  )
    throw new Error("Imagen inválida.");
  const info = await supabase.storage.from("cards").info(path);
  if (info.error || info.data?.contentType !== "image/jpeg" || info.data.size !== size)
    throw new Error("No se pudo verificar la imagen.");
  const saved = cardFrame(frame);
  const result = await supabase
    .from("accounts")
    .update({
      card_image_path: path,
      card_image_zoom: saved.zoom,
      card_image_x: saved.x,
      card_image_y: saved.y,
    })
    .eq("id", id)
    .eq("household_id", profile.household_id)
    .select("id")
    .maybeSingle();
  if (result.error || !result.data) throw new Error("No se pudo guardar la imagen.");
  if (card.card_image_path && card.card_image_path !== path)
    await supabase.storage.from("cards").remove([card.card_image_path]);
  refreshCard(id);
}

/** Reencuadrar la foto que ya está guardada, sin volver a subirla. */
export async function saveCardImageFrame(
  id: string,
  frame: { zoom: number; x: number; y: number },
) {
  const { supabase, profile, card } = await cardAccess(id);
  if (!card.card_image_path) throw new Error("Esta tarjeta no tiene imagen propia.");
  const saved = cardFrame(frame);
  const result = await supabase
    .from("accounts")
    .update({
      card_image_zoom: saved.zoom,
      card_image_x: saved.x,
      card_image_y: saved.y,
    })
    .eq("id", id)
    .eq("household_id", profile.household_id)
    .select("id")
    .maybeSingle();
  if (result.error || !result.data) throw new Error("No se pudo guardar el encuadre.");
  refreshCard(id);
}

export async function removeCardImage(id: string) {
  const { supabase, profile, card } = await cardAccess(id);
  const result = await supabase
    .from("accounts")
    .update({
      card_image_path: null,
      card_image_zoom: 1,
      card_image_x: 0,
      card_image_y: 0,
    })
    .eq("id", id)
    .eq("household_id", profile.household_id)
    .select("id")
    .maybeSingle();
  if (result.error || !result.data) throw new Error("No se pudo quitar la imagen.");
  if (card.card_image_path)
    await supabase.storage.from("cards").remove([card.card_image_path]);
  refreshCard(id);
}
