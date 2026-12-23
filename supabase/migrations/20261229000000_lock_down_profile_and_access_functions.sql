-- Two SECURITY DEFINER functions could be called by anyone with the public key.
--
-- create_user_profile() returns the whole profile row, email included. Its guard stops a
-- signed-in user naming someone else, but a signed-out caller has no auth.uid() and went
-- straight through, so any user id gave back that person's email. Only signed-in users may call
-- it now: they always have an auth.uid(), so the guard holds them to their own profile. The
-- sign-up trigger, handle_new_user(), runs as its owner and keeps working.
--
-- has_vault_access() answers "can this user open this vault?" for any user id, which hints at
-- who a vault is shared with. Nothing in the app, the API or the policies calls it, so only the
-- server keeps it.

REVOKE ALL ON FUNCTION public.create_user_profile(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_user_profile(uuid, text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.has_vault_access(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_vault_access(uuid, uuid, text) TO service_role;
