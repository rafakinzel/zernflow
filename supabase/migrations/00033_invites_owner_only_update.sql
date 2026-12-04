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
