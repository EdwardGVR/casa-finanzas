alter table public.trip_details add column checklist jsonb not null default '[]';

-- Lock only this trip so simultaneous checkmarks from different devices compose.
create function public.trip_check(p_project uuid, op text, item uuid default null,
  label text default '', section text default '', note text default '', checked boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare entries jsonb; idx int;
begin
 if public.has_module_access('projects','edit') is not true then raise exception 'Sin acceso'; end if;
 select checklist into strict entries from public.trip_details
 where project_id=p_project and household_id=public.current_household_id() for update;
 if op='add' then
   if length(trim(label)) not between 1 and 100 or length(trim(section)) not between 1 and 60
     or length(note)>300 or label is null or section is null or note is null or jsonb_array_length(entries)>=500
     then raise exception 'Revisa los datos o el límite de pendientes'; end if;
   entries:=entries||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'label',trim(label),'section',trim(section),'note',trim(note),'done',false));
 elsif op in ('check','remove') then
   select ord-1 into strict idx from jsonb_array_elements(entries) with ordinality e(val,ord)
     where val->>'id'=item::text and not (val ? 'removed');
   if op='check' and checked is not null then
     entries:=jsonb_set(entries,array[idx::text,'done'],to_jsonb(checked));
   elsif op='remove' then
     entries:=case when entries->idx ? 'original' then jsonb_set(entries,array[idx::text,'removed'],'true') else entries-idx end;
   else raise exception 'Estado inválido'; end if;
 elsif op='clear' then
   select coalesce(jsonb_agg(case when val->>'done'='true' then val||'{"removed":true}' else val end order by ord),'[]')
     into entries from jsonb_array_elements(entries) with ordinality e(val,ord)
     where val->>'done'='false' or val ? 'original';
 elsif op='reset' then
   select coalesce(jsonb_agg((val-'removed')||'{"done":false}' order by ord),'[]') into entries
     from jsonb_array_elements(entries) with ordinality e(val,ord) where val ? 'original';
 else raise exception 'Acción inválida'; end if;
 update public.trip_details set checklist=entries where project_id=p_project and household_id=public.current_household_id();
 return entries;
end $$;
revoke all on function public.trip_check(uuid,text,uuid,text,text,text,boolean) from public,anon;
grant execute on function public.trip_check(uuid,text,uuid,text,text,text,boolean) to authenticated;
