-- Foto propia de una tarjeta. El catálogo de productos trae imágenes oficiales,
-- pero no cubre toda tarjeta: aquí se guarda la que subes y su encuadre, para
-- que se vea igual en la Billetera, el panel y el detalle.
alter table public.accounts
  add column card_image_path text,
  -- Encuadre: la imagen entra completa (contain) y luego se acerca y se mueve.
  add column card_image_zoom numeric(6,3) not null default 1,
  add column card_image_x numeric(6,2) not null default 0,
  add column card_image_y numeric(6,2) not null default 0,
  add constraint accounts_card_image_zoom check (card_image_zoom between 0.5 and 4),
  add constraint accounts_card_image_offset check (
    card_image_x between -150 and 150 and card_image_y between -150 and 150
  ),
  -- Solo las tarjetas tienen foto: el resto de cuentas no la usa.
  add constraint accounts_card_image_only_cards check (
    card_image_path is null or type = 'credit_card'
  );

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('cards', 'cards', false, 10485760, array['image/jpeg','image/webp'])
on conflict (id) do nothing;

-- La ruta es household/cuenta/uuid.jpg: la política la comprueba contra la cuenta.
create policy card_images_read on storage.objects for select to authenticated
  using (bucket_id = 'cards' and public.has_module_access('accounts','view')
    and exists (select 1 from public.accounts a
      where a.household_id = public.current_household_id()
        and a.household_id::text = (storage.foldername(name))[1]
        and a.id::text = (storage.foldername(name))[2]));
create policy card_images_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'cards' and public.has_module_access('accounts','edit')
    and exists (select 1 from public.accounts a
      where a.household_id = public.current_household_id()
        and a.household_id::text = (storage.foldername(name))[1]
        and a.id::text = (storage.foldername(name))[2]));
create policy card_images_delete on storage.objects for delete to authenticated
  using (bucket_id = 'cards' and public.has_module_access('accounts','edit')
    and exists (select 1 from public.accounts a
      where a.household_id = public.current_household_id()
        and a.household_id::text = (storage.foldername(name))[1]
        and a.id::text = (storage.foldername(name))[2]));
