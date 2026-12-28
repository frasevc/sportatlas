-- Award 20 points for each comment or reply and deduct the same amount on deletion.
-- Recalculate existing balances so historical comments use the new reward consistently.
create or replace function public.adjust_profile_points()
returns trigger
language plpgsql
security definer
set search_path = 'public', 'pg_temp'
as $function$
declare
  target_user uuid;
  delta integer;
begin
  if tg_table_name = 'comments' then
    target_user := case when tg_op = 'DELETE' then old.user_id else new.user_id end;
    delta := case when tg_op = 'DELETE' then -20 else 20 end;
  else
    target_user := case when tg_op = 'DELETE' then old.user_id else new.user_id end;
    delta := case when tg_op = 'DELETE' then -5 else 5 end;
  end if;

  update public.profiles
  set points = greatest(0, points + delta),
      updated_at = now()
  where id = target_user;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$function$;

update public.profiles p
set points =
  coalesce((select count(*)::integer * 20 from public.comments c where c.user_id = p.id), 0)
  + coalesce((select count(*)::integer * 5 from public.favorites f where f.user_id = p.id), 0),
    updated_at = now();
