-- El corte de una compra deja de deducirse siempre de su fecha.
--
-- Los bancos a veces cobran una compra en el corte siguiente al que le tocaba
-- por fecha. Hasta ahora la única salida era mover la fecha de la compra, que
-- es mentir sobre cuándo ocurrió. Esta columna guarda el corte elegido a mano
-- y manda sobre el cálculo; la fecha de la compra no se toca.
--
-- Guarda el cierre *esperado* (el del día de corte de la tarjeta), no el real:
-- igual que `card_purchase_tracks.assigned_closes_on`, para que un ciclo que
-- el banco desplazó siga resolviéndose por `card_cycle_dates`.
alter table public.transactions add column statement_closes_on date;

comment on column public.transactions.statement_closes_on is
  'Corte al que el banco llevó esta compra, cuando no es el que toca por fecha. Null: se calcula.';

-- Los ajustes que ya existían vivían solo en las compras staged.
update public.transactions t
set statement_closes_on = tr.assigned_closes_on
from public.card_purchase_tracks tr
where tr.transaction_id = t.id and tr.assigned_closes_on is not null;

-- `assigned_closes_on` pasa a ser un espejo: lo escribe este trigger y nadie
-- más. Así las funciones que ya lo leen (staged, funding, notificaciones) no
-- cambian, y la fuente de verdad es una sola.
create function public.mirror_purchase_cut() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'transactions' then
    update public.card_purchase_tracks tr
      set assigned_closes_on = new.statement_closes_on
      where tr.transaction_id = new.id
        and tr.assigned_closes_on is distinct from new.statement_closes_on;
    return new;
  end if;
  if new.assigned_closes_on is null then
    select t.statement_closes_on into new.assigned_closes_on
    from public.transactions t where t.id = new.transaction_id;
  end if;
  return new;
end $$;

create trigger mirror_purchase_cut_on_transaction
  after update of statement_closes_on on public.transactions
  for each row when (old.statement_closes_on is distinct from new.statement_closes_on)
  execute function public.mirror_purchase_cut();

create trigger mirror_purchase_cut_on_track
  before insert on public.card_purchase_tracks
  for each row execute function public.mirror_purchase_cut();

-- Una sola puerta para ajustar el corte, venga de la lista de movimientos, de
-- la pestaña de reservas o de una compra staged.
create function public.set_purchase_cut(p_transaction uuid, p_closes_on date)
returns void language plpgsql security definer set search_path = '' as $$
declare h uuid := public.current_household_id(); t public.transactions; a public.accounts; expected date;
begin
  if h is null or not (public.has_module_access('accounts','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para ajustar el corte' using errcode='42501';
  end if;
  select * into t from public.transactions
    where id = p_transaction and household_id = h and type = 'expense' and status = 'posted';
  if t.id is null then raise exception 'Esa compra no se puede mover de corte'; end if;
  select * into a from public.accounts
    where id = t.account_id and household_id = h and type = 'credit_card';
  if a.id is null or a.statement_closing_day is null then
    raise exception 'El corte solo se ajusta en compras de tarjeta de crédito';
  end if;
  if p_closes_on is not null then
    -- Solo cortes de verdad de esta tarjeta, y nunca antes de la compra: el
    -- banco puede retrasar un cobro, no cobrarlo antes de que ocurriera.
    expected := date_trunc('month', p_closes_on)::date
      + least(a.statement_closing_day,
              extract(day from (date_trunc('month', p_closes_on) + interval '1 month - 1 day'))::integer) - 1;
    if p_closes_on <> expected or p_closes_on < t.date or p_closes_on > t.date + 400 then
      raise exception 'Elige un corte de esta tarjeta posterior a la compra';
    end if;
  end if;
  update public.transactions set statement_closes_on = p_closes_on, updated_at = now()
    where id = t.id;
end $$;

drop function public.set_staged_purchase_cut(uuid, date);

revoke all on function public.set_purchase_cut(uuid, date) from public, anon;
grant execute on function public.set_purchase_cut(uuid, date) to authenticated;
revoke all on function public.mirror_purchase_cut() from public, anon;
