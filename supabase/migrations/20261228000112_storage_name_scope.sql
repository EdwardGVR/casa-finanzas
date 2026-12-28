-- Las políticas de Storage comparaban `name` sin calificar dentro de una
-- subconsulta sobre una tabla que también tiene columna `name`: Postgres lo
-- resuelve a la columna de la tabla interna (accounts.name, inventory_items.name),
-- así que la ruta nunca coincidía y toda subida quedaba denegada. Los recibos no
-- sufrían el problema porque `transactions` no tiene columna `name`.
drop policy if exists card_images_read on storage.objects;
drop policy if exists card_images_insert on storage.objects;
drop policy if exists card_images_delete on storage.objects;

create policy card_images_read on storage.objects for select to authenticated
  using (bucket_id = 'cards' and public.has_module_access('accounts','view')
    and exists (select 1 from public.accounts a
      where a.household_id = public.current_household_id()
        and a.household_id::text = (storage.foldername(storage.objects.name))[1]
        and a.id::text = (storage.foldername(storage.objects.name))[2]));
create policy card_images_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'cards' and public.has_module_access('accounts','edit')
    and exists (select 1 from public.accounts a
      where a.household_id = public.current_household_id()
        and a.household_id::text = (storage.foldername(storage.objects.name))[1]
        and a.id::text = (storage.foldername(storage.objects.name))[2]));
create policy card_images_delete on storage.objects for delete to authenticated
  using (bucket_id = 'cards' and public.has_module_access('accounts','edit')
    and exists (select 1 from public.accounts a
      where a.household_id = public.current_household_id()
        and a.household_id::text = (storage.foldername(storage.objects.name))[1]
        and a.id::text = (storage.foldername(storage.objects.name))[2]));

drop policy if exists inventory_photos_read on storage.objects;
drop policy if exists inventory_photos_insert on storage.objects;
drop policy if exists inventory_photos_delete on storage.objects;

create policy inventory_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'inventory' and public.has_module_access('inventory','view')
    and exists (select 1 from public.inventory_items i
      where i.household_id = public.current_household_id()
        and i.household_id::text = (storage.foldername(storage.objects.name))[1]
        and i.id::text = (storage.foldername(storage.objects.name))[2]));
create policy inventory_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'inventory' and public.has_module_access('inventory','edit')
    and exists (select 1 from public.inventory_items i
      where i.household_id = public.current_household_id()
        and i.household_id::text = (storage.foldername(storage.objects.name))[1]
        and i.id::text = (storage.foldername(storage.objects.name))[2]));
create policy inventory_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'inventory' and public.has_module_access('inventory','edit')
    and exists (select 1 from public.inventory_items i
      where i.household_id = public.current_household_id()
        and i.household_id::text = (storage.foldername(storage.objects.name))[1]
        and i.id::text = (storage.foldername(storage.objects.name))[2]));
