-- Reservar una compra: apartar su monto en la cuenta donde junto el dinero de la
-- tarjeta (p. ej. «Agrícola - Credit Cards») antes de pagarle al banco. Reservar
-- no toca la tarjeta ni el patrimonio: una transferencia entre cuentas propias es
-- neutra y la reserva solo dice de quién es el dinero que ya está en esa cuenta.
-- Abonar sigue siendo pagarle a la tarjeta; saldar sigue siendo cubrir el corte.
-- Lo vivo se deriva al leer: cuando el corte de la compra queda saldado, su
-- reserva deja de ocupar saldo. Así, corregir o borrar un pago nunca desincroniza.

alter table public.accounts add column funding_account_id uuid;
alter table public.accounts add constraint accounts_funding_account_fkey
  foreign key (funding_account_id, household_id) references public.accounts(id, household_id);
alter table public.accounts add constraint accounts_funding_account_self
  check (funding_account_id is distinct from id);

create function public.validate_funding_account() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.funding_account_id is not null then
    if new.type <> 'credit_card' then
      raise exception 'Solo las tarjetas tienen cuenta de reserva';
    end if;
    if not exists (
      select 1 from public.accounts a
      where a.id = new.funding_account_id and a.household_id = new.household_id and a.type <> 'credit_card'
    ) then
      raise exception 'La cuenta de reserva debe ser una cuenta propia que no sea tarjeta';
    end if;
  end if;
  return new;
end $$;

create trigger accounts_funding_account
before insert or update of funding_account_id, type on public.accounts
for each row execute function public.validate_funding_account();

create table public.card_purchase_funding (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  created_by uuid not null,
  track_id uuid not null,
  account_id uuid not null,
  transfer_id uuid,
  amount numeric(14,2) not null check (amount > 0),
  funded_on date not null,
  notes text,
  created_at timestamptz not null default now(),
  unique (id, household_id),
  foreign key (created_by, household_id) references public.profiles(id, household_id),
  foreign key (track_id, household_id) references public.card_purchase_tracks(id, household_id) on delete cascade,
  foreign key (account_id, household_id) references public.accounts(id, household_id),
  -- Sin la transferencia que movió el dinero no hay reserva que sostener.
  foreign key (transfer_id, household_id) references public.transactions(id, household_id) on delete cascade
);
create index card_purchase_funding_track_idx on public.card_purchase_funding (track_id);
create index card_purchase_funding_transfer_idx on public.card_purchase_funding (transfer_id);

alter table public.card_purchase_funding enable row level security;
create policy card_purchase_funding_read on public.card_purchase_funding for select to authenticated
  using (household_id = (select public.current_household_id()) and (select public.has_module_access('accounts','view')));
grant select on public.card_purchase_funding to authenticated;

