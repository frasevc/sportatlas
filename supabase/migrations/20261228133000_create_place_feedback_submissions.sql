create table if not exists public.place_feedback_submissions (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('club','facility')),
  entity_id text not null check (char_length(btrim(entity_id)) between 1 and 200),
  entity_name text not null check (char_length(btrim(entity_name)) between 1 and 200),
  category text not null check (category in ('Doplnění informací','Oprava nesprávných údajů','Nesprávná poloha','Neexistující nebo uzavřené místo','Jiné hlášení')),
  message text not null check (char_length(btrim(message)) between 1 and 3000),
  contact_email text check (contact_email is null or char_length(contact_email) <= 254),
  ip_hash text not null,
  status text not null default 'new' check (status in ('new','emailed','email_failed','reviewed','closed')),
  email_error text,
  created_at timestamptz not null default now()
);
create index if not exists place_feedback_submissions_ip_created_idx
  on public.place_feedback_submissions (ip_hash, created_at desc);
create index if not exists place_feedback_submissions_created_idx
  on public.place_feedback_submissions (created_at desc);
alter table public.place_feedback_submissions enable row level security;
revoke all on public.place_feedback_submissions from anon, authenticated;
grant all on public.place_feedback_submissions to service_role;
