-- Community profile levels: +10 points per comment, +5 per favorite.
alter table public.profiles
  add column if not exists points integer not null default 0,
  add column if not exists is_supporter boolean not null default false,
  add column if not exists supporter_since timestamptz;

update public.profiles p
set points = coalesce((select count(*)::integer * 10 from public.comments c where c.user_id = p.id),0)
           + coalesce((select count(*)::integer * 5 from public.favorites f where f.user_id = p.id),0);

create or replace function public.adjust_profile_points()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
declare target_user uuid; delta integer;
begin
  if tg_table_name = 'comments' then
    target_user := case when tg_op = 'DELETE' then old.user_id else new.user_id end;
    delta := case when tg_op = 'DELETE' then -10 else 10 end;
  else
    target_user := case when tg_op = 'DELETE' then old.user_id else new.user_id end;
    delta := case when tg_op = 'DELETE' then -5 else 5 end;
  end if;
  update public.profiles set points = greatest(0, points + delta), updated_at = now() where id = target_user;
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

drop trigger if exists comments_award_profile_points on public.comments;
create trigger comments_award_profile_points after insert or delete on public.comments
for each row execute function public.adjust_profile_points();
drop trigger if exists favorites_award_profile_points on public.favorites;
create trigger favorites_award_profile_points after insert or delete on public.favorites
for each row execute function public.adjust_profile_points();

create or replace function public.get_comment_author_levels(p_user_ids uuid[])
returns table(user_id uuid, points integer, is_supporter boolean)
language sql stable security definer set search_path = public, pg_temp
as $$
  select p.id, p.points, p.is_supporter from public.profiles p
  where p.id = any(coalesce(p_user_ids, array[]::uuid[]));
$$;
revoke all on function public.get_comment_author_levels(uuid[]) from public;
grant execute on function public.get_comment_author_levels(uuid[]) to anon, authenticated;