create function public.card_funding_account(p_card uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select funding_account_id from public.accounts
  where id = p_card and household_id = public.current_household_id()
    and (public.has_module_access('accounts','view') or public.has_module_access('dashboard','view'))
$$;

create function public.set_card_funding_account(p_card uuid, p_account uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare h uuid := public.current_household_id();
begin
  if h is null or not public.has_module_access('accounts','edit') then
    raise exception 'Sin permiso para configurar la tarjeta';
  end if;
  if p_account is not null and not exists (
    select 1 from public.accounts where id = p_account and household_id = h and type <> 'credit_card' and not is_archived
  ) then
    raise exception 'Elige una cuenta propia que no sea tarjeta';
  end if;
  update public.accounts set funding_account_id = p_account, updated_at = now()
  where id = p_card and household_id = h and type = 'credit_card';
  if not found then raise exception 'Tarjeta no disponible'; end if;
end $$;

-- Reservas que todavía ocupan saldo: las de compras cuyo corte no se ha saldado.
create function public.funding_live_total(p_account uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(f.amount), 0)
  from public.card_purchase_funding f
  join public.card_purchase_tracks tr on tr.id = f.track_id and tr.household_id = f.household_id
  join public.transactions t on t.id = tr.transaction_id and t.household_id = tr.household_id
  join public.accounts card on card.id = tr.card_id and card.household_id = tr.household_id
  left join lateral public.purchase_card_cycle(
    t.date, card.statement_closing_day, card.payment_due_day, tr.assigned_closes_on
  ) cycle on true
  where f.household_id = public.current_household_id()
    and card.funding_account_id = p_account
    and (cycle.closes_on is null or not public.card_cut_settled(tr.card_id, cycle.closes_on))
$$;

create function public.funding_account_available(p_account uuid, p_date date) returns numeric
language sql stable security definer set search_path = '' as $$
  select greatest(0, coalesce(public.account_balance_on(p_account, p_date), 0) - public.funding_live_total(p_account))
$$;

-- Total, reservado y restante de un corte: la cabecera del estado de cuenta.
create function public.card_statement_funding(p_card uuid, p_closes_on date)
returns table(total numeric, reserved numeric, remaining numeric)
language sql stable security definer set search_path = '' as $$
  with card as (
    select a.id, a.statement_closing_day, a.payment_due_day
    from public.accounts a
    where a.id = p_card and a.household_id = public.current_household_id() and a.type = 'credit_card'
      and (public.has_module_access('accounts','view') or public.has_module_access('dashboard','view'))
  ), charges as (
    select t.amount, tr.id as track_id
    from card c
    join public.transactions t on t.account_id = c.id and t.household_id = public.current_household_id()
      and t.type = 'expense' and t.status = 'posted'
    left join public.card_purchase_tracks tr on tr.transaction_id = t.id and tr.household_id = t.household_id
    left join lateral public.purchase_card_cycle(
      t.date, c.statement_closing_day, c.payment_due_day, tr.assigned_closes_on
    ) cycle on true
    where cycle.closes_on = p_closes_on
  ), reserved as (
    select coalesce(sum(f.amount), 0) as amount
    from public.card_purchase_funding f
    where f.household_id = public.current_household_id()
      and f.track_id in (select track_id from charges where track_id is not null)
  )
  select coalesce(sum(c.amount), 0),
    (select amount from reserved),
    greatest(0, coalesce(sum(c.amount), 0) - (select amount from reserved))
  from charges c
$$;

-- p_transfer: true mueve el dinero ahora (cuenta elegida → cuenta de reserva);
-- false lo toma del saldo libre que ya hay en la cuenta de reserva, para repartir
-- entre varias compras una transferencia que ya hiciste.
create function public.reserve_card_purchase(
  p_id uuid, p_track_id uuid, p_amount numeric, p_date date,
  p_account_id uuid, p_transfer boolean, p_description text, p_notes text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  h uuid := public.current_household_id();
  tr public.card_purchase_tracks;
  purchase public.transactions;
  funding uuid;
  reserved numeric;
  today date;
  transfer uuid;
begin
  if h is null or not (public.has_module_access('accounts','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para reservar compras';
  end if;
  if p_id is null then raise exception 'Solicitud inválida'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  -- Reintento del mismo toque: devuelve la reserva que ya quedó.
  select f.transfer_id into transfer from public.card_purchase_funding f where f.id = p_id and f.household_id = h;
  if found then return transfer; end if;

  select * into tr from public.card_purchase_tracks where id = p_track_id and household_id = h for update;
  if not found then raise exception 'Compra en seguimiento no disponible'; end if;
  select * into purchase from public.transactions where id = tr.transaction_id and household_id = h;
  if not found then raise exception 'Compra no disponible'; end if;

  funding := public.card_funding_account(tr.card_id);
  if funding is null then raise exception 'Configura la cuenta donde reservas el dinero de esta tarjeta'; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) or p_amount > 999999999999.99 then
    raise exception 'Monto inválido';
  end if;
  select coalesce(sum(amount), 0) into reserved from public.card_purchase_funding where track_id = tr.id and household_id = h;
  if reserved + p_amount > purchase.amount then
    raise exception 'La reserva supera lo que falta de esta compra';
  end if;
  select (now() at time zone timezone)::date into today from public.households where id = h;
  if p_date is null or p_date > today then raise exception 'La reserva no puede tener fecha futura'; end if;
  if p_date < purchase.date then raise exception 'La reserva no puede ser anterior a la compra'; end if;

  if coalesce(p_transfer, false) then
    if p_account_id is null or p_account_id = funding then
      raise exception 'Elige una cuenta distinta de la cuenta de reserva';
    end if;
    if not exists (
      select 1 from public.accounts where id = p_account_id and household_id = h and type <> 'credit_card' and not is_archived
    ) then
      raise exception 'Cuenta de origen inválida';
    end if;
    if p_amount > public.account_balance_on(p_account_id, p_date) then
      raise exception 'Saldo insuficiente en la cuenta de origen';
    end if;
    insert into public.transactions(household_id, created_by, type, amount, date, account_id, destination_account_id, description, notes)
    values (
      h, auth.uid(), 'transfer', p_amount, p_date, p_account_id, funding,
      left(coalesce(nullif(trim(p_description), ''), 'Reserva · ' || coalesce(nullif(purchase.description, ''), 'compra')), 240),
      nullif(trim(p_notes), '')
    ) returning id into transfer;
  elsif p_amount > public.funding_account_available(funding, p_date) then
    raise exception 'La cuenta de reserva no tiene saldo libre suficiente';
  end if;

  insert into public.card_purchase_funding(id, household_id, created_by, track_id, account_id, transfer_id, amount, funded_on, notes)
  values (
    p_id, h, auth.uid(), tr.id,
    case when coalesce(p_transfer, false) then p_account_id else funding end,
    transfer, p_amount, p_date, nullif(trim(p_notes), '')
  );
  update public.card_purchase_tracks set staged = true where id = tr.id and household_id = h and not staged;
  return transfer;
end $$;

create function public.release_card_purchase_funding(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (public.has_module_access('accounts','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para liberar reservas';
  end if;
  -- La transferencia se conserva: el dinero sí se movió a la cuenta de reserva.
  delete from public.card_purchase_funding where id = p_id and household_id = public.current_household_id();
end $$;

revoke all on function public.card_funding_account(uuid), public.set_card_funding_account(uuid,uuid),
  public.funding_live_total(uuid), public.funding_account_available(uuid,date),
  public.card_statement_funding(uuid,date), public.validate_funding_account(),
  public.reserve_card_purchase(uuid,uuid,numeric,date,uuid,boolean,text,text),
  public.release_card_purchase_funding(uuid) from public, anon;
grant execute on function public.card_funding_account(uuid), public.set_card_funding_account(uuid,uuid),
  public.funding_live_total(uuid), public.funding_account_available(uuid,date),
  public.card_statement_funding(uuid,date),
  public.reserve_card_purchase(uuid,uuid,numeric,date,uuid,boolean,text,text),
  public.release_card_purchase_funding(uuid) to authenticated;
