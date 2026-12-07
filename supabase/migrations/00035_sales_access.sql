-- Sales area, step 0: who may see sales (Rafa, 07/12/2026).
--
-- Every other table is shared by everyone in the workspace (is_workspace_member).
-- Sales data must not be: customer names, purchases, refunds and payment
-- details are for Rafa and Thiago only, never for the rest of the team and
-- never for the Central door (which uses the service role through its own
-- routes and must not gain a sales route; see CLAUDE.md).
--
-- So access is a list of its own. A row here grants one person the sales area
-- of one workspace. Nobody can add or remove rows from the app: there is no
-- insert, update or delete policy, so only the SQL editor (or the service
-- role) changes the list. A person can read only their own row, which is how
-- the app knows whether to show the "Vendas" menu.
--
-- On top of the list, the sales area always demands the authenticator code
-- (aal2), even for someone with no factor enrolled: payment data is not read
-- with a password alone. Every sales table created later reads through
-- can_view_sales(workspace_id), plus the restrictive policy from 00030.

create table if not exists public.sales_viewers (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  note text,
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

alter table public.sales_viewers enable row level security;

drop policy if exists "People can see their own sales access" on public.sales_viewers;
create policy "People can see their own sales access" on public.sales_viewers
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Require authenticator code when enrolled" on public.sales_viewers;
create policy "Require authenticator code when enrolled" on public.sales_viewers
  as restrictive for all to authenticated
  using (public.session_meets_mfa()) with check (public.session_meets_mfa());

-- True only for a member of the workspace who is on the list and whose
-- session proved the authenticator code. Membership is checked too, so
-- removing someone from the team also removes their sales access.
create or replace function public.can_view_sales(ws_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
     and exists (
       select 1
       from public.sales_viewers v
       join public.workspace_members m
         on m.workspace_id = v.workspace_id and m.user_id = v.user_id
       where v.workspace_id = ws_id and v.user_id = auth.uid()
     );
$$;

-- Supabase grants anon execute on new functions by default, so anon is named.
revoke all on function public.can_view_sales(uuid) from public, anon;
grant execute on function public.can_view_sales(uuid) to authenticated;

-- Granting access (run by hand in the SQL editor, once per person):
--   insert into public.sales_viewers (workspace_id, user_id, note)
--   select m.workspace_id, u.id, 'Rafa, 07/12/2026'
--   from auth.users u
--   join public.workspace_members m on m.user_id = u.id
--   where u.email = '<email>';
