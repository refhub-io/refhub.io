-- Drop the functions that loaded a whole library, vault or Codex topic in one call (#295).
--
-- Every list pages from the server now: list_library_papers, list_vault_papers and
-- list_codex_topic_papers, with their counts and candidate lookups. Nothing in the app calls these
-- since 2.15.1 (get_library, get_vault_content) and 2.16.0 (get_codex_topic).
--
-- The helpers they shared (tag_links_for_papers, relations_for_papers,
-- codex_public_papers_mentioning) stay: the paging functions use them.
--
-- Apply after the frontend that stopped calling them has been live a while: a tab still open on an
-- older build would get an error when it reloads its data.

DROP FUNCTION IF EXISTS public.get_library();
DROP FUNCTION IF EXISTS public.get_vault_content(uuid);
DROP FUNCTION IF EXISTS public.get_codex_topic(text);
