create or replace function public.get_comment_daily_remaining()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(
    0,
    50 - coalesce((
      select usage.comment_count
      from private.comment_daily_usage as usage
      where usage.user_id = (select auth.uid())
        and usage.local_day = ((now() at time zone 'Europe/Prague')::date)
    ), 0)
  );
$$;

revoke all on function public.get_comment_daily_remaining() from public, anon, authenticated;
grant execute on function public.get_comment_daily_remaining() to authenticated;