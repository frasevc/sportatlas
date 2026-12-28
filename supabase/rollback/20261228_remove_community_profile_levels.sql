-- Roll back the community profile level feature.
-- Run only if the matching frontend changes are also reverted.
drop trigger if exists comments_award_profile_points on public.comments;
drop trigger if exists favorites_award_profile_points on public.favorites;
drop function if exists public.get_comment_author_levels(uuid[]);
drop function if exists public.adjust_profile_points();
alter table public.profiles
  drop column if exists supporter_since,
  drop column if exists is_supporter,
  drop column if exists points;
