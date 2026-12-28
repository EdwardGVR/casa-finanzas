import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Las políticas de Storage se escriben a mano y no las cubre el typecheck: aquí
// se ejecutan de verdad, con RLS, contra una base limpia y sin red.
describe("políticas de las fotos de tarjeta en Storage", () => {
  let db: PGlite;
  const home = randomUUID(),
    other = randomUUID(),
    user = randomUUID(),
    card = randomUUID(),
    item = randomUUID();

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid language sql as $$ select '${user}'::uuid $$;
      create schema storage;
      create table storage.objects(
        id uuid primary key default gen_random_uuid(), bucket_id text, name text);
      create function storage.foldername(text) returns text[] language sql as $$
        select (string_to_array($1,'/'))[1:array_length(string_to_array($1,'/'),1)-1] $$;
      -- La tabla tiene su propia columna name: ahí estaba el choque de nombres.
      create table public.accounts(id uuid primary key, household_id uuid, name text);
      create table public.inventory_items(id uuid primary key, household_id uuid, name text);
      insert into public.accounts values('${card}','${home}','BAC - EconoMía');
      insert into public.inventory_items values('${item}','${home}','Taladro');
      create function public.current_household_id() returns uuid language sql as $$ select '${home}'::uuid $$;
      create function public.has_module_access(text,text) returns boolean language sql as $$ select true $$;
      alter table storage.objects enable row level security;
      grant usage on schema storage, public to authenticated;
      grant select, insert, delete on storage.objects to authenticated;
      grant select on public.accounts, public.inventory_items to authenticated;
    `);
    const sql = await readFile(
      "supabase/migrations/20261228000112_storage_name_scope.sql",
      "utf8",
    );
    // Solo las políticas: el resto de la migración toca tablas que aquí no están.
    for (const statement of sql.split(";"))
      if (/create policy/i.test(statement)) await db.exec(`${statement};`);
    await db.exec("set role authenticated");
  }, 30000);
  afterAll(async () => {
    await db?.close();
  });

  const upload = (bucket: string, path: string) =>
    db.query("insert into storage.objects(bucket_id,name) values($1,$2)", [
      bucket,
      path,
    ]);

  it("deja subir la foto de una tarjeta del hogar", async () => {
    await expect(
      upload("cards", `${home}/${card}/${randomUUID()}.jpg`),
    ).resolves.toBeDefined();
  });

  it("deja leer y borrar esa misma foto", async () => {
    const path = `${home}/${card}/${randomUUID()}.jpg`;
    await upload("cards", path);
    expect(
      await db.query("select name from storage.objects where name=$1", [path]),
    ).toMatchObject({ rows: [{ name: path }] });
    await db.query("delete from storage.objects where name=$1", [path]);
    expect(
      (await db.query("select 1 from storage.objects where name=$1", [path])).rows,
    ).toEqual([]);
  });

  it("no deja subir a la carpeta de otro hogar ni a una cuenta que no existe", async () => {
    await expect(
      upload("cards", `${other}/${card}/${randomUUID()}.jpg`),
    ).rejects.toThrow(/row-level security/);
    await expect(
      upload("cards", `${home}/${randomUUID()}/${randomUUID()}.jpg`),
    ).rejects.toThrow(/row-level security/);
  });

  it("aplica la misma regla a las fotos de inventario", async () => {
    await expect(
      upload("inventory", `${home}/${item}/${randomUUID()}.jpg`),
    ).resolves.toBeDefined();
    await expect(
      upload("inventory", `${other}/${item}/${randomUUID()}.jpg`),
    ).rejects.toThrow(/row-level security/);
  });
});
