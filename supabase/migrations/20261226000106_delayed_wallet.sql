-- Android can deliver several notifications at once, with a receipt-time clock.
create or replace function public.delayed_wallet(c public.bank_captures,n public.bank_captures)
returns boolean language plpgsql stable security invoker set search_path='' as $$
declare a text; b text;
begin
 if n.source<>'wallet' or c.source='wallet' or c.state<>'confirmed' or c.transaction_id is null
    or c.household_id<>n.household_id or c.shared_card is null or c.shared_card is distinct from n.shared_card
    or c.kind<>'purchase' or n.kind<>'purchase' or c.cents<>n.cents or c.occurred<>n.occurred
    or c.last4 is null or c.last4 is distinct from n.last4 or c.standalone or n.standalone
 then return false; end if;
 if n.clock::time-c.clock::time not between interval '0' and interval '3 hours' then return false; end if;
 a:=public.capture_shop(c.merchant);
 b:=public.capture_shop(n.merchant);
 if least(length(a),length(b))<12 or abs(length(a)-length(b))>5
    or not (starts_with(a,b) or starts_with(b,a)) then return false; end if;
 -- Never infer a link from amount alone, or when another posted expense fits.
 return (select count(*)=1 and bool_and(t.id=c.transaction_id)
   from public.transactions t where t.household_id=c.household_id and t.account_id=c.shared_card
   and t.date=c.occurred and t.type='expense' and t.status='posted' and t.amount*100=c.cents);
exception when invalid_datetime_format or datetime_field_overflow then return false;
end $$;
revoke all on function public.delayed_wallet(public.bank_captures,public.bank_captures) from public,anon,authenticated;
grant execute on function public.delayed_wallet(public.bank_captures,public.bank_captures) to service_role;

create or replace function public.merge_capture() returns trigger language plpgsql set search_path='' as $$
declare candidates uuid[]; hit public.bank_captures; detail jsonb;
begin
 perform pg_advisory_xact_lock(hashtextextended(new.household_id::text,0));
 if new.kind='purchase' and not new.standalone then
   new.shared_card:=public.shared_capture_card(new.owner_id,new.household_id,new.last4,new.bank);
 end if;
 detail:=jsonb_build_object(new.source,jsonb_build_object('sender',new.owner_id,'fingerprint',new.fingerprint,'bank',new.bank,
    'merchant',new.merchant,'clock',new.clock,'occurred',new.occurred));
 new.evidence:=detail;
 if new.standalone then return new; end if;
 if exists(select from public.bank_captures c where c.household_id=new.household_id
   and (c.owner_id=new.owner_id or c.shared_card=new.shared_card or c.evidence->new.source->>'sender'=new.owner_id::text) and c.cents=new.cents
   and c.occurred between new.occurred-1 and new.occurred+1
   and c.evidence->new.source->>'fingerprint'=new.fingerprint) then return null; end if;
 select array_agg(c.id) into candidates from public.bank_captures c
 where c.household_id=new.household_id
 and ((c.shared_card is null and new.shared_card is null and c.owner_id=new.owner_id) or c.shared_card=new.shared_card) and c.cents=new.cents
 and c.occurred between new.occurred-1 and new.occurred+1 and c.state<>'discarded' and not c.standalone
 and (public.capture_matches(c,new) or public.delayed_wallet(c,new));
 if cardinality(candidates)=1 then
   select * into hit from public.bank_captures where id=candidates[1] for update;
   if hit.state<>'discarded' and not (hit.evidence ? new.source) then
     update public.bank_captures set evidence=evidence||detail,peer_bank=coalesce(peer_bank,new.peer_bank)
       where id=hit.id;
     return null;
   end if;
 end if;
 return new;
end $$;


create or replace function public.capture_existing()
returns table(capture_id uuid, movement uuid, title text, place text, account_name text, same_shop boolean)
language sql stable security invoker set search_path='' as $$
 select c.id,t.id,t.description,t.purchase_place,a.name,
 public.capture_shop(coalesce(nullif(t.purchase_place,''),t.description))=public.capture_shop(c.merchant)
 from public.bank_captures c join public.accounts a on a.household_id=c.household_id
 and a.type='credit_card' and c.last4 in(a.card_last_four,a.extension_last_four)
 join public.transactions t on t.account_id=a.id and t.household_id=c.household_id and t.date=c.occurred
 and t.type='expense' and t.status='posted' and t.amount*100=c.cents
 where c.household_id=public.current_household_id() and (c.owner_id=auth.uid() or c.shared_card=a.id) and c.kind='purchase' and c.state='pending'
 and (c.shared_card is null or c.shared_card=a.id)
 order by 6 desc nulls last
$$;
