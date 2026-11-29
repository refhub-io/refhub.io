-- Creating a paper in one transaction, for the API too (refhub-io/.netlify#52). The API runs as
-- the service role, so it can't use create_vault_publication(), which takes the user from the
-- session. create_vault_publication_as() does the same work for a given user, the way the API's
-- update_vault_publication_with_rollup() takes p_actor_user_id: the same permission check (the
-- user can edit the vault), the same fields and tag rule, all or nothing. Only the service role
-- may call it.
--
-- create_vault_publication() now calls it with the signed-in user, so the two can't drift apart.

CREATE OR REPLACE FUNCTION public.create_vault_publication_as(p_vault_id uuid, p_data jsonb, p_tag_ids uuid[], p_actor_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := p_actor_user_id;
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

CREATE OR REPLACE FUNCTION public.create_vault_publication(p_vault_id uuid, p_data jsonb, p_tag_ids uuid[] DEFAULT '{}')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN public.create_vault_publication_as(p_vault_id, p_data, p_tag_ids, auth.uid());
END;
$$;

REVOKE ALL ON FUNCTION public.create_vault_publication_as(uuid, jsonb, uuid[], uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_vault_publication_as(uuid, jsonb, uuid[], uuid) TO service_role;
REVOKE ALL ON FUNCTION public.create_vault_publication(uuid, jsonb, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_vault_publication(uuid, jsonb, uuid[]) TO authenticated;
