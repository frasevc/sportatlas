-- Guard user comments against profanity and enforce a per-user daily posting cap.
create or replace function private.guard_comment_content_and_daily_limit()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  actor uuid := auth.uid();
  normalized text;
  daily_count integer;
  local_day_start timestamptz;
begin
  normalized := regexp_replace(
    lower(translate(coalesce(new.content,''),'áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ','acdeeinorstuuyzACDEEINORSTUUYZ')),
    '[^a-z0-9]+',' ','g'
  );
  if normalized ~ '(^| )(kurv[a-z]*|pic[a-z]*|kokot[a-z]*|mrdat[a-z]*|mrdi[a-z]*|zmrde[a-z]*|zkurv[a-z]*|debil[a-z]*|idiot[a-z]*|retard[a-z]*|chuj[a-z]*|hovn[a-z]*|srack[a-z]*|curak[a-z]*|sukat[a-z]*|jeb[a-z]*|kripl[a-z]*|fuck[a-z]*|shit[a-z]*|bitch[a-z]*|asshole[a-z]*|motherfucker[a-z]*)( |$)' then
    raise exception using errcode='22023', message='Komentář obsahuje nevhodné nebo vulgární výrazy. Uprav prosím jeho znění.';
  end if;
  if tg_op = 'INSERT' then
    if actor is null or new.user_id is distinct from actor then
      raise exception using errcode='42501', message='Komentář můžeš přidat pouze pod svým účtem.';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));
    local_day_start := (date_trunc('day', now() at time zone 'Europe/Prague') at time zone 'Europe/Prague');
    select count(*) into daily_count from public.comments
      where user_id = actor and created_at >= local_day_start;
    if daily_count >= 50 then
      raise exception using errcode='P0001', message='Dosáhl/a jsi denního limitu 50 komentářů. Další můžeš přidat zítra.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists comments_guard_content_daily_limit on public.comments;
create trigger comments_guard_content_daily_limit
before insert or update of content on public.comments
for each row execute function private.guard_comment_content_and_daily_limit();
revoke all on function private.guard_comment_content_and_daily_limit() from public, anon, authenticated;
