-- Sync a fork from its original (#297).
--
-- A fork copies a public vault's papers once (forkVault, src/lib/vaultFork.ts) and nothing flows
-- between them since #260. This lets a fork's editor review what the original changed since a
-- baseline (fields, tags, new and removed papers, relationships) and apply their decisions to the
-- fork only. Design: docs/superpowers/specs/2026-12-24-fork-sync-design.md (local).
--
-- - fork_paper_baselines: per fork paper, the original's state it was last synced to (its
--   bibliographic fields and tag paths). A fork paper without one is the fork's own.
-- - fork_sync_state: per fork, { synced_at, known_papers, relations, declined_papers }, keyed by
--   canonical publication ids (vault_publications.original_publication_id), which match a fork
--   paper to the original's. Its own table, readable by the fork's editors only (vault_forks is
--   public, and a fork's sync decisions are its editors' business).
-- - init_fork_baselines(fork): sets those up (a new fork, and the backfill below).
-- - apply_fork_sync(fork, decisions, final): applies accept/reject decisions. It re-reads the
--   original itself and never writes a value the client sent; a field whose value changed since
--   the review (its md5 `seen` token no longer matches) is skipped as stale.

-- The bibliographic fields a sync compares: src/lib/publicationSync.ts BIBLIOGRAPHIC_FIELDS.
CREATE OR REPLACE FUNCTION public._fork_sync_fields()
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT ARRAY['title', 'authors', 'year', 'journal', 'volume', 'issue', 'pages', 'doi', 'url',
    'abstract', 'pdf_url', 'bibtex_key', 'publication_type', 'booktitle', 'chapter',
    'edition', 'editor', 'howpublished', 'institution', 'number', 'organization',
    'publisher', 'school', 'series', 'type', 'eid', 'isbn', 'issn', 'keywords']
$$;

CREATE TABLE IF NOT EXISTS public.fork_paper_baselines (
  vault_publication_id uuid PRIMARY KEY REFERENCES public.vault_publications (id) ON DELETE CASCADE,
  fields jsonb NOT NULL,
  tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.fork_paper_baselines IS
  'Per fork paper: the original''s fields and tag paths it was last synced to (#297). Written only by init_fork_baselines() and apply_fork_sync().';

ALTER TABLE public.fork_paper_baselines ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fork_paper_baselines FROM anon, authenticated;
GRANT SELECT ON public.fork_paper_baselines TO authenticated;
DROP POLICY IF EXISTS fork_paper_baselines_editors_read ON public.fork_paper_baselines;
-- Readable by whoever can edit the fork: its owner and its editors.
CREATE POLICY fork_paper_baselines_editors_read ON public.fork_paper_baselines
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.vault_publications AS vp
    JOIN public.vaults AS v ON v.id = vp.vault_id
    WHERE vp.id = fork_paper_baselines.vault_publication_id
      AND v.archived_at IS NULL
      AND (v.user_id = (SELECT auth.uid())
           OR EXISTS (SELECT 1 FROM public.vault_shares AS s
                      WHERE s.vault_id = v.id AND s.shared_with_user_id = (SELECT auth.uid()) AND s.role IN ('editor', 'owner')))));

CREATE TABLE IF NOT EXISTS public.fork_sync_state (
  forked_vault_id uuid PRIMARY KEY REFERENCES public.vaults (id) ON DELETE CASCADE,
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.fork_sync_state IS
  'Per fork: { synced_at, known_papers: [canon], relations: [[from_canon, type, to_canon]], declined_papers: [canon] } (#297). Written only by init_fork_baselines() and apply_fork_sync().';
ALTER TABLE public.fork_sync_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fork_sync_state FROM anon, authenticated;
GRANT SELECT ON public.fork_sync_state TO authenticated;
DROP POLICY IF EXISTS fork_sync_state_editors_read ON public.fork_sync_state;
CREATE POLICY fork_sync_state_editors_read ON public.fork_sync_state
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.vaults AS v
    WHERE v.id = fork_sync_state.forked_vault_id
      AND v.archived_at IS NULL
      AND (v.user_id = (SELECT auth.uid())
           OR EXISTS (SELECT 1 FROM public.vault_shares AS s
                      WHERE s.vault_id = v.id AND s.shared_with_user_id = (SELECT auth.uid()) AND s.role IN ('editor', 'owner')))));

