-- Los bancos mueven el corte de un mes a otro: el día configurado en la tarjeta
-- es la regla, y aquí queda la fecha real de cada ciclo cuando se desvía. Es el
-- registro histórico de los cortes: qué día cerró de verdad y cuándo venció.
-- Las compras no se tocan una por una; el reparto se deriva de estas fechas.
create table public.card_cycle_dates (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  created_by uuid not null,
  card_id uuid not null,
  -- Cierre que tocaba por el día de la tarjeta: identifica el ciclo.
  expected_closes_on date not null,
  closes_on date not null,
  due_on date not null,
  note text not null default '' check (length(note) <= 240),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, household_id),
  unique (card_id, expected_closes_on),
  check (due_on > closes_on),
  foreign key (created_by, household_id) references public.profiles(id, household_id),
  foreign key (card_id, household_id) references public.accounts(id, household_id)
);
create index card_cycle_dates_card_idx on public.card_cycle_dates (card_id, closes_on);

alter table public.card_cycle_dates enable row level security;
create policy card_cycle_dates_read on public.card_cycle_dates for select to authenticated
  using (household_id = (select public.current_household_id()) and (select public.has_module_access('accounts','view')));
grant select on public.card_cycle_dates to authenticated;

create function public.set_card_cycle_dates(
  p_card uuid, p_expected_closes_on date, p_closes_on date, p_due_on date, p_note text default ''
) returns uuid language plpgsql security definer set search_path = '' as $$
declare h uuid := public.current_household_id(); a public.accounts; result uuid; expected date; was date;
begin
  if h is null or not public.has_module_access('accounts','edit') then
    raise exception 'Sin permiso para ajustar los cortes';
  end if;
  select * into a from public.accounts
  where id = p_card and household_id = h and type = 'credit_card' and not is_archived;
  if not found then raise exception 'Tarjeta no disponible'; end if;
  if p_expected_closes_on is null or p_closes_on is null or p_due_on is null
    or not isfinite(p_closes_on) or not isfinite(p_due_on) or p_due_on <= p_closes_on then
    raise exception 'Revisa las fechas del corte';
  end if;
  -- El ciclo se identifica por el cierre que tocaba según el día de la tarjeta.
  expected := date_trunc('month', p_expected_closes_on)::date
    + least(a.statement_closing_day, extract(day from (date_trunc('month', p_expected_closes_on) + interval '1 month - 1 day'))::integer) - 1;
  if expected <> p_expected_closes_on then raise exception 'Ese ciclo no corresponde al día de corte de la tarjeta'; end if;
  -- Un corte no puede invadir al vecino: debe quedar dentro de su propio mes.
  if p_closes_on <= p_expected_closes_on - interval '1 month' or p_closes_on >= p_expected_closes_on + interval '1 month' then
    raise exception 'La fecha de corte debe quedar cerca de la que tocaba';
  end if;
  -- Cierre real que tenía este ciclo hasta ahora: el estado del banco se mueve con él.
  select d.closes_on into was from public.card_cycle_dates d
  where d.card_id = a.id and d.expected_closes_on = p_expected_closes_on;
  was := coalesce(was, p_expected_closes_on);
  if was <> p_closes_on and exists (
    select 1 from public.card_statements s where s.card_id = a.id and s.closes_on = p_closes_on
  ) then
    raise exception 'Ya hay un estado del banco registrado con esa fecha de corte';
  end if;
  insert into public.card_cycle_dates(household_id, created_by, card_id, expected_closes_on, closes_on, due_on, note)
  values (h, auth.uid(), a.id, p_expected_closes_on, p_closes_on, p_due_on, trim(coalesce(p_note, '')))
  on conflict (card_id, expected_closes_on) do update
    set closes_on = excluded.closes_on, due_on = excluded.due_on, note = excluded.note, updated_at = now()
  returning id into result;
  -- El estado del banco de ese ciclo sigue a su corte: no se queda en la fecha vieja.
  update public.card_statements s
    set closes_on = p_closes_on,
        starts_on = (p_closes_on - interval '1 month' + interval '1 day')::date,
        due_on = p_due_on,
        updated_at = now()
  where s.card_id = a.id and s.closes_on = was and was <> p_closes_on;
  return result;
end $$;

