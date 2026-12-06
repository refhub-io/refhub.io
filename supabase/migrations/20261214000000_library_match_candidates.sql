-- Papers in your library that might match incoming ones (#295, step 5): the inbox's duplicate
-- check and vault/tag suggestions loaded the whole library (get_library()) and scored each new
-- item against every paper in the browser (src/lib/dupeDetection.ts). This finds the candidates
-- on the server, the browser scores only those with the same code.
--
-- A candidate shares something a match needs: the same DOI, a title word, or an author's last
-- name. A duplicate (strict preset, title weighted 0.7, threshold 0.9) needs a title at least ~86%
-- alike, so it shares most title words; a vault/tag suggestion (loose preset, threshold 0.35) can
-- come from shared authors alone. Candidates are ranked by what they share, DOI first.
--
-- The text functions mirror normalizeBiblioString, normalizeLastName and normalizeDoi. They call
-- only built-ins and set no search_path of their own, so the planner inlines the SQL ones: they
-- run for every paper (see fill_display_fields in 20261212000000_library_paging.sql).

-- normalizeBiblioString: LaTeX commands and accents dropped, lowercase, punctuation to spaces.
-- Accented Latin letters lose their accent, as NFKD does in the browser; others become spaces.
CREATE OR REPLACE FUNCTION public.biblio_normalize(value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT btrim(regexp_replace(
    translate(lower(replace(replace(
      regexp_replace(regexp_replace(COALESCE(value, ''), '\\[a-zA-Z]+', '', 'g'), '\\[^a-zA-Z\s]', '', 'g'),
      '{', ''), '}', '')),
      'àáâãäåāăąçćčďèéêëēėęěìíîïīįłñńňòóôõöōőřśšşťùúûüūůűųýÿźżž',
      'aaaaaaaaacccdeeeeeeeeiiiiiilnnnoooooooorsssstuuuuuuuuyyzzz'),
    '[^a-z0-9]+', ' ', 'g'));
$$;

-- normalizeDoi: doi.org and "doi:" prefixes stripped, lowercase.
CREATE OR REPLACE FUNCTION public.doi_normalize(doi text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT lower(btrim(regexp_replace(regexp_replace(btrim(COALESCE(doi, '')), '^https?://(dx\.|www\.)?doi\.org/', '', 'i'), '^doi:\s*', '', 'i')));
$$;

-- A title's distinctive words: four letters or more, without the commonest filler words.
CREATE OR REPLACE FUNCTION public.biblio_title_words(title text)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT COALESCE(array_agg(DISTINCT w), '{}')
  FROM unnest(string_to_array(public.biblio_normalize(title), ' ')) AS w
  WHERE length(w) >= 4
    AND w <> ALL (ARRAY['with', 'from', 'that', 'this', 'into', 'over', 'using', 'based', 'towards', 'toward',
                        'their', 'these', 'those', 'what', 'when', 'where', 'which', 'while', 'about', 'through',
                        'between', 'than', 'they', 'them', 'have', 'does']);
$$;

-- normalizeLastName: the last word of the family name ("Last, First" or "First Last"), without a
-- trailing Jr/Sr/II-IV.
CREATE OR REPLACE FUNCTION public.biblio_last_name(author text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  words text[] := array_remove(string_to_array(public.biblio_normalize(
    CASE WHEN strpos(COALESCE(author, ''), ',') > 0 THEN split_part(author, ',', 1) ELSE author END), ' '), '');
BEGIN
  WHILE cardinality(words) > 1 AND words[cardinality(words)] IN ('jr', 'sr', 'ii', 'iii', 'iv') LOOP
    words := words[1:cardinality(words) - 1];
  END LOOP;
  RETURN COALESCE(words[cardinality(words)], '');
END;
$$;

-- An authors list's last names, without blanks.
CREATE OR REPLACE FUNCTION public.biblio_last_names(authors jsonb)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT COALESCE(array_agg(DISTINCT n), '{}')
  FROM (SELECT public.biblio_last_name(a) AS n
        FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(authors) = 'array' THEN authors ELSE '[]'::jsonb END) AS a) AS names
  WHERE n <> '';
$$;

-- For each item ({ key, title, authors, doi }), up to p_limit library entries that might match it:
-- { candidates: { key: [entry ids, best first] }, papers, tags, vaults }. papers holds each
-- candidate once, shaped as list_library_papers() shapes its entries (with is_library_record);
-- tags and vaults map entry id to tag ids and vault ids, for the suggestions.
CREATE OR REPLACE FUNCTION public.library_match_candidates(p_items jsonb, p_limit integer DEFAULT 100)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH entries AS MATERIALIZED (
    SELECT e.entry_id, e.paper, e.is_library_record, e.tag_ids, e.vault_ids,
           public.doi_normalize(e.paper->>'doi') AS doi,
           public.biblio_title_words(e.paper->>'title') AS words,
           public.biblio_last_names(e.paper->'authors') AS names
    FROM public.library_entries() AS e
  ),
  items AS MATERIALIZED (
    SELECT i.value->>'key' AS key,
           public.doi_normalize(i.value->>'doi') AS doi,
           public.biblio_title_words(i.value->>'title') AS words,
           public.biblio_last_names(i.value->'authors') AS names
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_items) = 'array' THEN p_items ELSE '[]'::jsonb END) AS i
    WHERE i.value->>'key' IS NOT NULL
  ),
  ranked AS (
    SELECT it.key, e.entry_id,
           row_number() OVER (
             PARTITION BY it.key
             ORDER BY (it.doi <> '' AND it.doi = e.doi) DESC,
                      cardinality(ARRAY(SELECT unnest(it.words) INTERSECT SELECT unnest(e.words)))
                        + cardinality(ARRAY(SELECT unnest(it.names) INTERSECT SELECT unnest(e.names))) DESC,
                      e.entry_id) AS n
    FROM items AS it JOIN entries AS e
      ON (it.doi <> '' AND it.doi = e.doi) OR it.words && e.words OR it.names && e.names
  ),
  chosen AS (
    SELECT r.key, r.entry_id, r.n FROM ranked AS r WHERE r.n <= LEAST(GREATEST(COALESCE(p_limit, 100), 1), 500)
  ),
  picked AS (
    SELECT DISTINCT e.* FROM entries AS e JOIN chosen AS c ON c.entry_id = e.entry_id
  )
  SELECT jsonb_build_object(
    'candidates', COALESCE((SELECT jsonb_object_agg(g.key, g.ids) FROM (
      SELECT c.key, jsonb_agg(c.entry_id ORDER BY c.n) AS ids FROM chosen AS c GROUP BY c.key) AS g), '{}'::jsonb),
    'papers', COALESCE((SELECT jsonb_agg(p.paper || jsonb_build_object('is_library_record', p.is_library_record)) FROM picked AS p), '[]'::jsonb),
    'tags', COALESCE((SELECT jsonb_object_agg(p.entry_id, to_jsonb(p.tag_ids)) FROM picked AS p), '{}'::jsonb),
    'vaults', COALESCE((SELECT jsonb_object_agg(p.entry_id, to_jsonb(p.vault_ids)) FROM picked AS p), '{}'::jsonb));
$$;

REVOKE ALL ON FUNCTION public.library_match_candidates(jsonb, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.library_match_candidates(jsonb, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.biblio_normalize(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.doi_normalize(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.biblio_title_words(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.biblio_last_name(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.biblio_last_names(jsonb) TO authenticated;
