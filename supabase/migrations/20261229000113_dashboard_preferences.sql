-- Qué tarjetas de Inicio ve cada usuario y en qué orden. Es preferencia
-- personal, no del hogar: cada quien ordena su pantalla.
--
-- Se guarda como preferencia sobre el catálogo del código, no como la lista
-- definitiva: `card_order` dice qué va antes y `hidden` qué se esconde. Una
-- tarjeta nueva aparece sola para todos, en vez de quedar invisible hasta que
-- cada usuario vuelva a entrar a los ajustes. El código descarta los
-- identificadores que ya no existan, así que no hace falta migrar nada al
-- quitar una tarjeta.
create table public.dashboard_preferences (
  user_id uuid primary key,
  household_id uuid not null,
  card_order text[] not null default '{}',
  hidden text[] not null default '{}',
  updated_at timestamptz not null default now(),
  foreign key (user_id, household_id) references public.profiles(id, household_id) on delete cascade,
  constraint dashboard_preferences_order_sane check (cardinality(card_order) <= 50),
  constraint dashboard_preferences_hidden_sane check (cardinality(hidden) <= 50)
);

create trigger dashboard_preferences_updated_at before update on public.dashboard_preferences
  for each row execute function public.set_updated_at();

alter table public.dashboard_preferences enable row level security;

create policy dashboard_preferences_self on public.dashboard_preferences
  for select to authenticated
  using (user_id = (select auth.uid()) and household_id = (select public.current_household_id()));
create policy dashboard_preferences_insert on public.dashboard_preferences
  for insert to authenticated
  with check (user_id = (select auth.uid()) and household_id = (select public.current_household_id())
    and (select public.has_module_access('dashboard','view')));
create policy dashboard_preferences_update on public.dashboard_preferences
  for update to authenticated
  using (user_id = (select auth.uid()) and household_id = (select public.current_household_id()))
  with check (user_id = (select auth.uid()) and household_id = (select public.current_household_id()));

grant select on public.dashboard_preferences to authenticated;
grant insert (user_id, household_id, card_order, hidden),
      update (card_order, hidden) on public.dashboard_preferences to authenticated;
grant all on public.dashboard_preferences to service_role;
