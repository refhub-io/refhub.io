-- Removing someone's access to a vault clears their approved access request.
--
-- Approving a request adds a share and marks the request approved (VaultDialog). Removing the
-- share later left the request approved, and a user has one request per vault
-- (unique_vault_requester_id), which only the owner can change. So the person could never ask
-- again: the vault page treated the approved request as access, showed the vault without its
-- papers (row-level security grants reads through shares, not requests), and its request button
-- only said "access approved".
--
-- From now on, deleting a share (from the app, the API or the CLI) deletes that person's approved
-- request for the vault, and they can ask again. Requests approved before this, whose share is
-- already gone, are cleared below.

CREATE OR REPLACE FUNCTION public.clear_approved_request_for_removed_share()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.vault_access_requests AS r
  WHERE r.vault_id = OLD.vault_id
    AND r.status = 'approved'
    AND (r.requester_id = OLD.shared_with_user_id
         OR (OLD.shared_with_user_id IS NULL AND r.requester_email IS NOT NULL
             AND lower(r.requester_email) = lower(OLD.shared_with_email)));
  RETURN OLD;
END
$$;

REVOKE ALL ON FUNCTION public.clear_approved_request_for_removed_share() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS clear_approved_request_for_removed_share ON public.vault_shares;
CREATE TRIGGER clear_approved_request_for_removed_share
  AFTER DELETE ON public.vault_shares
  FOR EACH ROW EXECUTE FUNCTION public.clear_approved_request_for_removed_share();

-- Approved requests whose share is already gone.
DELETE FROM public.vault_access_requests AS r
WHERE r.status = 'approved'
  AND NOT EXISTS (
    SELECT 1 FROM public.vault_shares AS s
    WHERE s.vault_id = r.vault_id
      AND (s.shared_with_user_id = r.requester_id
           OR (s.shared_with_user_id IS NULL AND r.requester_email IS NOT NULL
               AND lower(s.shared_with_email) = lower(r.requester_email))));
