-- Compras de la tarjeta que le prestaste a alguien: cuánto de cada compra es
-- suyo y cuánto ya te devolvió. Solo cuenta lo que está imputado a partidas de
-- esa compra; un abono suelto al préstamo no se reparte solo entre compras.
-- Sirve para reservar con el dinero que ya te entró en vez de anotarlo aparte.
create function public.card_purchase_loans(p_card uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with allowed as (
    select public.current_household_id() as household_id
    where public.has_module_access('accounts','view') and public.has_module_access('loans','view')
  ), purchases as (
    select t.id
    from allowed
    join public.transactions t on t.household_id = allowed.household_id and t.account_id = p_card
      and t.type = 'expense' and t.status = 'posted'
  ), lent as (
    select r.purchase_id, r.loan_id, round(r.amount * 100)::bigint as cents
    from public.loan_purchase_references r
    join purchases p on p.id = r.purchase_id
    union all
    select i.purchase_id, i.loan_id, sum(round(i.quantity * i.unit_cents))::bigint
    from public.loan_purchase_items i
    join purchases p on p.id = i.purchase_id
    where not exists (
      select 1 from public.loan_purchase_references r where r.loan_id = i.loan_id and r.purchase_id = i.purchase_id
    )
    group by i.purchase_id, i.loan_id
  ), recovered as (
    select i.purchase_id, sum(pay.amount_cents)::bigint as cents
    from public.loan_purchase_reference_items i
    join public.loan_reference_item_payments pay on pay.item_id = i.id
    join public.transactions t on t.id = pay.transaction_id and t.status = 'posted'
    join purchases p on p.id = i.purchase_id
    group by i.purchase_id
    union all
    select i.purchase_id, sum(pay.amount_cents)::bigint
    from public.loan_purchase_items i
    join public.loan_item_repayments pay on pay.loan_item_id = i.id
    join public.transactions t on t.id = pay.transaction_id and t.status = 'posted'
    join purchases p on p.id = i.purchase_id
    group by i.purchase_id
  ), together as (
    select l.purchase_id,
      sum(l.cents) as lent_cents,
      coalesce((select sum(r.cents) from recovered r where r.purchase_id = l.purchase_id), 0) as recovered_cents,
      jsonb_agg(distinct coalesce(person.name, loan.debtor)) as people
    from lent l
    join public.loans loan on loan.id = l.loan_id and loan.direction = 'lent'
    left join public.loan_people person on person.id = loan.person_id
    group by l.purchase_id
  )
  select coalesce(jsonb_object_agg(purchase_id, jsonb_build_object(
    'lent', round(lent_cents / 100.0, 2),
    'recovered', round(least(recovered_cents, lent_cents) / 100.0, 2),
    'people', people
  )), '{}'::jsonb)
  from together
$$;
revoke all on function public.card_purchase_loans(uuid) from public, anon;
grant execute on function public.card_purchase_loans(uuid) to authenticated;
