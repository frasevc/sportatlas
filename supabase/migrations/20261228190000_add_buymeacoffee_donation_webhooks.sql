alter table public.profiles
  add column if not exists supporter_manual boolean not null default false;

update public.profiles
set supporter_manual = true
where is_supporter = true and supporter_manual = false;

create table if not exists public.bmc_donations (
  payment_id bigint primary key,
  supporter_email text,
  user_id uuid references auth.users(id) on delete set null,
  amount numeric(12,2) not null default 0,
  currency text not null default '',
  payment_status text not null check (payment_status in ('succeeded','refunded','failed','pending')),
  paid_at timestamptz,
  refunded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists bmc_donations_user_status_idx
  on public.bmc_donations(user_id, payment_status, currency, amount);

create table if not exists public.bmc_webhook_events (
  event_id bigint primary key,
  event_type text not null,
  payment_id bigint,
  processed_at timestamptz not null default now()
);

alter table public.bmc_donations enable row level security;
alter table public.bmc_webhook_events enable row level security;

revoke all on public.bmc_donations from anon, authenticated;
revoke all on public.bmc_webhook_events from anon, authenticated;
grant all on public.bmc_donations to service_role;
grant all on public.bmc_webhook_events to service_role;
