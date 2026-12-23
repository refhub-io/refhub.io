-- A paper's notes, reading state and star are for its vault's members only (#463, part 2 of 2).
--
-- Part 1 (20261229100000_readable_vault_publications.sql) added readable_vault_publications, the
-- papers anyone may read with those fields blanked outside the vault, and pointed the functions
-- and policies that serve public vaults at it. The web app (3.10.3) and the API (3.6.1) read
-- public vaults through it too. What's left is the table itself: anyone could still read a public
-- vault's rows there, whole. From here vault_publications is readable by the vault's members only
-- (its owner and anyone it's shared with), which also closes its realtime feed to everyone else.
--
-- Apply only once the web app and the API that read through the view are live: older ones read
-- public vaults from the table and would find them empty.

DROP POLICY "Public vault publications are viewable by everyone" ON public.vault_publications;

ALTER POLICY "Users can view vault publications in accessible vaults" ON public.vault_publications
USING (vault_id = ANY ((SELECT public.member_vault_ids())::uuid[]));
