-- Paper writes in one transaction each, for signed-in users, and one rule for what an edit syncs
-- to (#260).
--
-- The web app created a paper with separate inserts (its canonical record, the vault's copy, the
-- tag links), and copied an edit to the paper's canonical record and its other copies with writes
-- it didn't wait for. A failure halfway left a canonical record without a copy, a copy without its
-- tags, or copies that disagreed, and nobody found out. These functions do each create or edit in
-- one transaction: it all happens, or none of it does, and the error reaches the page.
--
-- What an edit to a paper's bibliographic fields syncs to:
-- - **Shared papers sync.** An edit made by the paper's owner, or by a collaborator who can edit
--   one of the owner's vaults that holds the paper, reaches the canonical record and every copy of
--   the paper: the owner's other vaults and the copies collaborators keep in their own vaults.
-- - **Forks are detached.** An edit in a forked vault stays in that vault, and edits elsewhere no
--   longer reach forks. A fork keeps its link to the original, for a later "sync from original"
--   review (#297).
-- - **Anyone else's edit stays in their copy.** A viewer who copied the paper into a vault of their
--   own changes only that copy.
-- The API's rollup, update_vault_publication_with_rollup(), applies the same rule, so API edits
-- follow it too. Notes, reading state, importance, sections and features always stay in the
-- copy that was edited.

-- Who may edit a vault's papers: its owner, or a collaborator whose share has a role other than
-- viewer, while the vault isn't archived. The same rule as vault_publications' write policy.
CREATE OR REPLACE FUNCTION public.can_edit_vault(p_vault_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.vaults AS v
    WHERE v.id = p_vault_id
      AND v.archived_at IS NULL
      AND (v.user_id = p_user_id
           OR EXISTS (
             SELECT 1 FROM public.vault_shares AS s
             WHERE s.vault_id = v.id AND s.shared_with_user_id = p_user_id
               AND s.role IS NOT NULL AND s.role <> 'viewer')));
$$;

-- Whether an edit to a copy of a paper (in p_vault_id, of canonical record p_original_id) syncs to
-- the canonical record and the paper's other copies: not from a fork, and only by the paper's
-- owner or a collaborator who can edit one of the owner's vaults that holds the paper.
CREATE OR REPLACE FUNCTION public.paper_edit_syncs(p_vault_id uuid, p_original_id uuid, p_actor_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p_original_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.vault_forks AS f WHERE f.forked_vault_id = p_vault_id)
     AND EXISTS (
       SELECT 1 FROM public.publications AS p
       WHERE p.id = p_original_id
         AND (p.user_id = p_actor_user_id
              OR EXISTS (
                SELECT 1
                FROM public.vault_publications AS c
                JOIN public.vaults AS v ON v.id = c.vault_id
                WHERE c.original_publication_id = p_original_id
                  AND v.user_id = p.user_id
                  AND public.can_edit_vault(v.id, p_actor_user_id))));
$$;

-- Copies a bibliographic patch to a paper's canonical record and to every copy of it outside
-- forks, but the one in p_except_copy_id (the copy just edited, if any).
CREATE OR REPLACE FUNCTION public.rollup_paper_patch(p_original_id uuid, p_patch jsonb, p_except_copy_id uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
        UPDATE publications SET
            title = CASE WHEN p_patch ? 'title' THEN p_patch->>'title' ELSE title END,
            authors = CASE
            WHEN p_patch ? 'authors' AND jsonb_typeof(p_patch->'authors') = 'array'
                THEN ARRAY(SELECT jsonb_array_elements_text(p_patch->'authors'))
            WHEN p_patch ? 'authors' AND jsonb_typeof(p_patch->'authors') = 'null'
                THEN NULL
            ELSE authors
        END,
            year = CASE
            WHEN p_patch ? 'year' AND jsonb_typeof(p_patch->'year') = 'null'
                THEN NULL
            WHEN p_patch ? 'year' AND jsonb_typeof(p_patch->'year') = 'number'
                THEN (p_patch->>'year')::numeric::integer
            WHEN p_patch ? 'year'
                THEN year
            ELSE year
        END,
            journal = CASE WHEN p_patch ? 'journal' THEN p_patch->>'journal' ELSE journal END,
            volume = CASE WHEN p_patch ? 'volume' THEN p_patch->>'volume' ELSE volume END,
            issue = CASE WHEN p_patch ? 'issue' THEN p_patch->>'issue' ELSE issue END,
            pages = CASE WHEN p_patch ? 'pages' THEN p_patch->>'pages' ELSE pages END,
            doi = CASE WHEN p_patch ? 'doi' THEN p_patch->>'doi' ELSE doi END,
            url = CASE WHEN p_patch ? 'url' THEN p_patch->>'url' ELSE url END,
            abstract = CASE WHEN p_patch ? 'abstract' THEN p_patch->>'abstract' ELSE abstract END,
            pdf_url = CASE WHEN p_patch ? 'pdf_url' THEN p_patch->>'pdf_url' ELSE pdf_url END,
            bibtex_key = CASE WHEN p_patch ? 'bibtex_key' THEN p_patch->>'bibtex_key' ELSE bibtex_key END,
            publication_type = CASE WHEN p_patch ? 'publication_type' THEN p_patch->>'publication_type' ELSE publication_type END,
            booktitle = CASE WHEN p_patch ? 'booktitle' THEN p_patch->>'booktitle' ELSE booktitle END,
            chapter = CASE WHEN p_patch ? 'chapter' THEN p_patch->>'chapter' ELSE chapter END,
            edition = CASE WHEN p_patch ? 'edition' THEN p_patch->>'edition' ELSE edition END,
            editor = CASE
            WHEN p_patch ? 'editor' AND jsonb_typeof(p_patch->'editor') = 'array'
                THEN ARRAY(SELECT jsonb_array_elements_text(p_patch->'editor'))
            WHEN p_patch ? 'editor' AND jsonb_typeof(p_patch->'editor') = 'null'
                THEN NULL
            ELSE editor
        END,
            howpublished = CASE WHEN p_patch ? 'howpublished' THEN p_patch->>'howpublished' ELSE howpublished END,
            institution = CASE WHEN p_patch ? 'institution' THEN p_patch->>'institution' ELSE institution END,
            number = CASE WHEN p_patch ? 'number' THEN p_patch->>'number' ELSE number END,
            organization = CASE WHEN p_patch ? 'organization' THEN p_patch->>'organization' ELSE organization END,
            publisher = CASE WHEN p_patch ? 'publisher' THEN p_patch->>'publisher' ELSE publisher END,
            school = CASE WHEN p_patch ? 'school' THEN p_patch->>'school' ELSE school END,
            series = CASE WHEN p_patch ? 'series' THEN p_patch->>'series' ELSE series END,
            type = CASE WHEN p_patch ? 'type' THEN p_patch->>'type' ELSE type END,
            eid = CASE WHEN p_patch ? 'eid' THEN p_patch->>'eid' ELSE eid END,
            isbn = CASE WHEN p_patch ? 'isbn' THEN p_patch->>'isbn' ELSE isbn END,
            issn = CASE WHEN p_patch ? 'issn' THEN p_patch->>'issn' ELSE issn END,
            keywords = CASE
            WHEN p_patch ? 'keywords' AND jsonb_typeof(p_patch->'keywords') = 'array'
                THEN ARRAY(SELECT jsonb_array_elements_text(p_patch->'keywords'))
            WHEN p_patch ? 'keywords' AND jsonb_typeof(p_patch->'keywords') = 'null'
                THEN NULL
            ELSE keywords
        END,
            updated_at = now()
        WHERE id = p_original_id;

        UPDATE vault_publications SET
            title = CASE WHEN p_patch ? 'title' THEN p_patch->>'title' ELSE title END,
            authors = CASE
            WHEN p_patch ? 'authors' AND jsonb_typeof(p_patch->'authors') = 'array'
                THEN ARRAY(SELECT jsonb_array_elements_text(p_patch->'authors'))
            WHEN p_patch ? 'authors' AND jsonb_typeof(p_patch->'authors') = 'null'
                THEN NULL
            ELSE authors
        END,
            year = CASE
            WHEN p_patch ? 'year' AND jsonb_typeof(p_patch->'year') = 'null'
                THEN NULL
            WHEN p_patch ? 'year' AND jsonb_typeof(p_patch->'year') = 'number'
                THEN (p_patch->>'year')::numeric::integer
            WHEN p_patch ? 'year'
                THEN year
            ELSE year
        END,
            journal = CASE WHEN p_patch ? 'journal' THEN p_patch->>'journal' ELSE journal END,
            volume = CASE WHEN p_patch ? 'volume' THEN p_patch->>'volume' ELSE volume END,
            issue = CASE WHEN p_patch ? 'issue' THEN p_patch->>'issue' ELSE issue END,
            pages = CASE WHEN p_patch ? 'pages' THEN p_patch->>'pages' ELSE pages END,
            doi = CASE WHEN p_patch ? 'doi' THEN p_patch->>'doi' ELSE doi END,
            url = CASE WHEN p_patch ? 'url' THEN p_patch->>'url' ELSE url END,
            abstract = CASE WHEN p_patch ? 'abstract' THEN p_patch->>'abstract' ELSE abstract END,
            pdf_url = CASE WHEN p_patch ? 'pdf_url' THEN p_patch->>'pdf_url' ELSE pdf_url END,
            bibtex_key = CASE WHEN p_patch ? 'bibtex_key' THEN p_patch->>'bibtex_key' ELSE bibtex_key END,
            publication_type = CASE WHEN p_patch ? 'publication_type' THEN p_patch->>'publication_type' ELSE publication_type END,
            booktitle = CASE WHEN p_patch ? 'booktitle' THEN p_patch->>'booktitle' ELSE booktitle END,
            chapter = CASE WHEN p_patch ? 'chapter' THEN p_patch->>'chapter' ELSE chapter END,
            edition = CASE WHEN p_patch ? 'edition' THEN p_patch->>'edition' ELSE edition END,
            editor = CASE
            WHEN p_patch ? 'editor' AND jsonb_typeof(p_patch->'editor') = 'array'
                THEN ARRAY(SELECT jsonb_array_elements_text(p_patch->'editor'))
            WHEN p_patch ? 'editor' AND jsonb_typeof(p_patch->'editor') = 'null'
                THEN NULL
            ELSE editor
        END,
            howpublished = CASE WHEN p_patch ? 'howpublished' THEN p_patch->>'howpublished' ELSE howpublished END,
            institution = CASE WHEN p_patch ? 'institution' THEN p_patch->>'institution' ELSE institution END,
            number = CASE WHEN p_patch ? 'number' THEN p_patch->>'number' ELSE number END,
            organization = CASE WHEN p_patch ? 'organization' THEN p_patch->>'organization' ELSE organization END,
            publisher = CASE WHEN p_patch ? 'publisher' THEN p_patch->>'publisher' ELSE publisher END,
            school = CASE WHEN p_patch ? 'school' THEN p_patch->>'school' ELSE school END,
            series = CASE WHEN p_patch ? 'series' THEN p_patch->>'series' ELSE series END,
            type = CASE WHEN p_patch ? 'type' THEN p_patch->>'type' ELSE type END,
            eid = CASE WHEN p_patch ? 'eid' THEN p_patch->>'eid' ELSE eid END,
            isbn = CASE WHEN p_patch ? 'isbn' THEN p_patch->>'isbn' ELSE isbn END,
            issn = CASE WHEN p_patch ? 'issn' THEN p_patch->>'issn' ELSE issn END,
            keywords = CASE
            WHEN p_patch ? 'keywords' AND jsonb_typeof(p_patch->'keywords') = 'array'
                THEN ARRAY(SELECT jsonb_array_elements_text(p_patch->'keywords'))
            WHEN p_patch ? 'keywords' AND jsonb_typeof(p_patch->'keywords') = 'null'
                THEN NULL
            ELSE keywords
        END,
            updated_at = now()
        WHERE original_publication_id = p_original_id
          AND id IS DISTINCT FROM p_except_copy_id
          AND NOT EXISTS (SELECT 1 FROM vault_forks AS f WHERE f.forked_vault_id = vault_publications.vault_id);
END;
$function$;

-- The API's edit (.netlify calls this with the service role, after its own access checks). It now
-- also takes a copy's own fields, and syncs as described at the top.
CREATE OR REPLACE FUNCTION public.update_vault_publication_with_rollup(p_vault_publication_id uuid, p_vault_id uuid, p_patch jsonb, p_actor_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
    v_original_id uuid;
    v_has_bibliographic_patch boolean;
BEGIN
    -- The service role has no JWT of its own, and vault_publications' BEFORE UPDATE trigger records
    -- auth.uid() as updated_by on every row below: this makes that the real actor.
    PERFORM set_config('request.jwt.claim.sub', p_actor_user_id::text, true);

    UPDATE vault_publications SET
        title = CASE WHEN p_patch ? 'title' THEN p_patch->>'title' ELSE title END,
        authors = CASE
            WHEN p_patch ? 'authors' AND jsonb_typeof(p_patch->'authors') = 'array'
                THEN ARRAY(SELECT jsonb_array_elements_text(p_patch->'authors'))
            WHEN p_patch ? 'authors' AND jsonb_typeof(p_patch->'authors') = 'null'
                THEN NULL
            ELSE authors
        END,
        year = CASE
            WHEN p_patch ? 'year' AND jsonb_typeof(p_patch->'year') = 'null'
                THEN NULL
            WHEN p_patch ? 'year' AND jsonb_typeof(p_patch->'year') = 'number'
                THEN (p_patch->>'year')::numeric::integer
            WHEN p_patch ? 'year'
                THEN year
            ELSE year
        END,
        journal = CASE WHEN p_patch ? 'journal' THEN p_patch->>'journal' ELSE journal END,
        volume = CASE WHEN p_patch ? 'volume' THEN p_patch->>'volume' ELSE volume END,
        issue = CASE WHEN p_patch ? 'issue' THEN p_patch->>'issue' ELSE issue END,
        pages = CASE WHEN p_patch ? 'pages' THEN p_patch->>'pages' ELSE pages END,
        doi = CASE WHEN p_patch ? 'doi' THEN p_patch->>'doi' ELSE doi END,
        url = CASE WHEN p_patch ? 'url' THEN p_patch->>'url' ELSE url END,
        abstract = CASE WHEN p_patch ? 'abstract' THEN p_patch->>'abstract' ELSE abstract END,
        pdf_url = CASE WHEN p_patch ? 'pdf_url' THEN p_patch->>'pdf_url' ELSE pdf_url END,
        bibtex_key = CASE WHEN p_patch ? 'bibtex_key' THEN p_patch->>'bibtex_key' ELSE bibtex_key END,
        publication_type = CASE WHEN p_patch ? 'publication_type' THEN p_patch->>'publication_type' ELSE publication_type END,
        notes = CASE WHEN p_patch ? 'notes' THEN p_patch->>'notes' ELSE notes END,
        booktitle = CASE WHEN p_patch ? 'booktitle' THEN p_patch->>'booktitle' ELSE booktitle END,
        chapter = CASE WHEN p_patch ? 'chapter' THEN p_patch->>'chapter' ELSE chapter END,
        edition = CASE WHEN p_patch ? 'edition' THEN p_patch->>'edition' ELSE edition END,
        editor = CASE
            WHEN p_patch ? 'editor' AND jsonb_typeof(p_patch->'editor') = 'array'
                THEN ARRAY(SELECT jsonb_array_elements_text(p_patch->'editor'))
            WHEN p_patch ? 'editor' AND jsonb_typeof(p_patch->'editor') = 'null'
                THEN NULL
            ELSE editor
        END,
        howpublished = CASE WHEN p_patch ? 'howpublished' THEN p_patch->>'howpublished' ELSE howpublished END,
        institution = CASE WHEN p_patch ? 'institution' THEN p_patch->>'institution' ELSE institution END,
        number = CASE WHEN p_patch ? 'number' THEN p_patch->>'number' ELSE number END,
        organization = CASE WHEN p_patch ? 'organization' THEN p_patch->>'organization' ELSE organization END,
        publisher = CASE WHEN p_patch ? 'publisher' THEN p_patch->>'publisher' ELSE publisher END,
        school = CASE WHEN p_patch ? 'school' THEN p_patch->>'school' ELSE school END,
        series = CASE WHEN p_patch ? 'series' THEN p_patch->>'series' ELSE series END,
        type = CASE WHEN p_patch ? 'type' THEN p_patch->>'type' ELSE type END,
        eid = CASE WHEN p_patch ? 'eid' THEN p_patch->>'eid' ELSE eid END,
        isbn = CASE WHEN p_patch ? 'isbn' THEN p_patch->>'isbn' ELSE isbn END,
        issn = CASE WHEN p_patch ? 'issn' THEN p_patch->>'issn' ELSE issn END,
        keywords = CASE
            WHEN p_patch ? 'keywords' AND jsonb_typeof(p_patch->'keywords') = 'array'
                THEN ARRAY(SELECT jsonb_array_elements_text(p_patch->'keywords'))
            WHEN p_patch ? 'keywords' AND jsonb_typeof(p_patch->'keywords') = 'null'
                THEN NULL
            ELSE keywords
        END,
        reading_state = CASE WHEN p_patch ? 'reading_state' AND jsonb_typeof(p_patch->'reading_state') = 'string' THEN p_patch->>'reading_state' ELSE reading_state END,
        important = CASE WHEN p_patch ? 'important' AND jsonb_typeof(p_patch->'important') = 'boolean' THEN (p_patch->>'important')::boolean ELSE important END,
        section_id = CASE WHEN p_patch ? 'section_id' THEN (p_patch->>'section_id')::uuid ELSE section_id END,
        section_position = CASE WHEN p_patch ? 'section_position' AND jsonb_typeof(p_patch->'section_position') = 'number' THEN (p_patch->>'section_position')::numeric::integer ELSE section_position END,
        featured = CASE WHEN p_patch ? 'featured' AND jsonb_typeof(p_patch->'featured') = 'boolean' THEN (p_patch->>'featured')::boolean ELSE featured END,
        featured_note = CASE WHEN p_patch ? 'featured_note' THEN p_patch->>'featured_note' ELSE featured_note END,
        version = version + 1,
        updated_at = now()
    WHERE id = p_vault_publication_id AND vault_id = p_vault_id
    RETURNING original_publication_id INTO v_original_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'vault publication % not found in vault %', p_vault_publication_id, p_vault_id
            USING ERRCODE = 'P0002';
    END IF;

    -- The bibliographic fields; BIBLIOGRAPHIC_FIELDS in src/lib/publicationSync.ts must match (a test checks).
    v_has_bibliographic_patch := p_patch ?| ARRAY[
        'title', 'authors', 'year', 'journal', 'volume', 'issue', 'pages', 'doi', 'url',
        'abstract', 'pdf_url', 'bibtex_key', 'publication_type', 'booktitle', 'chapter',
        'edition', 'editor', 'howpublished', 'institution', 'number', 'organization',
        'publisher', 'school', 'series', 'type', 'eid', 'isbn', 'issn', 'keywords'
    ];

    IF v_has_bibliographic_patch AND paper_edit_syncs(p_vault_id, v_original_id, p_actor_user_id) THEN
        PERFORM rollup_paper_patch(v_original_id, p_patch, p_vault_publication_id);
    END IF;
END;
$function$;

-- Edit a vault's copy of a paper, as the signed-in user. Returns the copy as saved.
CREATE OR REPLACE FUNCTION public.update_vault_publication(p_vault_publication_id uuid, p_patch jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  v_vault uuid;
  result jsonb;
BEGIN
  SELECT vp.vault_id INTO v_vault FROM public.vault_publications AS vp WHERE vp.id = p_vault_publication_id;
  -- One answer for a paper that doesn't exist and one the caller can't edit.
  IF me IS NULL OR v_vault IS NULL OR NOT public.can_edit_vault(v_vault, me) THEN
    RAISE EXCEPTION 'you can''t edit this paper' USING ERRCODE = '42501';
  END IF;
  PERFORM public.update_vault_publication_with_rollup(p_vault_publication_id, v_vault, p_patch, me);
  SELECT to_jsonb(vp) INTO result FROM public.vault_publications AS vp WHERE vp.id = p_vault_publication_id;
  RETURN result;
END;
$$;

-- Edit a canonical paper, as its owner: its own fields, and a bibliographic patch synced to its
-- copies outside forks. Returns the paper as saved.
CREATE OR REPLACE FUNCTION public.update_publication(p_publication_id uuid, p_patch jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  result jsonb;
BEGIN
  IF me IS NULL OR NOT EXISTS (SELECT 1 FROM public.publications AS p WHERE p.id = p_publication_id AND p.user_id = me) THEN
    RAISE EXCEPTION 'you can''t edit this paper' USING ERRCODE = '42501';
  END IF;
  UPDATE public.publications SET
    notes = CASE WHEN p_patch ? 'notes' THEN p_patch->>'notes' ELSE notes END,
    reading_state = CASE WHEN p_patch ? 'reading_state' AND jsonb_typeof(p_patch->'reading_state') = 'string' THEN p_patch->>'reading_state' ELSE reading_state END,
    important = CASE WHEN p_patch ? 'important' AND jsonb_typeof(p_patch->'important') = 'boolean' THEN (p_patch->>'important')::boolean ELSE important END,
    updated_at = now()
  WHERE id = p_publication_id;
  IF p_patch ?| ARRAY[
        'title', 'authors', 'year', 'journal', 'volume', 'issue', 'pages', 'doi', 'url',
        'abstract', 'pdf_url', 'bibtex_key', 'publication_type', 'booktitle', 'chapter',
        'edition', 'editor', 'howpublished', 'institution', 'number', 'organization',
        'publisher', 'school', 'series', 'type', 'eid', 'isbn', 'issn', 'keywords'
    ] THEN
    PERFORM public.rollup_paper_patch(p_publication_id, p_patch, NULL);
  END IF;
  SELECT to_jsonb(p) INTO result FROM public.publications AS p WHERE p.id = p_publication_id;
  RETURN result;
END;
$$;

-- Create a paper in a vault, as the signed-in user: its canonical record (theirs), the vault's
-- copy and its tag links, all or nothing. Tags must be the vault's or the caller's own. Returns
-- the copy and its links as saved.
CREATE OR REPLACE FUNCTION public.create_vault_publication(p_vault_id uuid, p_data jsonb, p_tag_ids uuid[] DEFAULT '{}')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  tag_ids uuid[] := ARRAY(SELECT DISTINCT t FROM unnest(COALESCE(p_tag_ids, '{}')) AS t WHERE t IS NOT NULL);
  -- The fields a new paper takes from p_data; anything else in it is ignored, and the rest keep
  -- their defaults.
  canonical_fields text[] := ARRAY['title', 'authors', 'year', 'journal', 'volume', 'issue', 'pages', 'doi', 'url',
    'abstract', 'pdf_url', 'bibtex_key', 'publication_type', 'notes', 'booktitle', 'chapter', 'edition', 'editor',
    'howpublished', 'institution', 'number', 'organization', 'publisher', 'school', 'series', 'type', 'eid', 'isbn',
    'issn', 'keywords', 'reading_state', 'important'];
  copy_fields text[] := canonical_fields || ARRAY['section_id', 'section_position', 'featured', 'featured_note'];
  given text[];
  canonical_id uuid;
  copy_id uuid;
BEGIN
  IF me IS NULL OR NOT public.can_edit_vault(p_vault_id, me) THEN
    RAISE EXCEPTION 'you can''t add papers to this vault' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_data->'title') IS DISTINCT FROM 'string' OR btrim(p_data->>'title') = '' THEN
    RAISE EXCEPTION 'a paper needs a title' USING ERRCODE = '23502';
  END IF;
  IF (SELECT count(*) FROM public.tags AS t
      WHERE t.id = ANY (tag_ids) AND (t.vault_id = p_vault_id OR (t.vault_id IS NULL AND t.user_id = me))) <> cardinality(tag_ids) THEN
    RAISE EXCEPTION 'a tag isn''t this vault''s or yours' USING ERRCODE = '42501';
  END IF;

  given := ARRAY(SELECT k FROM jsonb_object_keys(p_data) AS k WHERE k = ANY (canonical_fields));
  EXECUTE format(
    'INSERT INTO public.publications (user_id, %s) SELECT $1, %s FROM jsonb_populate_record(NULL::public.publications, $2) AS r RETURNING id',
    (SELECT string_agg(format('%I', f), ', ') FROM unnest(given) AS f),
    (SELECT string_agg(format('r.%I', f), ', ') FROM unnest(given) AS f))
    INTO canonical_id USING me, p_data;

  given := ARRAY(SELECT k FROM jsonb_object_keys(p_data) AS k WHERE k = ANY (copy_fields));
  EXECUTE format(
    'INSERT INTO public.vault_publications (vault_id, original_publication_id, created_by, %s) SELECT $1, $2, $3, %s FROM jsonb_populate_record(NULL::public.vault_publications, $4) AS r RETURNING id',
    (SELECT string_agg(format('%I', f), ', ') FROM unnest(given) AS f),
    (SELECT string_agg(format('r.%I', f), ', ') FROM unnest(given) AS f))
    INTO copy_id USING p_vault_id, canonical_id, me, p_data;

  INSERT INTO public.publication_tags (vault_publication_id, tag_id)
  SELECT copy_id, t FROM unnest(tag_ids) AS t;

  RETURN jsonb_build_object(
    'publication', (SELECT to_jsonb(vp) FROM public.vault_publications AS vp WHERE vp.id = copy_id),
    'publication_tags', COALESCE((SELECT jsonb_agg(to_jsonb(pt) ORDER BY pt.id) FROM public.publication_tags AS pt WHERE pt.vault_publication_id = copy_id), '[]'::jsonb));
END;
$$;

-- Each function's access, stated in full. New functions get EXECUTE for PUBLIC by default, and the
-- local stack also grants anon and authenticated, so both are revoked where they don't belong.
-- Helpers only these functions use:
REVOKE ALL ON FUNCTION public.can_edit_vault(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.paper_edit_syncs(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rollup_paper_patch(uuid, jsonb, uuid) FROM PUBLIC, anon, authenticated;
-- The API's rollup takes the actor as a parameter, so it stays the service role's alone, as it
-- was; it calls the two helpers.
REVOKE ALL ON FUNCTION public.update_vault_publication_with_rollup(uuid, uuid, jsonb, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_vault_publication_with_rollup(uuid, uuid, jsonb, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.paper_edit_syncs(uuid, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.rollup_paper_patch(uuid, jsonb, uuid) TO service_role;
-- The web app's writes, for signed-in users; they take the actor from the session.
REVOKE ALL ON FUNCTION public.update_vault_publication(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_publication(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_vault_publication(uuid, jsonb, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_vault_publication(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_publication(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_vault_publication(uuid, jsonb, uuid[]) TO authenticated;
