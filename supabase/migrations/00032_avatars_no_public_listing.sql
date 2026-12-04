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