create function public.clear_card_cycle_dates(p_card uuid, p_expected_closes_on date) returns void
language plpgsql security definer set search_path = '' as $$
declare was date;
begin
  if not public.has_module_access('accounts','edit') then
    raise exception 'Sin permiso para ajustar los cortes';
  end if;
  select d.closes_on into was from public.card_cycle_dates d
  where d.card_id = p_card and d.expected_closes_on = p_expected_closes_on
    and d.household_id = public.current_household_id();
  if was is null then return; end if;
  if was <> p_expected_closes_on and exists (
    select 1 from public.card_statements s
    where s.card_id = p_card and s.closes_on = p_expected_closes_on
  ) then
    raise exception 'Ya hay un estado del banco registrado con la fecha habitual de corte';
  end if;
  -- Un estado del banco no puede vencer antes de su corte: corrígelo primero.
  if was <> p_expected_closes_on and exists (
    select 1 from public.card_statements s
    where s.card_id = p_card and s.closes_on = was and s.due_on <= p_expected_closes_on
  ) then
    raise exception 'Corrige antes la fecha límite del estado del banco de ese corte';
  end if;
  delete from public.card_cycle_dates
  where card_id = p_card and expected_closes_on = p_expected_closes_on
    and household_id = public.current_household_id();
  -- El estado del banco vuelve con el corte; su fecha de pago se conserva.
  update public.card_statements s
    set closes_on = p_expected_closes_on,
        starts_on = (p_expected_closes_on - interval '1 month' + interval '1 day')::date,
        updated_at = now()
  where s.card_id = p_card and s.closes_on = was and was <> p_expected_closes_on;
end $$;

-- El estado del banco ya puede registrarse con un cierre desplazado, siempre que
-- ese ciclo tenga su fecha real guardada.
create or replace function public.upsert_card_statement(p_id uuid,p_card_id uuid,p_closes_on date,p_due_on date,p_bank_cash_due numeric,p_note text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare h uuid := public.current_household_id(); a public.accounts; app numeric; paid numeric;
begin
  if h is null or not public.has_module_access('accounts','edit') then raise exception 'Sin permiso para conciliar tarjetas' using errcode='42501'; end if;
  select * into a from public.accounts where id=p_card_id and household_id=h and type='credit_card' and not is_archived for update;
  if a.id is null or p_id is null or p_closes_on is null or p_due_on is null or p_due_on<=p_closes_on
    or p_bank_cash_due is null or p_bank_cash_due<=0 or p_bank_cash_due<>round(p_bank_cash_due,2)
    or (p_closes_on <> date_trunc('month',p_closes_on)::date + least(a.statement_closing_day,extract(day from (date_trunc('month',p_closes_on)+interval '1 month - 1 day'))::integer)-1
      and not exists(select 1 from public.card_cycle_dates d where d.card_id=a.id and d.closes_on=p_closes_on)) then
    raise exception 'Datos del estado de cuenta inválidos'; end if;
  select coalesce(sum(x.amount),0) into paid from public.card_statement_allocations x join public.card_statements s on s.id=x.statement_id where s.card_id=a.id and s.closes_on=p_closes_on;
  if p_bank_cash_due < paid then raise exception 'El pago de contado no puede ser menor que lo ya abonado'; end if;
  select greatest(0,public.account_balance_on(a.id,p_closes_on)-public.card_unbilled_installments(a.id,p_closes_on)) into app;
  insert into public.card_statements(id,household_id,created_by,card_id,starts_on,closes_on,due_on,app_total,bank_cash_due,note)
  values(p_id,h,auth.uid(),a.id,(p_closes_on-interval '1 month'+interval '1 day')::date,p_closes_on,p_due_on,app,p_bank_cash_due,trim(coalesce(p_note,'')))
  on conflict(card_id,closes_on) do update set due_on=excluded.due_on,bank_cash_due=excluded.bank_cash_due,note=excluded.note,updated_at=now()
  returning id into p_id;
  return p_id;
end $$;

revoke all on function public.set_card_cycle_dates(uuid,date,date,date,text),
  public.clear_card_cycle_dates(uuid,date) from public, anon;
grant execute on function public.set_card_cycle_dates(uuid,date,date,date,text),
  public.clear_card_cycle_dates(uuid,date) to authenticated;
