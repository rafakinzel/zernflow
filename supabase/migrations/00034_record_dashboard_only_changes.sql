-- Two things the live database already has but no migration did (checked in
-- the SQL editor, 07/12/2026). A database rebuilt from these files would lack
-- them, so they are recorded here. Running this on the live database changes
-- nothing: every statement is a no-op there.

-- 1. zf_flow_backups: the snapshot table the flow-editing procedure in CLAUDE.md
-- writes to before touching a flow. It was created in the dashboard. Row level
-- security is on with no permissive policy, so only the service role (and the
-- SQL editor) can read or write it; it holds whole flows.
create table if not exists public.zf_flow_backups (
  id uuid primary key default gen_random_uuid(),
  flow_id uuid not null,
  note text,
  snapshot jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.zf_flow_backups enable row level security;

-- Same restrictive authenticator rule as every other table (00030).
drop policy if exists "Require authenticator code when enrolled" on public.zf_flow_backups;
create policy "Require authenticator code when enrolled" on public.zf_flow_backups
  as restrictive for all to authenticated
  using (public.session_meets_mfa()) with check (public.session_meets_mfa());

-- 2. is_workspace_member runs as its owner (security definer) inside 32
-- policies. A fixed search_path stops a lookup from resolving to an object
-- someone placed earlier on the path.
alter function public.is_workspace_member(uuid) set search_path = public, pg_temp;
