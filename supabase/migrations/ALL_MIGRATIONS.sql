-- =============================================
-- ZERNFLOW - COMBINED MIGRATIONS
-- Generated from supabase/migrations/*.sql, in order.
-- Paste this entire file into Supabase SQL Editor
-- https://supabase.com/dashboard/project/_/sql/new
-- =============================================

-- ============================================================
-- MIGRATION 1: INITIAL SCHEMA
-- ============================================================
-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- ============================================================
-- WORKSPACES
-- ============================================================
create table workspaces (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  slug text not null unique,
  late_api_key_encrypted text,
  global_keywords jsonb default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table workspace_members (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner',
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create index idx_workspace_members_user on workspace_members(user_id);

-- ============================================================
-- CHANNELS
-- ============================================================
create table channels (
  id uuid primary key default uuid_generate_v4(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  platform text not null check (platform in ('facebook', 'instagram', 'twitter', 'telegram', 'bluesky', 'reddit')),
  late_account_id text not null,
  username text,
  display_name text,
  profile_picture text,
  webhook_id text,
  webhook_secret text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, late_account_id)
);

create index idx_channels_workspace on channels(workspace_id);

-- ============================================================
-- CONTACTS (CRM)
-- ============================================================
create table contacts (
  id uuid primary key default uuid_generate_v4(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  display_name text,
  email text,
  avatar_url text,
  is_subscribed boolean not null default true,
  last_interaction_at timestamptz,
  metadata jsonb default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_contacts_workspace on contacts(workspace_id);
create index idx_contacts_last_interaction on contacts(workspace_id, last_interaction_at desc);

create table contact_channels (
  id uuid primary key default uuid_generate_v4(),
  contact_id uuid not null references contacts(id) on delete cascade,
  channel_id uuid not null references channels(id) on delete cascade,
  platform_sender_id text not null,
  platform_username text,
  created_at timestamptz not null default now(),
  unique (channel_id, platform_sender_id)
);

create index idx_contact_channels_contact on contact_channels(contact_id);

create table tags (
  id uuid primary key default uuid_generate_v4(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  color text default '#6366f1',
  created_at timestamptz not null default now(),
  unique (workspace_id, name)
);

create table contact_tags (
  contact_id uuid not null references contacts(id) on delete cascade,
  tag_id uuid not null references tags(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (contact_id, tag_id)
);

create table custom_field_definitions (
  id uuid primary key default uuid_generate_v4(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  slug text not null,
  type text not null default 'text' check (type in ('text', 'number', 'boolean', 'date', 'url', 'email')),
  created_at timestamptz not null default now(),
  unique (workspace_id, slug)
);

create table contact_custom_fields (
  contact_id uuid not null references contacts(id) on delete cascade,
  field_id uuid not null references custom_field_definitions(id) on delete cascade,
  value text not null,
  updated_at timestamptz not null default now(),
  primary key (contact_id, field_id)
);

-- ============================================================
-- FLOWS
-- ============================================================
create table flows (
  id uuid primary key default uuid_generate_v4(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  description text,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  nodes jsonb not null default '[]'::jsonb,
  edges jsonb not null default '[]'::jsonb,
  viewport jsonb,
  version integer not null default 1,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_flows_workspace on flows(workspace_id);
create index idx_flows_status on flows(workspace_id, status);

create table triggers (
  id uuid primary key default uuid_generate_v4(),
  flow_id uuid not null references flows(id) on delete cascade,
  channel_id uuid references channels(id) on delete set null,
  type text not null check (type in ('keyword', 'postback', 'quick_reply', 'welcome', 'default', 'comment_keyword')),
  config jsonb not null default '{}'::jsonb,
  priority integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index idx_triggers_channel_type on triggers(channel_id, type, is_active);
create index idx_triggers_flow on triggers(flow_id);

create table flow_sessions (
  id uuid primary key default uuid_generate_v4(),
  contact_id uuid not null references contacts(id) on delete cascade,
  flow_id uuid not null references flows(id) on delete cascade,
  channel_id uuid not null references channels(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'completed', 'expired', 'cancelled')),
  current_node_id text,
  variables jsonb not null default '{}'::jsonb,
  flow_stack jsonb not null default '[]'::jsonb,
  waiting_until timestamptz,
  waiting_for_input boolean not null default false,
  human_takeover_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_flow_sessions_contact_active on flow_sessions(contact_id, channel_id) where status = 'active';

-- ============================================================
-- CONVERSATIONS & MESSAGES
-- ============================================================
create table conversations (
  id uuid primary key default uuid_generate_v4(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  channel_id uuid not null references channels(id) on delete cascade,
  contact_id uuid not null references contacts(id) on delete cascade,
  late_conversation_id text,
  platform text not null,
  status text not null default 'open' check (status in ('open', 'closed', 'snoozed')),
  assigned_to uuid references auth.users(id) on delete set null,
  last_message_at timestamptz,
  last_message_preview text,
  unread_count integer not null default 0,
  is_automation_paused boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (channel_id, contact_id)
);

create index idx_conversations_workspace on conversations(workspace_id, last_message_at desc);
create index idx_conversations_status on conversations(workspace_id, status);

create table messages (
  id uuid primary key default uuid_generate_v4(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  direction text not null check (direction in ('inbound', 'outbound')),
  text text,
  attachments jsonb,
  quick_reply_payload text,
  postback_payload text,
  callback_data text,
  platform_message_id text,
  sent_by_flow_id uuid references flows(id) on delete set null,
  sent_by_node_id text,
  sent_by_user_id uuid references auth.users(id) on delete set null,
  status text not null default 'sent' check (status in ('pending', 'sent', 'delivered', 'failed')),
  created_at timestamptz not null default now()
);

create index idx_messages_conversation on messages(conversation_id, created_at);

-- ============================================================
-- BROADCASTS
-- ============================================================
create table broadcasts (
  id uuid primary key default uuid_generate_v4(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'sending', 'completed', 'cancelled')),
  message_content jsonb not null default '{}'::jsonb,
  segment_filter jsonb,
  scheduled_for timestamptz,
  total_recipients integer not null default 0,
  sent integer not null default 0,
  delivered integer not null default 0,
  failed integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_broadcasts_workspace on broadcasts(workspace_id);

create table broadcast_recipients (
  id uuid primary key default uuid_generate_v4(),
  broadcast_id uuid not null references broadcasts(id) on delete cascade,
  contact_id uuid not null references contacts(id) on delete cascade,
  channel_id uuid not null references channels(id) on delete cascade,
  status text not null default 'pending',
  sent_at timestamptz,
  error_message text
);

create index idx_broadcast_recipients_broadcast on broadcast_recipients(broadcast_id, status);

-- ============================================================
-- JOBS & ANALYTICS
-- ============================================================
create table scheduled_jobs (
  id uuid primary key default uuid_generate_v4(),
  type text not null,
  payload jsonb not null default '{}'::jsonb,
  run_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'processing', 'completed', 'failed')),
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now()
);

create index idx_scheduled_jobs_pending on scheduled_jobs(run_at) where status = 'pending';

create table analytics_events (
  id uuid primary key default uuid_generate_v4(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  flow_id uuid references flows(id) on delete set null,
  contact_id uuid references contacts(id) on delete set null,
  event_type text not null,
  metadata jsonb,
  created_at timestamptz not null default now()
);

create index idx_analytics_workspace on analytics_events(workspace_id, created_at desc);
create index idx_analytics_flow on analytics_events(flow_id, created_at desc);

-- ============================================================
-- ENABLE REALTIME
-- ============================================================
alter publication supabase_realtime add table conversations;
alter publication supabase_realtime add table messages;

-- ============================================================
-- UPDATED_AT TRIGGER
-- ============================================================
create or replace function update_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger set_updated_at before update on workspaces for each row execute function update_updated_at();
create trigger set_updated_at before update on channels for each row execute function update_updated_at();
create trigger set_updated_at before update on contacts for each row execute function update_updated_at();
create trigger set_updated_at before update on flows for each row execute function update_updated_at();
create trigger set_updated_at before update on flow_sessions for each row execute function update_updated_at();
create trigger set_updated_at before update on conversations for each row execute function update_updated_at();
create trigger set_updated_at before update on broadcasts for each row execute function update_updated_at();

-- ============================================================
-- AUTO-CREATE WORKSPACE ON SIGNUP
-- ============================================================
create or replace function handle_new_user()
returns trigger as $$
declare
  ws_id uuid;
  user_name text;
  workspace_slug text;
begin
  user_name := coalesce(
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'name',
    split_part(new.email, '@', 1)
  );
  workspace_slug := lower(regexp_replace(user_name, '[^a-zA-Z0-9]', '-', 'g')) || '-' || substr(new.id::text, 1, 8);

  insert into public.workspaces (name, slug)
  values (user_name || '''s Workspace', workspace_slug)
  returning id into ws_id;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (ws_id, new.id, 'owner');

  return new;
exception when others then
  raise log 'handle_new_user error: % %', sqlerrm, sqlstate;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ============================================================
-- MIGRATION 2: RLS POLICIES
-- ============================================================
-- ============================================================
-- ROW LEVEL SECURITY POLICIES
-- ============================================================
-- All tables are filtered by workspace_id.
-- Users can only access rows in workspaces they belong to.
-- Service role key bypasses RLS (used in webhook handler).
-- ============================================================

-- Helper function: check if user belongs to workspace
create or replace function is_workspace_member(ws_id uuid)
returns boolean as $$
  select exists (
    select 1 from workspace_members
    where workspace_id = ws_id and user_id = auth.uid()
  );
$$ language sql security definer stable;

-- ============================================================
-- WORKSPACES
-- ============================================================
alter table workspaces enable row level security;

create policy "Users can view their workspaces"
  on workspaces for select
  using (is_workspace_member(id));

create policy "Users can update their workspaces"
  on workspaces for update
  using (is_workspace_member(id));

-- ============================================================
-- WORKSPACE MEMBERS
-- ============================================================
alter table workspace_members enable row level security;

-- SELECT uses direct user_id check to avoid infinite recursion
-- (is_workspace_member queries workspace_members, which would trigger RLS again)
create policy "Members can view their workspace memberships"
  on workspace_members for select
  using (user_id = auth.uid());

create policy "Owners can insert members"
  on workspace_members for insert
  with check (
    exists (
      select 1 from workspace_members wm
      where wm.workspace_id = workspace_members.workspace_id
        and wm.user_id = auth.uid()
        and wm.role = 'owner'
    )
  );

create policy "Owners can update members"
  on workspace_members for update
  using (
    exists (
      select 1 from workspace_members wm
      where wm.workspace_id = workspace_members.workspace_id
        and wm.user_id = auth.uid()
        and wm.role = 'owner'
    )
  );

create policy "Owners can delete members"
  on workspace_members for delete
  using (
    exists (
      select 1 from workspace_members wm
      where wm.workspace_id = workspace_members.workspace_id
        and wm.user_id = auth.uid()
        and wm.role = 'owner'
    )
  );

-- ============================================================
-- CHANNELS
-- ============================================================
alter table channels enable row level security;

create policy "Users can view channels in their workspaces"
  on channels for select
  using (is_workspace_member(workspace_id));

create policy "Users can manage channels in their workspaces"
  on channels for all
  using (is_workspace_member(workspace_id));

-- ============================================================
-- CONTACTS
-- ============================================================
alter table contacts enable row level security;

create policy "Users can view contacts in their workspaces"
  on contacts for select
  using (is_workspace_member(workspace_id));

create policy "Users can manage contacts in their workspaces"
  on contacts for all
  using (is_workspace_member(workspace_id));

-- ============================================================
-- CONTACT CHANNELS
-- ============================================================
alter table contact_channels enable row level security;

create policy "Users can view contact channels via contact"
  on contact_channels for select
  using (
    exists (
      select 1 from contacts c
      where c.id = contact_channels.contact_id
        and is_workspace_member(c.workspace_id)
    )
  );

create policy "Users can manage contact channels"
  on contact_channels for all
  using (
    exists (
      select 1 from contacts c
      where c.id = contact_channels.contact_id
        and is_workspace_member(c.workspace_id)
    )
  );

-- ============================================================
-- TAGS
-- ============================================================
alter table tags enable row level security;

create policy "Users can view tags in their workspaces"
  on tags for select
  using (is_workspace_member(workspace_id));

create policy "Users can manage tags in their workspaces"
  on tags for all
  using (is_workspace_member(workspace_id));

-- ============================================================
-- CONTACT TAGS
-- ============================================================
alter table contact_tags enable row level security;

create policy "Users can view contact tags"
  on contact_tags for select
  using (
    exists (
      select 1 from contacts c
      where c.id = contact_tags.contact_id
        and is_workspace_member(c.workspace_id)
    )
  );

create policy "Users can manage contact tags"
  on contact_tags for all
  using (
    exists (
      select 1 from contacts c
      where c.id = contact_tags.contact_id
        and is_workspace_member(c.workspace_id)
    )
  );

-- ============================================================
-- CUSTOM FIELD DEFINITIONS
-- ============================================================
alter table custom_field_definitions enable row level security;

create policy "Users can view custom fields in their workspaces"
  on custom_field_definitions for select
  using (is_workspace_member(workspace_id));

create policy "Users can manage custom fields in their workspaces"
  on custom_field_definitions for all
  using (is_workspace_member(workspace_id));

-- ============================================================
-- CONTACT CUSTOM FIELDS
-- ============================================================
alter table contact_custom_fields enable row level security;

create policy "Users can view contact custom fields"
  on contact_custom_fields for select
  using (
    exists (
      select 1 from contacts c
      join contact_custom_fields ccf on ccf.contact_id = c.id
      where c.id = contact_custom_fields.contact_id
        and is_workspace_member(c.workspace_id)
    )
  );

create policy "Users can manage contact custom fields"
  on contact_custom_fields for all
  using (
    exists (
      select 1 from contacts c
      where c.id = contact_custom_fields.contact_id
        and is_workspace_member(c.workspace_id)
    )
  );

-- ============================================================
-- FLOWS
-- ============================================================
alter table flows enable row level security;

create policy "Users can view flows in their workspaces"
  on flows for select
  using (is_workspace_member(workspace_id));

create policy "Users can manage flows in their workspaces"
  on flows for all
  using (is_workspace_member(workspace_id));

-- ============================================================
-- TRIGGERS
-- ============================================================
alter table triggers enable row level security;

create policy "Users can view triggers via flow"
  on triggers for select
  using (
    exists (
      select 1 from flows f
      where f.id = triggers.flow_id
        and is_workspace_member(f.workspace_id)
    )
  );

create policy "Users can manage triggers via flow"
  on triggers for all
  using (
    exists (
      select 1 from flows f
      where f.id = triggers.flow_id
        and is_workspace_member(f.workspace_id)
    )
  );

-- ============================================================
-- FLOW SESSIONS
-- ============================================================
alter table flow_sessions enable row level security;

create policy "Users can view flow sessions via flow"
  on flow_sessions for select
  using (
    exists (
      select 1 from flows f
      where f.id = flow_sessions.flow_id
        and is_workspace_member(f.workspace_id)
    )
  );

-- ============================================================
-- CONVERSATIONS
-- ============================================================
alter table conversations enable row level security;

create policy "Users can view conversations in their workspaces"
  on conversations for select
  using (is_workspace_member(workspace_id));

create policy "Users can manage conversations in their workspaces"
  on conversations for all
  using (is_workspace_member(workspace_id));

-- ============================================================
-- MESSAGES
-- ============================================================
alter table messages enable row level security;

create policy "Users can view messages via conversation"
  on messages for select
  using (
    exists (
      select 1 from conversations conv
      where conv.id = messages.conversation_id
        and is_workspace_member(conv.workspace_id)
    )
  );

create policy "Users can insert messages via conversation"
  on messages for insert
  with check (
    exists (
      select 1 from conversations conv
      where conv.id = messages.conversation_id
        and is_workspace_member(conv.workspace_id)
    )
  );

-- ============================================================
-- BROADCASTS
-- ============================================================
alter table broadcasts enable row level security;

create policy "Users can view broadcasts in their workspaces"
  on broadcasts for select
  using (is_workspace_member(workspace_id));

create policy "Users can manage broadcasts in their workspaces"
  on broadcasts for all
  using (is_workspace_member(workspace_id));

-- ============================================================
-- BROADCAST RECIPIENTS
-- ============================================================
alter table broadcast_recipients enable row level security;

create policy "Users can view broadcast recipients"
  on broadcast_recipients for select
  using (
    exists (
      select 1 from broadcasts b
      where b.id = broadcast_recipients.broadcast_id
        and is_workspace_member(b.workspace_id)
    )
  );

-- ============================================================
-- SCHEDULED JOBS (service role only, no user RLS needed)
-- ============================================================
alter table scheduled_jobs enable row level security;

-- ============================================================
-- ANALYTICS EVENTS
-- ============================================================
alter table analytics_events enable row level security;

create policy "Users can view analytics in their workspaces"
  on analytics_events for select
  using (is_workspace_member(workspace_id));

create policy "Users can insert analytics in their workspaces"
  on analytics_events for insert
  with check (is_workspace_member(workspace_id));

-- ============================================================
-- MIGRATION 3: RPC FUNCTIONS
-- ============================================================
-- ============================================================
-- RPC FUNCTIONS
-- ============================================================

-- Increment unread count and update conversation preview
create or replace function increment_unread(conv_id uuid, preview text)
returns void as $$
begin
  update conversations
  set unread_count = unread_count + 1,
      last_message_at = now(),
      last_message_preview = preview,
      status = 'open'
  where id = conv_id;
end;
$$ language plpgsql security definer;

-- Increment broadcast sent counter
create or replace function increment_broadcast_sent(b_id uuid)
returns void as $$
begin
  update broadcasts
  set sent = sent + 1,
      delivered = delivered + 1
  where id = b_id;
end;
$$ language plpgsql security definer;

-- Increment broadcast failed counter
create or replace function increment_broadcast_failed(b_id uuid)
returns void as $$
begin
  update broadcasts
  set failed = failed + 1
  where id = b_id;
end;
$$ language plpgsql security definer;

-- ============================================================
-- MIGRATION 4: COMMENT AUTOMATION
-- ============================================================
-- ============================================================
-- COMMENT AUTOMATION
-- ============================================================

-- Add comment polling cursor to channels
alter table channels
  add column if not exists last_comment_cursor text,
  add column if not exists comment_rules jsonb default '[]'::jsonb;

-- Comment processing log
create table if not exists comment_logs (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references channels(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  post_id text, -- Late post ID the comment belongs to
  platform_comment_id text not null,
  author_id text,
  author_name text,
  author_username text,
  comment_text text not null,
  matched_trigger_id uuid references triggers(id) on delete set null,
  dm_sent boolean not null default false,
  reply_sent boolean not null default false,
  error text,
  created_at timestamptz not null default now()
);

-- Indexes for efficient lookups
create index if not exists idx_comment_logs_channel_id on comment_logs(channel_id);
create index if not exists idx_comment_logs_workspace_id on comment_logs(workspace_id);
create index if not exists idx_comment_logs_platform_comment_id on comment_logs(platform_comment_id);
create index if not exists idx_comment_logs_created_at on comment_logs(created_at desc);

-- Unique constraint to avoid processing the same comment twice
create unique index if not exists idx_comment_logs_unique_comment
  on comment_logs(channel_id, platform_comment_id);

-- RLS policies for comment_logs
alter table comment_logs enable row level security;

create policy "Users can view comment logs in their workspace"
  on comment_logs for select
  using (
    workspace_id in (
      select workspace_id from workspace_members where user_id = auth.uid()
    )
  );

-- ============================================================
-- MIGRATION 5: SEQUENCES
-- ============================================================
-- Sequences: drip campaigns
CREATE TABLE IF NOT EXISTS sequences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  steps JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE sequences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "sequences_workspace" ON sequences
  FOR ALL USING (
    workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid())
  );

CREATE TABLE IF NOT EXISTS sequence_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sequence_id UUID NOT NULL REFERENCES sequences(id) ON DELETE CASCADE,
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  channel_id UUID NOT NULL REFERENCES channels(id),
  current_step_index INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  enrolled_at TIMESTAMPTZ DEFAULT now(),
  next_step_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  UNIQUE(sequence_id, contact_id)
);

ALTER TABLE sequence_enrollments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "enrollments_via_sequence" ON sequence_enrollments
  FOR ALL USING (
    sequence_id IN (
      SELECT id FROM sequences WHERE workspace_id IN (
        SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()
      )
    )
  );

-- ============================================================
-- MIGRATION 6: WORKSPACE INVITES
-- ============================================================
-- ============================================================
-- WORKSPACE INVITES
-- ============================================================

CREATE TABLE IF NOT EXISTS workspace_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  invited_by UUID NOT NULL REFERENCES auth.users(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked')),
  created_at TIMESTAMPTZ DEFAULT now(),
  expires_at TIMESTAMPTZ DEFAULT now() + interval '7 days'
);

CREATE INDEX IF NOT EXISTS idx_workspace_invites_workspace ON workspace_invites(workspace_id);
CREATE INDEX IF NOT EXISTS idx_workspace_invites_email ON workspace_invites(email);

ALTER TABLE workspace_invites ENABLE ROW LEVEL SECURITY;

-- Members of the workspace can view invites
CREATE POLICY "workspace_invites_select" ON workspace_invites
  FOR SELECT USING (
    workspace_id IN (
      SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()
    )
  );

-- Only workspace owners can create invites
CREATE POLICY "workspace_invites_insert" ON workspace_invites
  FOR INSERT WITH CHECK (
    workspace_id IN (
      SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role = 'owner'
    )
  );

-- Only workspace owners can delete invites
CREATE POLICY "workspace_invites_delete" ON workspace_invites
  FOR DELETE USING (
    workspace_id IN (
      SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role = 'owner'
    )
  );

-- Only workspace owners can update invite status
CREATE POLICY "workspace_invites_update" ON workspace_invites
  FOR UPDATE USING (
    workspace_id IN (
      SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role = 'owner'
    )
    OR
    -- Allow the invited user to accept their own invite
    email = (SELECT email FROM auth.users WHERE id = auth.uid())
  );

-- ============================================================
-- MIGRATION 7: OPENAI API KEY
-- ============================================================
-- Add OpenAI API key column to workspaces
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS openai_api_key TEXT;

-- ============================================================
-- MIGRATION 8: AI PROVIDER
-- ============================================================
-- Rename openai_api_key to ai_api_key and add ai_provider column
ALTER TABLE workspaces RENAME COLUMN openai_api_key TO ai_api_key;
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS ai_provider TEXT NOT NULL DEFAULT 'openai';

-- ============================================================
-- MIGRATION 9: FIX BROADCAST RLS
-- ============================================================
-- Fix broadcast_recipients: add INSERT/UPDATE/DELETE policies
CREATE POLICY "Users can insert broadcast recipients" ON broadcast_recipients
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM broadcasts b
      WHERE b.id = broadcast_recipients.broadcast_id
        AND is_workspace_member(b.workspace_id)
    )
  );

CREATE POLICY "Users can update broadcast recipients" ON broadcast_recipients
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM broadcasts b
      WHERE b.id = broadcast_recipients.broadcast_id
        AND is_workspace_member(b.workspace_id)
    )
  );

-- Fix scheduled_jobs: add full CRUD policies for workspace members
-- Jobs are workspace-agnostic (system-level), so allow authenticated users
CREATE POLICY "Authenticated users can insert jobs" ON scheduled_jobs
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated users can read jobs" ON scheduled_jobs
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated users can update jobs" ON scheduled_jobs
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- ============================================================
-- MIGRATION 10: FLOW VERSIONS
-- ============================================================
-- Flow version history: stores a snapshot of nodes/edges on each publish
create table flow_versions (
  id uuid primary key default uuid_generate_v4(),
  flow_id uuid not null references flows(id) on delete cascade,
  version integer not null,
  nodes jsonb not null,
  edges jsonb not null,
  viewport jsonb,
  name text not null,
  published_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (flow_id, version)
);

create index idx_flow_versions_flow on flow_versions(flow_id, version desc);

-- RLS
alter table flow_versions enable row level security;

create policy "flow_versions_select" on flow_versions for select
  using (exists (
    select 1 from flows f
    join workspace_members wm on wm.workspace_id = f.workspace_id
    where f.id = flow_versions.flow_id
      and wm.user_id = auth.uid()
  ));

create policy "flow_versions_insert" on flow_versions for insert
  with check (exists (
    select 1 from flows f
    join workspace_members wm on wm.workspace_id = f.workspace_id
    where f.id = flow_versions.flow_id
      and wm.user_id = auth.uid()
  ));

-- ============================================================
-- MIGRATION 11: WORKSPACE WEBHOOK SECRET
-- ============================================================
-- Add workspace-level webhook secret for Zernio HMAC signature verification.
-- Zernio exposes a single webhook per profile/API key, so the secret lives at the
-- workspace level (not per-channel). Used by /api/webhooks/late to verify signatures.
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS webhook_secret TEXT;

-- ============================================================
-- MIGRATION 12: WEBHOOK EVENTS
-- ============================================================
-- Idempotency ledger for inbound Zernio webhook deliveries. Zernio retries a
-- delivery with the same event id whenever our 200 doesn't arrive within its 5s
-- timeout; /api/webhooks/late claims the id here before processing so retries
-- and redeliveries never re-run a flow (which was double-sending DMs).
CREATE TABLE IF NOT EXISTS webhook_events (
  event_id TEXT PRIMARY KEY,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Rows are only needed for the retry window (hours); allow cheap pruning.
CREATE INDEX IF NOT EXISTS webhook_events_received_at_idx ON webhook_events (received_at);

ALTER TABLE webhook_events ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- MIGRATION 13: SEQUENCE ENROLLMENTS CHANNEL CASCADE
-- ============================================================
-- sequence_enrollments.channel_id was declared without an ON DELETE action
-- (00005_sequences.sql), so deleting a channel with enrollments failed with a
-- 23503 FK violation. Every other channel FK cascades (or sets null); align
-- this one so channel deletion works.
ALTER TABLE sequence_enrollments
  DROP CONSTRAINT sequence_enrollments_channel_id_fkey,
  ADD CONSTRAINT sequence_enrollments_channel_id_fkey
    FOREIGN KEY (channel_id) REFERENCES channels(id) ON DELETE CASCADE;

-- ============================================================
-- MIGRATION 14: SCHEDULED JOBS CLAIMED AT
-- ============================================================
-- The cron claims a job by flipping status to 'processing'. If that UPDATE
-- commits but the response is lost, the job is stranded: the fetch only read
-- 'pending' rows. claimed_at lets the cron reclaim 'processing' jobs whose
-- claim is older than a few minutes.
ALTER TABLE scheduled_jobs ADD COLUMN claimed_at timestamptz;

CREATE INDEX idx_scheduled_jobs_processing ON scheduled_jobs(claimed_at)
  WHERE status = 'processing';

-- ============================================================
-- MIGRATION 15: BACKFILL CLAIMED AT
-- ============================================================
-- 00014 added claimed_at but did not backfill rows already stuck in
-- 'processing', and old-code invocations claim without stamping it. Stamp
-- existing NULL claims so the cron's staleness clock (claimed_at older than
-- 5 minutes) applies to them; genuinely stranded rows become reclaimable
-- shortly after this runs, while a claim still live at migration time gets
-- the full window to finish before being reclaimed.
UPDATE scheduled_jobs
SET claimed_at = now()
WHERE status = 'processing' AND claimed_at IS NULL;

-- ============================================================
-- MIGRATION 16: WHATSAPP CHANNEL PLATFORM
-- ============================================================
-- WhatsApp was advertised on the site, offered in the channel picker and
-- already handled by the flow engine, but 00001's platform check constraint
-- never listed it, so the channel row could not be stored (issue #16).
ALTER TABLE channels DROP CONSTRAINT IF EXISTS channels_platform_check;

ALTER TABLE channels ADD CONSTRAINT channels_platform_check
  CHECK (platform IN ('facebook', 'instagram', 'twitter', 'telegram', 'bluesky', 'reddit', 'whatsapp'));



-- ActiveCampaign is configured once per workspace instead of being pasted into
-- every HTTP Request node, so the credential lives here and the flow nodes
-- only reference it.
alter table workspaces
  add column if not exists activecampaign_url text,
  add column if not exists activecampaign_api_key_encrypted text;

comment on column workspaces.activecampaign_url is 'ActiveCampaign account base URL, e.g. https://acme.api-us1.com';
comment on column workspaces.activecampaign_api_key_encrypted is 'ActiveCampaign Api-Token; encrypted when ENCRYPTION_KEY is set, plaintext otherwise (see lib/secrets.ts)';


-- A workspace can carry a picture of its own.
--
-- Until now the little image beside the workspace name was generated from the
-- name itself, so every workspace got a robot it never chose. The column holds
-- the public URL of an uploaded file rather than the bytes: images are served
-- straight from storage, and keeping them out of the row means a query for a
-- workspace does not drag an image along with it.
alter table public.workspaces add column if not exists avatar_url text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'workspace-avatars',
  'workspace-avatars',
  true,
  2097152,
  array['image/png','image/jpeg','image/webp','image/gif']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Public read, because the image is rendered by an <img> tag with no session
-- behind it. Writes are restricted to members of the workspace whose id names
-- the folder, so a member of one workspace cannot overwrite another's picture.
create policy "workspace avatars are readable by anyone"
  on storage.objects for select
  using (bucket_id = 'workspace-avatars');

create policy "members upload their workspace avatar"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'workspace-avatars'
    and exists (
      select 1 from public.workspace_members m
      where m.user_id = auth.uid()
        and m.workspace_id::text = (storage.foldername(name))[1]
    )
  );

create policy "members replace their workspace avatar"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'workspace-avatars'
    and exists (
      select 1 from public.workspace_members m
      where m.user_id = auth.uid()
        and m.workspace_id::text = (storage.foldername(name))[1]
    )
  );

create policy "members remove their workspace avatar"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'workspace-avatars'
    and exists (
      select 1 from public.workspace_members m
      where m.user_id = auth.uid()
        and m.workspace_id::text = (storage.foldername(name))[1]
    )
  );


-- Take the SECURITY DEFINER helpers off the public API.
--
-- These run as their owner, so they bypass row level security by design.
-- PostgREST exposes every function in `public` as an RPC endpoint, and the
-- default EXECUTE grant to PUBLIC meant an unauthenticated request could call
-- the mutating ones directly: guess a conversation id and you could write the
-- preview text and bump the unread count on a row RLS would never have let you
-- touch. Only the engine calls these, and it uses the service role.
revoke execute on function public.increment_unread(uuid, text) from public, anon, authenticated;
revoke execute on function public.increment_broadcast_sent(uuid) from public, anon, authenticated;
revoke execute on function public.increment_broadcast_failed(uuid) from public, anon, authenticated;

-- A trigger function has no business being callable over HTTP at all.
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- This one is read-only and is called from inside RLS policies, so the
-- authenticated role must keep it or every policy that uses it stops working
-- (32 of them do). Only the blanket PUBLIC grant goes, which is what let anon
-- reach it.
revoke execute on function public.is_workspace_member(uuid) from public, anon;


-- Somewhere to keep the picture of a lead.
--
-- The platforms hand back a signed CDN link for a profile picture, and Meta
-- documents that theirs expires in a few days. Storing that link in
-- contacts.avatar_url is why the Inbox would show faces this week and broken
-- squares the next, so the bytes are copied here once and the row points at
-- our own copy instead.
--
-- Only the service role writes: the pictures arrive on the webhook and on the
-- channel sync, never from a browser. That is also why there is no insert or
-- update policy below. The service role bypasses RLS, and adding a policy for
-- `authenticated` would hand every signed-in user a way to put files here.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'contact-avatars',
  'contact-avatars',
  true,
  1048576,
  array['image/png','image/jpeg','image/webp','image/gif']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Public read, because an <img> in the Inbox fetches it with no session.
create policy "contact avatars are readable by anyone"
  on storage.objects for select
  using (bucket_id = 'contact-avatars');

-- What a platform told us about the person, beside the picture: follower
-- count, whether they are verified, whether they follow the account. It lives
-- in the existing metadata column rather than new columns because the set
-- differs per platform and is read whole, never filtered on.
comment on column public.contacts.metadata is
  'Platform profile facts, e.g. {"instagram":{"followerCount":120,"isVerified":false,"isFollower":true,"fetchedAt":"..."}}. Written by the webhook and the channel sync.';


-- Which comment started this run.
--
-- The question worth answering about a post is not how many people liked it,
-- it is how many people it put into a flow. That join exists today only
-- through the commenter's platform id, matched back to a contact: it works
-- until someone comments from one account and messages from another, or
-- comments twice under two posts, and then a post gets credit for a lead it
-- did not bring. A number that is right most of the time is worse than no
-- number, because nobody knows which times.
--
-- comment_logs already records the post, so pointing a session at the comment
-- row makes post to lead one join with no guessing in it.
alter table public.flow_sessions
  add column if not exists source_comment_log_id uuid
    references public.comment_logs(id) on delete set null;

-- The reporting query goes the other way: given a post's comments, which runs
-- did they start.
create index if not exists flow_sessions_source_comment_log_id_idx
  on public.flow_sessions (source_comment_log_id)
  where source_comment_log_id is not null;


-- Leads from the link-in-bio quiz at thiagoborrelli.com/links-bio/.
--
-- That page is a separate, static site: it is not part of BorrelliChat and
-- nothing in this app reads or writes this table. It lives in this project
-- only so the link in bio no longer needs a Supabase project of its own. The
-- columns, types and order are copied from the table it used before
-- (leads_quiz in the "Link na bio [TB]" project), so the page keeps sending
-- the same 22 fields and the rows copied across keep their ids and dates.
--
-- Who can do what:
--   - A visitor (anon) can add a lead and nothing else: no reading, no
--     changing, no deleting, and only the 22 fields the form sends. id and
--     created_at are set by the database, so a visitor cannot pick an id or
--     backdate a lead.
--   - A signed-in BorrelliChat user (authenticated) gets nothing. Being able
--     to log in to the bot is not a reason to see these people's answers.
--   - The service role keeps the project default, which is how the rows are
--     copied in and how they are read from the dashboard.
--
-- New tables in `public` are granted everything for anon and authenticated by
-- the project's default privileges, so those grants are taken back explicitly
-- below rather than trusted to RLS alone. RLS is still on, as the second lock.
--
-- New ids start at 1,000,000. Leads keep arriving at the old project while
-- browsers still hold the old page (it is cached for up to 62 days), and they
-- are copied across later with their own small ids. Starting high means a lead
-- written here can never take an id an old one still needs.
create table public.link_bio_leads (
  id                    bigint generated by default as identity (start with 1000000) primary key,
  created_at            timestamptz default now(),
  nome                  text,
  email                 text,
  whatsapp              text,
  p1                    text,
  p2                    text,
  p3                    text,
  p4                    text,
  p5                    text,
  servico_recomendado   text,
  servicos_alternativos jsonb,
  scores                jsonb,
  user_agent            text,
  aceita_contato        boolean,
  consentimento_em      timestamptz,
  consentimento_texto   text,
  utm_source            text,
  utm_medium            text,
  utm_campaign          text,
  utm_content           text,
  utm_term              text,
  referrer              text,
  landing_url           text
);

comment on table public.link_bio_leads is
  'Leads from the link-in-bio quiz (thiagoborrelli.com/links-bio/). Not used by BorrelliChat. Visitors may insert only; read with the service role.';

alter table public.link_bio_leads enable row level security;

-- Take back what the default privileges handed out.
revoke all on table public.link_bio_leads from public, anon, authenticated;
revoke all on sequence public.link_bio_leads_id_seq from public, anon, authenticated;

-- The only thing a visitor may do: insert these 22 columns. An identity
-- column needs no grant on its sequence for the default to fire.
grant insert (
  nome, email, whatsapp,
  p1, p2, p3, p4, p5,
  servico_recomendado, servicos_alternativos, scores, user_agent,
  aceita_contato, consentimento_em, consentimento_texto,
  utm_source, utm_medium, utm_campaign, utm_content, utm_term,
  referrer, landing_url
) on table public.link_bio_leads to anon;

drop policy if exists "Link bio visitors can submit a lead" on public.link_bio_leads;
create policy "Link bio visitors can submit a lead"
  on public.link_bio_leads for insert
  to anon
  with check (true);


-- Make the link-in-bio insert policy check the shape of a lead.
--
-- 00022 let a visitor insert any row (with check (true)), which the Security
-- Advisor flags as an unrestricted policy. The rule stays the same, insert
-- only and anon only, but a row must now look like what the quiz page at
-- thiagoborrelli.com/links-bio/ actually sends: contact details present and
-- plausible, every answer filled in, the recommendation in the shape the page
-- builds, and nothing longer than the page itself would ever send.
--
-- Every limit here is equal to or looser than the page's own validation, on
-- purpose. The page only logs a failed insert to the browser console, so a
-- rule stricter than the form would lose real leads without anyone noticing.
-- That is why the name allows one character where the page asks for two (the
-- page counts an emoji as two, Postgres as one), the email pattern only asks
-- for something@something.something, and the free-text fields the page does
-- not limit (nome, email, whatsapp, user_agent) have no upper bound here.
-- Checked before this was written: 20,000 submissions built by the page's own
-- code, none turned away.
--
-- What this is not: spam protection. The page's code and its publishable key
-- are public, so anyone can send rows that pass. It keeps malformed and
-- oversized rows out; stopping automated submissions would need a server-side
-- step (a CAPTCHA and rate limiting) in front of the table.
--
-- The array check is a CASE because Postgres does not promise to evaluate the
-- parts of an AND in order, and jsonb_array_length raises an error on anything
-- that is not an array. Grants, the table and every other policy are unchanged.
alter policy "Link bio visitors can submit a lead"
  on public.link_bio_leads
  with check (
    -- Fields the form always sends filled in
    num_nulls(nome, email, whatsapp, p1, p2, p3, p4, p5, servico_recomendado,
              servicos_alternativos, scores, aceita_contato, consentimento_em,
              consentimento_texto, landing_url) = 0
    -- Contact: the page's own rules, or looser
    and char_length(nome) >= 1
    and email ~ '^[^@]+@[^@]+\.[^@]+$'
    and char_length(regexp_replace(whatsapp, '[^0123456789]', '', 'g')) between 8 and 15
    -- Answers and result: short, fixed values
    and char_length(p1) <= 64 and char_length(p2) <= 64 and char_length(p3) <= 64
    and char_length(p4) <= 64 and char_length(p5) <= 64
    and char_length(servico_recomendado) <= 64
    and case when jsonb_typeof(servicos_alternativos) = 'array'
             then jsonb_array_length(servicos_alternativos) <= 5
             else false end
    and jsonb_typeof(scores) = 'object'
    and octet_length(scores::text) <= 2000
    -- Consent (the page's fixed wording)
    and char_length(consentimento_texto) <= 1000
    -- Tracking: the page already cuts these to these lengths
    and coalesce(char_length(utm_source), 0)   <= 200
    and coalesce(char_length(utm_medium), 0)   <= 200
    and coalesce(char_length(utm_campaign), 0) <= 200
    and coalesce(char_length(utm_content), 0)  <= 200
    and coalesce(char_length(utm_term), 0)     <= 200
    and coalesce(char_length(referrer), 0)     <= 500
    and char_length(landing_url) <= 500
  );


-- Inbound messages are stored from the webhook, which Zernio can redeliver
-- (on a timeout, or a non-2xx from us). Without a key to collide on, a
-- redelivery would file the same message twice and every count drawn from
-- this table would drift.
--
-- Partial, because only inbound rows carry a platform id today: the flow
-- engine's own sends leave it null, and a plain unique index would let only
-- one of those exist.

create unique index if not exists idx_messages_platform_message_id
  on messages (platform_message_id)
  where platform_message_id is not null;

-- The inbox lists a thread oldest-first; inbound rows make that list bigger.
create index if not exists idx_messages_conversation_direction
  on messages (conversation_id, direction, created_at);


-- The index added in 00024 was partial (`where platform_message_id is not
-- null`), which Postgres will not accept as an `on conflict
-- (platform_message_id)` target: inferring a partial index requires the
-- statement to repeat the predicate, and PostgREST has no way to send one.
-- Every upsert failed with "there is no unique or exclusion constraint
-- matching the ON CONFLICT specification" — in the backfill loudly, and in
-- the webhook quietly, into a log nobody reads.
--
-- The partial clause was guarding against nothing. A plain unique index
-- treats nulls as distinct, so the flow engine's own sends, which never set
-- a platform id, can all sit there as null without colliding.

drop index if exists idx_messages_platform_message_id;

create unique index if not exists idx_messages_platform_message_id
  on messages (platform_message_id);

-- The Central TB's cloud routines prepare comment-to-DM flows for Rafa to
-- review and switch on. They reach us through their own key (see
-- app/api/v1/central), never through a person's session.
--
-- `created_via` says where a flow came from, so the routines can ask about
-- the flows they made and nothing else, and so the builder can show Rafa
-- which drafts are waiting for her. It is set once at insert and nothing
-- reads it to decide behaviour: a flow made here runs exactly like one she
-- drew herself, once she publishes it.
alter table public.flows add column if not exists created_via text;

create index if not exists idx_flows_created_via
  on public.flows (workspace_id, created_via)
  where created_via is not null;

-- Lead magnets (PDF) the routines upload, linked from the DM. Public read,
-- because the link is opened by whoever got the message, with no session
-- behind it. There are no write policies on purpose: the only writer is the
-- server with the service key, after it has checked the routine's key.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'iscas',
  'iscas',
  true,
  52428800,
  array['application/pdf']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Direct-message replies the Central TB sends (Marina drafts them in
-- Thiago's voice, Rafa or Thiago approve them in the Central, and the
-- routine sends the approved text through app/api/v1/central/responder).
--
-- One row per send, written before the message goes out. It is three things
-- at once:
--  - the mark that a message in a thread came from the Central and not from
--    someone typing in the inbox or the Instagram app, because the inbox
--    keeps no local copy of what it sends and Zernio has no field for it;
--  - the idempotency record: a second send with the same `chave` inside 24
--    hours is refused, so a routine that retries after a timeout does not
--    answer the same person twice;
--  - the audit trail of what the Central said to whom, and when.
--
-- Nothing else reads it to decide behaviour, and nothing about the contact
-- is copied here: the conversation id is the only link.
create table if not exists public.central_dm_sends (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  chave text,
  texto text not null,
  status text not null default 'enviando'
    check (status in ('enviando', 'enviado', 'falhou')),
  platform_message_id text,
  erro text,
  created_at timestamptz not null default now(),
  enviado_em timestamptz
);

-- Null keys never collide (a send without `chave` is never deduplicated).
create unique index if not exists idx_central_dm_sends_chave
  on public.central_dm_sends (workspace_id, chave);

create index if not exists idx_central_dm_sends_conversation
  on public.central_dm_sends (conversation_id, created_at desc);

-- Only the server writes or reads this, with the service key, after it has
-- checked the routine's key. RLS on with no policies keeps every session out.
alter table public.central_dm_sends enable row level security;

-- ============================================================
-- MIGRATION 28: REELS BUCKET (CENTRAL)
-- ============================================================
-- Finished Reels the Central routine renders. Metricool only schedules an
-- Instagram Reel from a public video link, so the routine puts the approved
-- MP4 here and hands Metricool the public URL; once the Reel is out, the
-- routine deletes it. Public read for that reason. No write policies on
-- purpose: the only writer is the server with the service key, after it has
-- checked the routine's key (same as the `iscas` bucket in 00026).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'reels',
  'reels',
  true,
  52428800,
  array['video/mp4']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;


-- scheduled_jobs is written and read only by the server (service role):
-- the cron runs the jobs, the flow engine schedules waits and rescues, and
-- the broadcast send route schedules deliveries with the service client after
-- checking the caller's workspace membership.
--
-- 00009 let ANY signed-in user read, create and change every job of every
-- workspace (auth.uid() IS NOT NULL). A forged resume_flow or send_broadcast
-- job would then run with full rights. RLS stays on, with no policy for
-- signed-in users, so only the service role (which bypasses RLS) reaches it.
--
-- Run this AFTER the code that schedules broadcasts with the service client is
-- deployed; before it, sending a broadcast from the dashboard would fail.

DROP POLICY IF EXISTS "Authenticated users can insert jobs" ON scheduled_jobs;
DROP POLICY IF EXISTS "Authenticated users can read jobs" ON scheduled_jobs;
DROP POLICY IF EXISTS "Authenticated users can update jobs" ON scheduled_jobs;

ALTER TABLE scheduled_jobs ENABLE ROW LEVEL SECURITY;


-- Two-step login enforced by the database itself (Rafa, 08/11/2026).
--
-- The app sends a person who enrolled an authenticator to the code step
-- (middleware + lib/auth-policy.ts). But the browser holds the public anon key,
-- so a session that only proved the password (aal1) could still query
-- PostgREST directly. This makes every table refuse such a session.
--
-- A RESTRICTIVE policy is ANDed with the existing ones: it never grants
-- anything, it only adds the condition. People with no verified factor are
-- unaffected (aal1 or aal2 both pass), so turning this on locks nobody out.
-- The service role bypasses RLS, so webhooks, cron and the Central door are
-- untouched. Tables created later need the same policy (see CLAUDE.md).

create or replace function public.session_meets_mfa()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = auth.uid() and f.status = 'verified'
      );
$$;

revoke all on function public.session_meets_mfa() from public;
grant execute on function public.session_meets_mfa() to authenticated;

do $$
declare
  t record;
begin
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
  loop
    execute format('drop policy if exists "Require authenticator code when enrolled" on public.%I', t.relname);
    execute format(
      'create policy "Require authenticator code when enrolled" on public.%I as restrictive for all to authenticated using (public.session_meets_mfa()) with check (public.session_meets_mfa())',
      t.relname
    );
  end loop;
end $$;

-- ============================================================
-- MIGRATION 31: REELS BUCKET ALSO TAKES THE COVER (JPEG)
-- ============================================================
-- The Reel's cover. Instagram takes a custom cover only from a public image
-- link (`cover_url`), so the Central puts the cover JPEG in the same public
-- `reels` bucket as the MP4, through the same one-time upload URL, and deletes
-- it with the video once the Reel is out. Only adds image/jpeg to what the
-- bucket accepts; nothing else changes.
update storage.buckets
set allowed_mime_types = array['video/mp4', 'image/jpeg']
where id = 'reels';

-- ============================================================
-- MIGRATION 32: AVATAR BUCKETS CAN NO LONGER BE LISTED BY ANYONE
-- ============================================================
-- Nobody outside can list the avatar buckets any more.
--
-- Both buckets are public, so an <img> fetches a picture by its URL without
-- any policy: public objects are served past RLS. The "readable by anyone"
-- select policies added nothing to that and did one harmful thing: they let
-- anyone, signed in or not, ask storage for the full list of files, which for
-- contact-avatars is one folder per lead (Supabase Security Advisor, "Public
-- Bucket Allows Listing", 04/12/2026).
--
-- contact-avatars is written only by the service role, which bypasses RLS, so
-- it needs no select policy at all. workspace-avatars is different: the avatar
-- route removes the previous picture with the member's own session, and a
-- storage remove needs select on the object as well as delete. Members keep
-- read access to their own workspace's folder and nothing else.
drop policy if exists "contact avatars are readable by anyone" on storage.objects;
drop policy if exists "workspace avatars are readable by anyone" on storage.objects;

create policy "members read their workspace avatar"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'workspace-avatars'
    and exists (
      select 1 from public.workspace_members m
      where m.user_id = auth.uid()
        and m.workspace_id::text = (storage.foldername(name))[1]
    )
  );

-- ============================================================
-- MIGRATION 33: ONLY WORKSPACE OWNERS CAN CHANGE AN INVITE
-- ============================================================
-- Only an owner of the workspace can change an invite.
--
-- 00006 also let the invited person update their own invite, so that they
-- could accept it. The update policy had no WITH CHECK, which means the new
-- row only had to pass the same USING test: an invite still addressed to
-- their e-mail passed it whatever else they changed. An invitee could turn
-- their role into 'owner' or point the invite at another workspace, and
-- acceptInvite, which reads the row with the service role, would make them
-- exactly that (found by the checklist-seguranca-app test, 04/12/2026).
--
-- Accepting never needed that permission: acceptInvite checks the e-mail
-- itself and writes both the membership and the 'accepted' status with the
-- service role, which bypasses RLS. So the invitee branch goes, and the
-- check now also covers the row as it is after the change.
drop policy if exists "workspace_invites_update" on public.workspace_invites;

create policy "workspace_invites_update" on public.workspace_invites
  for update
  using (
    workspace_id in (
      select workspace_id from public.workspace_members
      where user_id = auth.uid() and role = 'owner'
    )
  )
  with check (
    workspace_id in (
      select workspace_id from public.workspace_members
      where user_id = auth.uid() and role = 'owner'
    )
  );

-- ============================================================
-- MIGRATION 34: RECORD DASHBOARD-ONLY CHANGES
-- ============================================================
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

-- ============================================================
-- MIGRATION 35: SALES ACCESS
-- ============================================================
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

-- ============================================================
-- MIGRATION 36: SALES CAPTACAO
-- ============================================================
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

-- ============================================================
-- MIGRATION 37: SALES SHORT LINKS
-- ============================================================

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
