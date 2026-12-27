create or replace function private.guard_comment_content_and_daily_limit()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
  actor uuid := auth.uid();
  normalized text;
  daily_count integer;
  v_local_day date;
begin
  normalized := regexp_replace(
    lower(translate(coalesce(new.content,''),'áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ','acdeeinorstuuyzACDEEINORSTUUYZ')),
    '[^a-z0-9]+',' ','g'
  );

  if normalized ~ '(^| )(kurv[a-z]*|pica[a-z]*|pice[a-z]*|pico[a-z]*|picus[a-z]*|kokot[a-z]*|mrdat[a-z]*|mrdi[a-z]*|zmrde[a-z]*|zkurv[a-z]*|debil[a-z]*|idiot[a-z]*|retard[a-z]*|chuj[a-z]*|hovn[a-z]*|srack[a-z]*|curak[a-z]*|sukat[a-z]*|jeb[a-z]*|kripl[a-z]*|fuck[a-z]*|shit[a-z]*|bitch[a-z]*|asshole[a-z]*|motherfucker[a-z]*)( |$)' then
    raise exception using errcode='22023', message='Komentář obsahuje nevhodné nebo vulgární výrazy. Uprav prosím jeho znění.';
  end if;

  if tg_op = 'INSERT' then
    if actor is null or new.user_id is distinct from actor then
      raise exception using errcode='42501', message='Komentář můžeš přidat pouze pod svým účtem.';
    end if;

    v_local_day := (now() at time zone 'Europe/Prague')::date;

    insert into private.comment_daily_usage as usage (user_id, local_day, comment_count)
    values (actor, v_local_day, 1)
    on conflict on constraint comment_daily_usage_pkey
    do update set comment_count = usage.comment_count + 1
    where usage.comment_count < 50
    returning comment_count into daily_count;

    if not found then
      raise exception using errcode='P0001', message='Dosáhl/a jsi denního limitu 50 komentářů. Další můžeš přidat zítra.';
    end if;
  end if;

  return new;
end;
$function$;
