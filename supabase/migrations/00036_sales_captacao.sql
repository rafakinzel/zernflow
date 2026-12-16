-- Sales area, tab "Captação L24" (Rafa, 16/12/2026, `Central de Vendas/portal/plano.md`).
--
-- Three tables, all written only by the server (service role: the
-- ActiveCampaign notice, the 15-minute check, the hourly Meta reader and the
-- daily Clarity snapshot) and read only through can_view_sales (00035), plus
-- the restrictive authenticator policy from 00030. No insert, update or
-- delete policy: nobody writes these from the app.

-- One row per signup to the launch list, not per person: someone who signs up
-- through two ads keeps both origins. The UTM labels and the device are read
-- from the contact in the ActiveCampaign API (fields 1-5 and 8), never from
-- the notice's body. `fingerprint` is list + contact + the five labels, so a
-- repeated notice for the same signup writes nothing new.
create table if not exists public.sales_signups (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  list_id text not null,
  ac_contact_id text not null,
  email text not null,
  subscribed_at timestamptz not null,
  utm_source text,
  utm_campaign text,
  utm_medium text,
  utm_content text,
  utm_term text,
  device text,
  fingerprint text not null,
  recorded_by text not null,
  created_at timestamptz not null default now()
);

create unique index if not exists sales_signups_fingerprint
  on public.sales_signups (workspace_id, fingerprint);
create index if not exists sales_signups_contact
  on public.sales_signups (workspace_id, list_id, ac_contact_id);

-- Meta spend, one row per ad per day (the account's own day), refreshed every
-- hour. Meta keeps adjusting the last 1-3 days, so those are read again.
create table if not exists public.sales_ad_spend (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  day date not null,
  ad_id text not null,
  ad_name text,
  adset_name text,
  campaign_name text,
  spend numeric(12, 2) not null default 0,
  impressions bigint not null default 0,
  link_clicks bigint not null default 0,
  currency text,
  updated_at timestamptz not null default now(),
  primary key (workspace_id, ad_id, day)
);

-- One Clarity snapshot a day. Clarity's export only reaches the last 1-3
-- days and allows about 10 calls a day, so the history lives here.
create table if not exists public.sales_clarity_daily (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  day date not null,
  metrics jsonb not null,
  fetched_at timestamptz not null default now(),
  primary key (workspace_id, day)
);

alter table public.sales_signups enable row level security;
alter table public.sales_ad_spend enable row level security;
alter table public.sales_clarity_daily enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['sales_signups', 'sales_ad_spend', 'sales_clarity_daily']
  loop
    execute format('drop policy if exists "Sales viewers can read" on public.%I', t);
    execute format(
      'create policy "Sales viewers can read" on public.%I for select to authenticated using (public.can_view_sales(workspace_id))',
      t
    );
    execute format('drop policy if exists "Require authenticator code when enrolled" on public.%I', t);
    execute format(
      'create policy "Require authenticator code when enrolled" on public.%I as restrictive for all to authenticated using (public.session_meets_mfa()) with check (public.session_meets_mfa())',
      t
    );
  end loop;
end $$;
