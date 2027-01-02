-- the_library's scope (all / mine / shared) and its count, synced with the researchers tab.
-- library_entries() marks each entry is_mine: the caller's own library paper, or a vault-only copy
-- in a vault they own (what get_researcher_stats counts as their papers). paper_filter_matches()
-- takes a rule { field: 'owner', value: 'mine' | 'shared' } that reads the mark, so every library
-- function (list_library_papers, library_paper_ids, library_tag_counts, library_filter_counts)
-- follows the scope without a new parameter. Signatures are unchanged; otherwise as in
-- 20270104000000_library_vault_scope.sql and 20261210000000_vault_paging.sql.

CREATE OR REPLACE FUNCTION public.library_entries(p_with_paper boolean DEFAULT true, p_vault_ids uuid[] DEFAULT NULL)
 RETURNS TABLE(entry_id uuid, paper jsonb, is_library_record boolean, copy_ids uuid[], vault_ids uuid[], tag_ids uuid[])
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
 SET enable_nestloop TO 'off'
AS $function$
DECLARE
  me uuid := auth.uid();
  my_email text := auth.email();
  vault_list uuid[];
  copy_list uuid[];
  original_list uuid[];
  library_list uuid[];
  owned_list uuid[];
BEGIN
  SELECT COALESCE(array_agg(mine.id), '{}') INTO vault_list FROM (
    SELECT v.id FROM public.vaults AS v WHERE v.user_id = me
    UNION SELECT s.vault_id FROM public.vault_shares AS s WHERE s.shared_with_user_id = me
    UNION SELECT s.vault_id FROM public.vault_shares AS s WHERE s.shared_with_email = my_email
  ) AS mine;
  -- The caller's own vaults: a vault-only copy in one is theirs (is_mine), as the researchers tab counts.
  SELECT COALESCE(array_agg(v.id), '{}') INTO owned_list FROM public.vaults AS v WHERE v.user_id = me;
  -- A scope keeps only its vaults among those (it never adds one the caller can't read).
  IF p_vault_ids IS NOT NULL THEN
    vault_list := ARRAY(SELECT x FROM unnest(vault_list) AS x WHERE x = ANY (p_vault_ids));
  END IF;
  -- The copies, and the library papers they copy, in one pass: every read of vault_publications
  -- pays for its row-level security.
  SELECT COALESCE(array_agg(vp.id), '{}'),
         COALESCE(array_agg(DISTINCT vp.original_publication_id) FILTER (WHERE vp.original_publication_id IS NOT NULL), '{}')
    INTO copy_list, original_list
  FROM public.vault_publications AS vp WHERE vp.vault_id = ANY (vault_list);
  -- = ANY (array), not IN (subquery): the subquery made a nested loop over papers x copies.
  -- In a scope, no library records: each paper is its copies in the scope's vaults.
  IF p_vault_ids IS NULL THEN
    SELECT COALESCE(array_agg(readable.id), '{}') INTO library_list FROM (
      SELECT p.id FROM public.publications AS p WHERE p.user_id = me
      UNION
      SELECT p.id FROM public.publications AS p WHERE p.id = ANY (original_list)
    ) AS readable;
  ELSE
    library_list := '{}';
  END IF;

  RETURN QUERY
  WITH copies AS MATERIALIZED (
    -- Keyed by the library paper they copy, or by themselves when they copy none.
    SELECT vp.id, vp.vault_id, vp.original_publication_id, COALESCE(vp.original_publication_id, vp.id) AS key,
           CASE WHEN p_with_paper THEN to_jsonb(vp) END AS row, vp.created_at
    FROM public.vault_publications AS vp
    WHERE vp.id = ANY (copy_list)
  ),
  groups AS MATERIALIZED (
    -- Newest first, then id. The first copy stands in and fills first.
    SELECT c.key,
           array_agg(c.row ORDER BY c.created_at DESC, c.id) AS rows,
           array_agg(c.id ORDER BY c.created_at DESC, c.id) AS ids,
           array_agg(DISTINCT c.vault_id) AS vaults
    FROM copies AS c GROUP BY c.key
  ),
  tag_keys AS MATERIALIZED (
    -- Each tag link, under the key of the entry it belongs to.
    SELECT DISTINCT COALESCE(c.key, pt.publication_id) AS key, pt.tag_id
    FROM public.tag_links_for_papers(copy_list, library_list) AS pt
    LEFT JOIN copies AS c ON c.id = pt.vault_publication_id
  ),
  tags_by_key AS (
    SELECT t.key, array_agg(t.tag_id) AS tag_ids FROM tag_keys AS t GROUP BY t.key
  ),
  entries AS (
    SELECT p.id AS entry_id,
           -- is_mine: the caller's own library paper (the_library's "mine"), not one copied into a shared vault
           CASE WHEN p_with_paper THEN public.fill_display_fields(to_jsonb(p), g.rows) || jsonb_build_object('is_mine', p.user_id = me) END AS paper,
           true AS is_library_record, p.id AS key
    FROM public.publications AS p LEFT JOIN groups AS g ON g.key = p.id
    WHERE p.id = ANY (library_list)
    UNION ALL
    -- A library paper the caller can't read: its newest copy stands in, filled from the others.
    -- A vault-only copy: itself.
    -- is_mine: a vault-only copy (it copies no paper) in a vault the caller owns.
    SELECT g.ids[1],
           CASE WHEN p_with_paper THEN public.fill_display_fields(g.rows[1], g.rows[2:])
             || jsonb_build_object('is_mine', NOT (g.key = ANY (original_list)) AND g.vaults && owned_list) END,
           false, g.key
    FROM groups AS g
    WHERE NOT (g.key = ANY (library_list))
  )
  SELECT e.entry_id, e.paper, e.is_library_record,
         COALESCE(g.ids, '{}'), COALESCE(g.vaults, '{}'), COALESCE(t.tag_ids, '{}')
  FROM entries AS e
  LEFT JOIN groups AS g ON g.key = e.key
  LEFT JOIN tags_by_key AS t ON t.key = e.key;
