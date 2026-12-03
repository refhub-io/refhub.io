-- Every API key includes vaults:read. The web app's key form keeps it ticked, and the API refuses
-- to create a key without it (refhub-io/.netlify 2.9.6). Keys made before that get it now, and the
-- database requires it from here on, so no other path can make one.
--
-- Re-running is safe: the update finds nothing to change, and the constraint is replaced.

UPDATE public.api_keys
SET scopes = array_append(scopes, 'vaults:read')
WHERE ('vaults:read' = ANY (scopes)) IS NOT TRUE;

ALTER TABLE public.api_keys DROP CONSTRAINT IF EXISTS api_keys_scopes_include_read;
ALTER TABLE public.api_keys ADD CONSTRAINT api_keys_scopes_include_read CHECK (('vaults:read' = ANY (scopes)) IS TRUE);