-- A paper's bibliographic fields as jsonb.
CREATE OR REPLACE FUNCTION public._fork_paper_fields(p_vault_publication_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT jsonb_object_agg(k, j.row -> k)
  FROM (SELECT to_jsonb(vp) AS row FROM public.vault_publications AS vp WHERE vp.id = p_vault_publication_id) AS j,
       unnest(public._fork_sync_fields()) AS k
$$;

-- A paper's tags as paths of names from the root ("area › maps").
CREATE OR REPLACE FUNCTION public._fork_tag_paths(p_vault_publication_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  -- Only the paper's own vault's tags: a parent elsewhere ends the path there, and that path
  -- doesn't count (it never reaches a root in this vault).
  WITH RECURSIVE paper AS (
    SELECT vp.vault_id FROM public.vault_publications AS vp WHERE vp.id = p_vault_publication_id
  ), up AS (
    SELECT t.id AS leaf, t.parent_id, t.name::text AS path
    FROM public.publication_tags AS pt JOIN public.tags AS t ON t.id = pt.tag_id, paper
    WHERE pt.vault_publication_id = p_vault_publication_id AND t.vault_id = paper.vault_id
    UNION ALL
    SELECT up.leaf, p.parent_id, p.name || ' › ' || up.path
    FROM up JOIN public.tags AS p ON p.id = up.parent_id, paper
    WHERE p.vault_id = paper.vault_id
  )
  SELECT COALESCE(jsonb_agg(DISTINCT path), '[]'::jsonb) FROM up WHERE parent_id IS NULL
$$;

-- The tag at a path in a vault (case-insensitive, oldest when names repeat), or null.
CREATE OR REPLACE FUNCTION public._fork_find_tag(p_vault_id uuid, p_path text)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE part text; parent uuid := NULL; found uuid;
BEGIN
  FOREACH part IN ARRAY string_to_array(p_path, ' › ') LOOP
    SELECT t.id INTO found FROM public.tags AS t
    WHERE t.vault_id = p_vault_id AND lower(t.name) = lower(part) AND t.parent_id IS NOT DISTINCT FROM parent
    ORDER BY t.created_at, t.id LIMIT 1;
    IF found IS NULL THEN
      -- Tag names are unique per vault (tags_vault_name_unique): the vault may hold this one
      -- under another parent. That's the tag the path means here.
      SELECT t.id INTO found FROM public.tags AS t
      WHERE t.vault_id = p_vault_id AND lower(t.name) = lower((string_to_array(p_path, ' › '))[array_length(string_to_array(p_path, ' › '), 1)])
      ORDER BY t.created_at, t.id LIMIT 1;
      RETURN found;
    END IF;
    parent := found;
  END LOOP;
  RETURN parent;
END $$;

-- The tag at a path in the fork, creating what's missing with the original's colours. Tag names
-- are unique per vault, so a name the fork already has, under any parent, is reused as it is.
CREATE OR REPLACE FUNCTION public._fork_ensure_tag(p_fork_id uuid, p_original_id uuid, p_path text, p_user_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE parts text[] := string_to_array(p_path, ' › '); i int; parent uuid := NULL; found uuid; source uuid; colour text;
BEGIN
  FOR i IN 1 .. coalesce(array_length(parts, 1), 0) LOOP
    SELECT t.id INTO found FROM public.tags AS t
    WHERE t.vault_id = p_fork_id AND lower(t.name) = lower(parts[i]) AND t.parent_id IS NOT DISTINCT FROM parent
    ORDER BY t.created_at, t.id LIMIT 1;
    IF found IS NULL THEN
      SELECT t.id INTO found FROM public.tags AS t
      WHERE t.vault_id = p_fork_id AND lower(t.name) = lower(parts[i])
      ORDER BY t.created_at, t.id LIMIT 1;
    END IF;
    IF found IS NULL THEN
      source := public._fork_find_tag(p_original_id, array_to_string(parts[1:i], ' › '));
      SELECT t.color INTO colour FROM public.tags AS t WHERE t.id = source;
      INSERT INTO public.tags (user_id, vault_id, name, parent_id, color)
      VALUES (p_user_id, p_fork_id, parts[i], parent, coalesce(colour, '#6366f1'))
      RETURNING id INTO found;
    END IF;
    parent := found;
  END LOOP;
  RETURN parent;
END $$;

-- The original's paper with a canon (the oldest if several).
CREATE OR REPLACE FUNCTION public._fork_original_row(p_original_id uuid, p_canon uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT vp.id FROM public.vault_publications AS vp
  WHERE vp.vault_id = p_original_id AND vp.original_publication_id = p_canon
  ORDER BY vp.created_at, vp.id LIMIT 1
$$;

-- The fork's paper with a canon (the oldest if several).
CREATE OR REPLACE FUNCTION public._fork_copy_row(p_fork_id uuid, p_canon uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT vp.id FROM public.vault_publications AS vp
  WHERE vp.vault_id = p_fork_id AND vp.original_publication_id = p_canon
  ORDER BY vp.created_at, vp.id LIMIT 1
$$;

-- The original's canons now.
CREATE OR REPLACE FUNCTION public._fork_original_canons(p_original_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT COALESCE(jsonb_agg(DISTINCT vp.original_publication_id), '[]'::jsonb)
  FROM public.vault_publications AS vp
  WHERE vp.vault_id = p_original_id AND vp.original_publication_id IS NOT NULL
$$;

-- Sets up a fork's baselines: one per copy whose canon is in the original (fields = its current
-- values, no tags), and the fork's sync record, if it has none yet.
CREATE OR REPLACE FUNCTION public._init_fork_baselines(p_fork_id uuid, p_backfill boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE fork record;
BEGIN
  SELECT f.original_vault_id, f.created_at INTO fork
  FROM public.vault_forks AS f WHERE f.forked_vault_id = p_fork_id;
  IF NOT FOUND OR fork.original_vault_id IS NULL THEN RETURN; END IF;
  INSERT INTO public.fork_paper_baselines (vault_publication_id, fields)
  SELECT vp.id, public._fork_paper_fields(vp.id)
  FROM public.vault_publications AS vp
  WHERE vp.vault_id = p_fork_id
    AND NOT EXISTS (SELECT 1 FROM public.fork_paper_baselines AS b WHERE b.vault_publication_id = vp.id)
    AND vp.original_publication_id IN (
      SELECT o.original_publication_id FROM public.vault_publications AS o WHERE o.vault_id = fork.original_vault_id)
  ON CONFLICT (vault_publication_id) DO NOTHING;
  INSERT INTO public.fork_sync_state (forked_vault_id, state)
  VALUES (p_fork_id, jsonb_build_object(
    'synced_at', fork.created_at,
    'known_papers', public._fork_original_canons(fork.original_vault_id),
    'relations', '[]'::jsonb,
    'declined_papers', '[]'::jsonb)
    -- A fork set up after the fact: its baselines are its own values, so its first sync can't tell
    -- the original's changes from the fork's. Cleared by the first completed sync.
    || CASE WHEN p_backfill THEN jsonb_build_object('backfilled', true) ELSE '{}'::jsonb END)
  ON CONFLICT (forked_vault_id) DO NOTHING;
END $$;

CREATE OR REPLACE FUNCTION public.init_fork_baselines(p_fork_vault_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT public.can_edit_vault(p_fork_vault_id, (SELECT auth.uid())) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  -- Like apply_fork_sync: only while the original is readable to the caller.
  IF NOT EXISTS (SELECT 1 FROM public.vault_forks AS f
                 WHERE f.forked_vault_id = p_fork_vault_id AND f.original_vault_id IS NOT NULL
                   AND public.has_vault_access((SELECT auth.uid()), f.original_vault_id, 'viewer')) THEN
    RAISE EXCEPTION 'original_unavailable' USING ERRCODE = 'P0001';
  END IF;
  PERFORM public._init_fork_baselines(p_fork_vault_id, false);
END $$;

-- Applies a fork editor's decisions. p_decisions:
--   fields:         [{ vault_publication_id, field, accept, seen }]
--   tags:           [{ vault_publication_id, path, op: add|remove, accept }]
--   papers_added:   [{ canon, accept }]
--   papers_removed: [{ vault_publication_id, accept }]
--   relations:      [{ from_canon, to_canon, type, op: add|remove|retype, accept }]
-- p_final (the last chunk of a sync) updates synced_at, known_papers and declined_papers.
CREATE OR REPLACE FUNCTION public.apply_fork_sync(p_fork_vault_id uuid, p_decisions jsonb, p_final boolean DEFAULT true)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := (SELECT auth.uid());
  orig uuid;
  sync jsonb;
  d jsonb;
  fork_row uuid; orig_row uuid; canon uuid; from_row uuid; to_row uuid; orig_from uuid; orig_to uuid;
  field text; val jsonb; tag uuid; path text; orig_type text; triple jsonb;
  n_fields int := 0; n_tags int := 0; n_added int := 0; n_removed int := 0; n_relations int := 0;
  n_rejected int := 0; n_stale int := 0;
  accepted_canons uuid[] := '{}';
  decided jsonb := '[]'::jsonb;
  canons jsonb;
  rel record;
BEGIN
  IF me IS NULL OR NOT public.can_edit_vault(p_fork_vault_id, me) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT f.original_vault_id INTO orig FROM public.vault_forks AS f WHERE f.forked_vault_id = p_fork_vault_id;
  IF orig IS NULL OR NOT public.has_vault_access(me, orig, 'viewer') THEN
    RAISE EXCEPTION 'original_unavailable' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.fork_sync_state AS st WHERE st.forked_vault_id = p_fork_vault_id) THEN
    PERFORM public._init_fork_baselines(p_fork_vault_id, false);
  END IF;
  SELECT st.state INTO sync FROM public.fork_sync_state AS st WHERE st.forked_vault_id = p_fork_vault_id FOR UPDATE;

  -- fields
  FOR d IN SELECT * FROM jsonb_array_elements(COALESCE(p_decisions -> 'fields', '[]'::jsonb)) LOOP
    fork_row := (d ->> 'vault_publication_id')::uuid;
    field := d ->> 'field';
    SELECT vp.original_publication_id INTO canon FROM public.vault_publications AS vp
      JOIN public.fork_paper_baselines AS b ON b.vault_publication_id = vp.id
      WHERE vp.id = fork_row AND vp.vault_id = p_fork_vault_id;
    orig_row := CASE WHEN canon IS NULL THEN NULL ELSE public._fork_original_row(orig, canon) END;
    IF orig_row IS NULL OR NOT (field = ANY (public._fork_sync_fields())) THEN n_stale := n_stale + 1; CONTINUE; END IF;
    SELECT to_jsonb(vp) -> field INTO val FROM public.vault_publications AS vp WHERE vp.id = orig_row;
    IF md5(coalesce(val::text, 'null')) IS DISTINCT FROM d ->> 'seen' THEN n_stale := n_stale + 1; CONTINUE; END IF;
    IF (d ->> 'accept')::boolean THEN
      EXECUTE format(
        'UPDATE public.vault_publications AS vp SET %1$I = r.%1$I, version = COALESCE(vp.version, 0) + 1, updated_at = now(), updated_by = $2
         FROM jsonb_populate_record(NULL::public.vault_publications, $1) AS r WHERE vp.id = $3', field)
        USING jsonb_build_object(field, val), me, fork_row;
      n_fields := n_fields + 1;
    ELSE
      n_rejected := n_rejected + 1;
    END IF;
    UPDATE public.fork_paper_baselines SET fields = jsonb_set(fields, ARRAY[field], COALESCE(val, 'null'::jsonb)), updated_at = now()
      WHERE vault_publication_id = fork_row;
  END LOOP;

  -- tags
  FOR d IN SELECT * FROM jsonb_array_elements(COALESCE(p_decisions -> 'tags', '[]'::jsonb)) LOOP
    fork_row := (d ->> 'vault_publication_id')::uuid;
    path := d ->> 'path';
    SELECT vp.original_publication_id INTO canon FROM public.vault_publications AS vp
      JOIN public.fork_paper_baselines AS b ON b.vault_publication_id = vp.id
      WHERE vp.id = fork_row AND vp.vault_id = p_fork_vault_id;
    orig_row := CASE WHEN canon IS NULL THEN NULL ELSE public._fork_original_row(orig, canon) END;
    -- stale unless the original still has (add) or lacks (remove) the tag
    IF orig_row IS NULL OR path IS NULL
       OR (d ->> 'op' = 'add') <> EXISTS (SELECT 1 FROM jsonb_array_elements_text(public._fork_tag_paths(orig_row)) AS p WHERE lower(p) = lower(path)) THEN
      n_stale := n_stale + 1; CONTINUE;
    END IF;
    IF (d ->> 'accept')::boolean THEN
      IF d ->> 'op' = 'add' THEN
        tag := public._fork_ensure_tag(p_fork_vault_id, orig, path, me);
        INSERT INTO public.publication_tags (vault_publication_id, tag_id)
          SELECT fork_row, tag WHERE NOT EXISTS (SELECT 1 FROM public.publication_tags WHERE vault_publication_id = fork_row AND tag_id = tag);
      ELSE
        tag := public._fork_find_tag(p_fork_vault_id, path);
        DELETE FROM public.publication_tags WHERE vault_publication_id = fork_row AND tag_id = tag;
      END IF;
      n_tags := n_tags + 1;
    ELSE
      n_rejected := n_rejected + 1;
    END IF;
    UPDATE public.fork_paper_baselines AS b SET tags = CASE WHEN d ->> 'op' = 'add'
        THEN (SELECT jsonb_agg(DISTINCT x) FROM jsonb_array_elements_text(b.tags || to_jsonb(path)) AS x)
        ELSE COALESCE((SELECT jsonb_agg(x) FROM jsonb_array_elements_text(b.tags) AS x WHERE lower(x) <> lower(path)), '[]'::jsonb) END,
      updated_at = now()
      WHERE b.vault_publication_id = fork_row;
  END LOOP;

  -- new papers
  FOR d IN SELECT * FROM jsonb_array_elements(COALESCE(p_decisions -> 'papers_added', '[]'::jsonb)) LOOP
    canon := (d ->> 'canon')::uuid;
    orig_row := public._fork_original_row(orig, canon);
    IF orig_row IS NULL OR public._fork_copy_row(p_fork_vault_id, canon) IS NOT NULL THEN n_stale := n_stale + 1; CONTINUE; END IF;
    decided := decided || to_jsonb(canon);
    IF (d ->> 'accept')::boolean THEN
      INSERT INTO public.vault_publications (vault_id, original_publication_id, created_by,
        title, authors, year, journal, volume, issue, pages, doi, url, abstract, pdf_url, bibtex_key,
        publication_type, booktitle, chapter, edition, editor, howpublished, institution, number,
        organization, publisher, school, series, type, eid, isbn, issn, keywords)
      SELECT p_fork_vault_id, canon, me,
        o.title, o.authors, o.year, o.journal, o.volume, o.issue, o.pages, o.doi, o.url, o.abstract, o.pdf_url, o.bibtex_key,
        o.publication_type, o.booktitle, o.chapter, o.edition, o.editor, o.howpublished, o.institution, o.number,
        o.organization, o.publisher, o.school, o.series, o.type, o.eid, o.isbn, o.issn, o.keywords
      FROM public.vault_publications AS o WHERE o.id = orig_row
      RETURNING id INTO fork_row;
      FOR path IN SELECT * FROM jsonb_array_elements_text(public._fork_tag_paths(orig_row)) LOOP
        tag := public._fork_ensure_tag(p_fork_vault_id, orig, path, me);
        INSERT INTO public.publication_tags (vault_publication_id, tag_id) VALUES (fork_row, tag) ON CONFLICT DO NOTHING;
      END LOOP;
      INSERT INTO public.fork_paper_baselines (vault_publication_id, fields, tags)
        VALUES (fork_row, public._fork_paper_fields(orig_row), public._fork_tag_paths(orig_row));
      accepted_canons := accepted_canons || canon;
      n_added := n_added + 1;
    ELSE
      sync := jsonb_set(sync, '{declined_papers}', COALESCE(sync -> 'declined_papers', '[]'::jsonb) || to_jsonb(canon));
      n_rejected := n_rejected + 1;
    END IF;
  END LOOP;
  -- links of the papers just added, to papers now in the fork
  IF array_length(accepted_canons, 1) > 0 THEN
    FOR rel IN
      SELECT DISTINCT ofrom.original_publication_id AS from_canon, oto.original_publication_id AS to_canon, r.relation_type
      FROM public.publication_relations AS r
      JOIN public.vault_publications AS ofrom ON ofrom.id = r.publication_id AND ofrom.vault_id = orig
      JOIN public.vault_publications AS oto ON oto.id = r.related_publication_id AND oto.vault_id = orig
      WHERE ofrom.original_publication_id = ANY (accepted_canons) OR oto.original_publication_id = ANY (accepted_canons)
    LOOP
      from_row := public._fork_copy_row(p_fork_vault_id, rel.from_canon);
      to_row := public._fork_copy_row(p_fork_vault_id, rel.to_canon);
      CONTINUE WHEN from_row IS NULL OR to_row IS NULL;
      INSERT INTO public.publication_relations (publication_id, related_publication_id, relation_type, created_by)
        VALUES (from_row, to_row, rel.relation_type, me) ON CONFLICT DO NOTHING;
      triple := jsonb_build_array(rel.from_canon, rel.relation_type, rel.to_canon);
      sync := jsonb_set(sync, '{relations}', COALESCE((SELECT jsonb_agg(t) FROM jsonb_array_elements(sync -> 'relations') AS t
        WHERE NOT (t ->> 0 = rel.from_canon::text AND t ->> 2 = rel.to_canon::text)), '[]'::jsonb) || jsonb_build_array(triple));
    END LOOP;
  END IF;

  -- removed papers
  FOR d IN SELECT * FROM jsonb_array_elements(COALESCE(p_decisions -> 'papers_removed', '[]'::jsonb)) LOOP
    fork_row := (d ->> 'vault_publication_id')::uuid;
    SELECT vp.original_publication_id INTO canon FROM public.vault_publications AS vp
      JOIN public.fork_paper_baselines AS b ON b.vault_publication_id = vp.id
      WHERE vp.id = fork_row AND vp.vault_id = p_fork_vault_id;
    IF NOT FOUND OR (canon IS NOT NULL AND public._fork_original_row(orig, canon) IS NOT NULL) THEN n_stale := n_stale + 1; CONTINUE; END IF;
    IF (d ->> 'accept')::boolean THEN
      DELETE FROM public.vault_publications WHERE id = fork_row;
      n_removed := n_removed + 1;
    ELSE
      DELETE FROM public.fork_paper_baselines WHERE vault_publication_id = fork_row;
      n_rejected := n_rejected + 1;
    END IF;
  END LOOP;

  -- relationships between two fork papers
  FOR d IN SELECT * FROM jsonb_array_elements(COALESCE(p_decisions -> 'relations', '[]'::jsonb)) LOOP
    from_row := public._fork_copy_row(p_fork_vault_id, (d ->> 'from_canon')::uuid);
    to_row := public._fork_copy_row(p_fork_vault_id, (d ->> 'to_canon')::uuid);
    orig_from := public._fork_original_row(orig, (d ->> 'from_canon')::uuid);
    orig_to := public._fork_original_row(orig, (d ->> 'to_canon')::uuid);
    IF from_row IS NULL OR to_row IS NULL THEN n_stale := n_stale + 1; CONTINUE; END IF;
    orig_type := NULL;
    IF orig_from IS NOT NULL AND orig_to IS NOT NULL THEN
      SELECT r.relation_type INTO orig_type FROM public.publication_relations AS r
        WHERE r.publication_id = orig_from AND r.related_publication_id = orig_to;
    END IF;
    -- stale unless the original still has the link with that type (add, retype) or lacks it (remove)
    IF (d ->> 'op' = 'remove' AND orig_type IS NOT NULL) OR (d ->> 'op' <> 'remove' AND orig_type IS DISTINCT FROM d ->> 'type') THEN
      n_stale := n_stale + 1; CONTINUE;
    END IF;
    IF (d ->> 'accept')::boolean THEN
      IF d ->> 'op' = 'remove' THEN
        DELETE FROM public.publication_relations WHERE publication_id = from_row AND related_publication_id = to_row;
      ELSIF EXISTS (SELECT 1 FROM public.publication_relations WHERE publication_id = from_row AND related_publication_id = to_row) THEN
        UPDATE public.publication_relations SET relation_type = d ->> 'type' WHERE publication_id = from_row AND related_publication_id = to_row;
      ELSE
        INSERT INTO public.publication_relations (publication_id, related_publication_id, relation_type, created_by)
          VALUES (from_row, to_row, d ->> 'type', me);
      END IF;
      n_relations := n_relations + 1;
    ELSE
      n_rejected := n_rejected + 1;
    END IF;
    sync := jsonb_set(sync, '{relations}', COALESCE((SELECT jsonb_agg(t) FROM jsonb_array_elements(COALESCE(sync -> 'relations', '[]'::jsonb)) AS t
      WHERE NOT (t ->> 0 = d ->> 'from_canon' AND t ->> 2 = d ->> 'to_canon')), '[]'::jsonb)
      || CASE WHEN d ->> 'op' = 'remove' THEN '[]'::jsonb
              ELSE jsonb_build_array(jsonb_build_array(d ->> 'from_canon', d ->> 'type', d ->> 'to_canon')) END);
  END LOOP;

  -- Known papers grow by what was decided now; on the last chunk they and the declined list drop
  -- papers the original no longer has (so a paper it re-adds is offered again).
  sync := jsonb_set(sync, '{known_papers}', (SELECT COALESCE(jsonb_agg(DISTINCT x), '[]'::jsonb)
    FROM jsonb_array_elements(COALESCE(sync -> 'known_papers', '[]'::jsonb) || decided) AS x));
  IF p_final THEN
    canons := public._fork_original_canons(orig);  -- once: this list can be thousands long
    sync := jsonb_set(sync, '{known_papers}', (SELECT COALESCE(jsonb_agg(x), '[]'::jsonb)
      FROM jsonb_array_elements(sync -> 'known_papers') AS x WHERE x IN (SELECT jsonb_array_elements(canons))));
    sync := jsonb_set(sync, '{declined_papers}', (SELECT COALESCE(jsonb_agg(DISTINCT x), '[]'::jsonb)
      FROM jsonb_array_elements(COALESCE(sync -> 'declined_papers', '[]'::jsonb)) AS x WHERE x IN (SELECT jsonb_array_elements(canons))));
    sync := jsonb_set(sync, '{synced_at}', to_jsonb(now())) - 'backfilled';
  END IF;
  UPDATE public.fork_sync_state SET state = sync, updated_at = now() WHERE forked_vault_id = p_fork_vault_id;

  RETURN jsonb_build_object(
    'applied', jsonb_build_object('fields', n_fields, 'tags', n_tags, 'papers_added', n_added, 'papers_removed', n_removed, 'relations', n_relations),
    'rejected', n_rejected,
    'stale', n_stale);
END $$;

REVOKE ALL ON FUNCTION public._fork_sync_fields() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._fork_paper_fields(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._fork_tag_paths(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._fork_find_tag(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._fork_ensure_tag(uuid, uuid, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._fork_original_row(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._fork_copy_row(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._fork_original_canons(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._init_fork_baselines(uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.init_fork_baselines(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.apply_fork_sync(uuid, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.init_fork_baselines(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.apply_fork_sync(uuid, jsonb, boolean) TO authenticated;

-- Backfill: existing forks get their baselines now, so syncs are precise from here on.
DO $$
DECLARE f uuid;
BEGIN
  FOR f IN SELECT forked_vault_id FROM public.vault_forks WHERE original_vault_id IS NOT NULL LOOP
    PERFORM public._init_fork_baselines(f, true);
  END LOOP;
END $$;
