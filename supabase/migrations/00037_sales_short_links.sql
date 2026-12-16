-- Sales area, short links for the "Links com etiquetas" tab (Rafa, 16/12/2026).
--
-- bot.thiagoborrelli.com/l/<code> sends the visitor to the full link with its
-- UTM labels. A row is only "code -> link": no customer data. Rafa and
-- Thiago create rows from the tab (insert through can_view_sales, as
-- themselves); the public redirect reads with the service role. Only links to
-- thiagoborrelli.com can be stored, so the redirect can never send anyone to
-- another site. No update or delete policy: a printed link never changes.

create table if not exists public.sales_short_links (
  code text primary key check (code ~ '^[A-Za-z0-9]{4,12}$'),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  url text not null check (url like 'https://thiagoborrelli.com/%'),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create unique index if not exists sales_short_links_url
  on public.sales_short_links (workspace_id, url);

alter table public.sales_short_links enable row level security;

drop policy if exists "Sales viewers can read" on public.sales_short_links;
create policy "Sales viewers can read" on public.sales_short_links
  for select to authenticated
  using (public.can_view_sales(workspace_id));

drop policy if exists "Sales viewers can create links" on public.sales_short_links;
create policy "Sales viewers can create links" on public.sales_short_links
  for insert to authenticated
  with check (public.can_view_sales(workspace_id) and created_by = auth.uid());

drop policy if exists "Require authenticator code when enrolled" on public.sales_short_links;
create policy "Require authenticator code when enrolled" on public.sales_short_links
  as restrictive for all to authenticated
  using (public.session_meets_mfa()) with check (public.session_meets_mfa());
