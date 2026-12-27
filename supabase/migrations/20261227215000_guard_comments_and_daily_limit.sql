create table if not exists private.comment_daily_usage (
 user_id uuid not null references auth.users(id) on delete cascade,
 local_day date not null,
 comment_count integer not null default 0 check (comment_count >= 0 and comment_count <= 50),
 primary key (user_id, local_day)
);
alter table private.comment_daily_usage enable row level security;
revoke all on table private.comment_daily_usage from public, anon, authenticated;
create or replace function private.guard_comment_content_and_daily_limit()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public, private
as $$
declare actor uuid := auth.uid(); normalized text; daily_count integer; local_day date;
begin
 normalized := regexp_replace(lower(translate(coalesce(new.content,''),'áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ','acdeeinorstuuyzACDEEINORSTUUYZ')),'[^a-z0-9]+',' ','g');
 if normalized ~ '(^| )(kurv[a-z]*|pica[a-z]*|pice[a-z]*|pico[a-z]*|picus[a-z]*|kokot[a-z]*|mrdat[a-z]*|mrdi[a-z]*|zmrde[a-z]*|zkurv[a-z]*|debil[a-z]*|idiot[a-z]*|retard[a-z]*|chuj[a-z]*|hovn[a-z]*|srack[a-z]*|curak[a-z]*|sukat[a-z]*|jeb[a-z]*|kripl[a-z]*|fuck[a-z]*|shit[a-z]*|bitch[a-z]*|asshole[a-z]*|motherfucker[a-z]*)( |$)' then
  raise exception using errcode='22023', message='Komentář obsahuje nevhodné nebo vulgární výrazy. Uprav prosím jeho znění.';
 end if;
 if tg_op='INSERT' then
  if actor is null or new.user_id is distinct from actor then raise exception using errcode='42501', message='Komentář můžeš přidat pouze pod svým účtem.'; end if;
  local_day := (now() at time zone 'Europe/Prague')::date;
  insert into private.comment_daily_usage(user_id,local_day,comment_count) values(actor,local_day,1)
  on conflict (user_id,local_day) do update set comment_count=private.comment_daily_usage.comment_count+1
  where private.comment_daily_usage.comment_count < 50
  returning comment_count into daily_count;
  if not found then raise exception using errcode='P0001',message='Dosáhl/a jsi denního limitu 50 komentářů. Další můžeš přidat zítra.'; end if;
 end if;
 return new;
end; $$;
drop trigger if exists comments_guard_content_daily_limit on public.comments;
create trigger comments_guard_content_daily_limit before insert or update of content on public.comments for each row execute function private.guard_comment_content_and_daily_limit();
revoke all on function private.guard_comment_content_and_daily_limit() from public, anon, authenticated;