END;
$function$;
REVOKE ALL ON FUNCTION public.library_entries(boolean, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.library_entries(boolean, uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.paper_filter_matches(paper jsonb, tag_ids uuid[], vault_ids uuid[], rule jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  field text := rule->>'field';
  op text := rule->>'operator';
  val text := COALESCE(rule->>'value', '');
  list uuid[];
  txt text;
  yr integer;
  num integer := NULLIF(substring(val FROM '^\s*(-?\d+)'), '')::integer; -- parseInt
BEGIN
  -- the_library's scope: an entry library_entries() marked as the caller's own (is_mine), or not.
  -- Anything without the mark (a vault's papers) fails it.
  IF field = 'owner' THEN
    RETURN COALESCE(CASE val
      WHEN 'mine' THEN (paper->>'is_mine')::boolean
      WHEN 'shared' THEN NOT (paper->>'is_mine')::boolean
      ELSE false
    END, false);
  END IF;

  IF field IN ('tags', 'vault') THEN
    list := CASE WHEN field = 'tags' THEN COALESCE(tag_ids, '{}') ELSE COALESCE(vault_ids, '{}') END;
    RETURN COALESCE(CASE op
      WHEN 'contains' THEN val = ANY (list::text[])
      WHEN 'equals' THEN val = ANY (list::text[])
      WHEN 'not_contains' THEN NOT (val = ANY (list::text[]))
      WHEN 'not_equals' THEN NOT (val = ANY (list::text[]))
      WHEN 'is_empty' THEN cardinality(list) = 0
      WHEN 'is_not_empty' THEN cardinality(list) > 0
      ELSE false
    END, false); -- never NULL: a missing value fails the rule
  END IF;

  IF field = 'year' THEN
    yr := (paper->>'year')::integer;
    RETURN COALESCE(CASE op
      WHEN 'equals' THEN num IS NOT NULL AND yr = num
      WHEN 'not_equals' THEN num IS NULL OR yr IS DISTINCT FROM num
      WHEN 'greater_than' THEN num IS NOT NULL AND COALESCE(yr, 0) > num
      WHEN 'less_than' THEN num IS NOT NULL AND COALESCE(yr, 0) < num
      WHEN 'is_empty' THEN yr IS NULL OR yr = 0
      WHEN 'is_not_empty' THEN yr IS NOT NULL AND yr <> 0
      WHEN 'contains' THEN strpos(COALESCE(yr::text, ''), val) > 0
      WHEN 'not_contains' THEN strpos(COALESCE(yr::text, ''), val) = 0
      ELSE false
    END, false); -- never NULL: a missing value fails the rule
  END IF;

  txt := CASE field
    WHEN 'title' THEN COALESCE(paper->>'title', '')
    WHEN 'authors' THEN COALESCE((SELECT string_agg(a, ' ') FROM jsonb_array_elements_text(COALESCE(paper->'authors', '[]'::jsonb)) AS a), '')
    WHEN 'journal' THEN COALESCE(paper->>'journal', '')
    WHEN 'doi' THEN COALESCE(paper->>'doi', '')
    WHEN 'notes' THEN COALESCE(paper->>'notes', '')
    WHEN 'publication_type' THEN COALESCE(paper->>'publication_type', '')
    WHEN 'reading_state' THEN COALESCE(paper->>'reading_state', '')
    WHEN 'important' THEN CASE WHEN COALESCE((paper->>'important')::boolean, false) THEN 'true' ELSE 'false' END
    ELSE ''
  END;
  RETURN COALESCE(CASE op
    WHEN 'contains' THEN strpos(lower(txt), lower(val)) > 0
    WHEN 'not_contains' THEN strpos(lower(txt), lower(val)) = 0
    WHEN 'equals' THEN lower(txt) = lower(val)
    WHEN 'not_equals' THEN lower(txt) <> lower(val)
    WHEN 'is_empty' THEN btrim(txt) = ''
    WHEN 'is_not_empty' THEN btrim(txt) <> ''
    ELSE false -- greater/less than: only for year
  END, false); -- never NULL: a missing value fails the rule
END;
$$;
