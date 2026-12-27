-- Account sections, direct comment replies, private reply notifications and self-service account deletion.
alter table public.comments
  add column if not exists parent_comment_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'comments_parent_comment_id_fkey'
      and conrelid = 'public.comments'::regclass
  ) then
    alter table public.comments
      add constraint comments_parent_comment_id_fkey
      foreign key (parent_comment_id) references public.comments(id) on delete cascade;
  end if;
end $$;

create index if not exists comments_parent_comment_id_created_at_idx
  on public.comments(parent_comment_id, created_at);

create index if not exists comment_notifications_recipient_created_idx
  on public.comment_notifications(recipient_id, created_at desc);

create table if not exists public.comment_notifications (
  id uuid primary key default gen_random_uuid(),
  comment_id uuid not null references public.comments(id) on delete cascade,
  reply_id uuid not null unique references public.comments(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

alter table public.comment_notifications enable row level security;
revoke all on table public.comment_notifications from anon, authenticated;
grant select on table public.comment_notifications to authenticated;
grant update (read_at) on table public.comment_notifications to authenticated;

drop policy if exists "Users can read notifications about their comments" on public.comment_notifications;
create policy "Users can read notifications about their comments"
  on public.comment_notifications for select to authenticated
  using ((select auth.uid()) = recipient_id);

drop policy if exists "Users can mark their notifications as read" on public.comment_notifications;
create policy "Users can mark their notifications as read"
  on public.comment_notifications for update to authenticated
  using ((select auth.uid()) = recipient_id)
  with check ((select auth.uid()) = recipient_id);

create or replace function private.validate_comment_reply()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent public.comments%rowtype;
begin
  if new.parent_comment_id is null then
    return new;
  end if;

  select * into parent from public.comments where id = new.parent_comment_id;
  if not found then
    raise exception using errcode = '23503', message = 'Komentář, na který odpovídáš, už neexistuje.';
  end if;
  if parent.parent_comment_id is not null then
    raise exception using errcode = '22023', message = 'Odpovídat lze pouze na hlavní komentář.';
  end if;
  if parent.entity_type is distinct from new.entity_type
     or parent.entity_id is distinct from new.entity_id then
    raise exception using errcode = '22023', message = 'Odpověď musí patřit ke stejnému místu jako původní komentář.';
  end if;
  if parent.is_visible is false then
    raise exception using errcode = '22023', message = 'Na skrytý komentář nelze odpovědět.';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_comment_reply_before_insert on public.comments;
create trigger validate_comment_reply_before_insert
  before insert on public.comments
  for each row execute function private.validate_comment_reply();

create or replace function private.notify_comment_reply()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent_author uuid;
begin
  if new.parent_comment_id is null then
    return new;
  end if;
  select user_id into parent_author from public.comments where id = new.parent_comment_id;
  if parent_author is not null and parent_author <> new.user_id then
    insert into public.comment_notifications(comment_id, reply_id, recipient_id, actor_id)
    values (new.parent_comment_id, new.id, parent_author, new.user_id)
    on conflict (reply_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists notify_comment_reply_after_insert on public.comments;
create trigger notify_comment_reply_after_insert
  after insert on public.comments
  for each row execute function private.notify_comment_reply();

create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
begin
  if actor is null then
    raise exception using errcode = '42501', message = 'Pro smazání účtu se nejprve přihlas.';
  end if;

  delete from auth.sessions where user_id = actor;
  delete from public.comment_notifications where recipient_id = actor or actor_id = actor;
  delete from public.comment_reports where reporter_id = actor;
  delete from public.comments where user_id = actor;
  delete from public.favorites where user_id = actor;
  delete from private.comment_daily_usage where user_id = actor;
  delete from storage.objects
  where bucket_id = 'profile-avatars' and name like actor::text || '/%';
  delete from public.profiles where id = actor;
  delete from auth.users where id = actor;
end;
$$;

revoke all on function public.delete_own_account() from public, anon, authenticated;
grant execute on function public.delete_own_account() to authenticated;
revoke all on function private.validate_comment_reply() from public, anon, authenticated;
revoke all on function private.notify_comment_reply() from public, anon, authenticated;