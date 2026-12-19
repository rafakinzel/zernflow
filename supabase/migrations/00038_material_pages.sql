-- ============================================================
-- MIGRATION 38: MATERIAL PAGES
-- ============================================================

-- Sign-up pages for the free materials, one row each (Rafa, 19/12/2026).
-- The Central TB's routines write them through /api/v1/central/materiais and
-- materiais.thiagoborrelli.com/<slug> reads them, both with the service role.
-- No policy on purpose: nobody else reads or writes, since the row carries
-- the preview token and the PDF's address, which are behind the sign-up.

create table if not exists public.material_pages (
  slug text primary key check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}$'),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  titulo text not null,
  subtitulo text not null,
  itens text[] not null,
  pdf_path text not null,
  paginas text[] not null,
  ac_tag_id text,
  status text not null default 'previa' check (status in ('previa', 'no_ar')),
  previa_token text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status = 'previa' or ac_tag_id is not null)
);

alter table public.material_pages enable row level security;
revoke all on public.material_pages from anon, authenticated;

-- The page shows pictures of the PDF, kept next to it.
update storage.buckets
  set allowed_mime_types = array['application/pdf', 'image/jpeg']
  where id = 'iscas';
