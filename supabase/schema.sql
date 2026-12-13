-- refhub: production schema through migration 20261221000000



SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE TYPE "public"."vault_permission" AS ENUM (
    'owner',
    'editor',
    'viewer'
);


ALTER TYPE "public"."vault_permission" OWNER TO "postgres";


CREATE TYPE "public"."vault_visibility" AS ENUM (
    'private',
    'public',
    'protected'
);


ALTER TYPE "public"."vault_visibility" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."accept_inbox_item"("p_inbox_item_id" "uuid", "p_target_vault_id" "uuid", "p_tag_ids" "uuid"[]) RETURNS TABLE("vault_publication_id" "uuid", "publication_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  me uuid := auth.uid();
BEGIN
  IF me IS NULL OR NOT public.can_edit_vault(p_target_vault_id, me) THEN
    RAISE EXCEPTION 'you can''t add papers to this vault' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT a.vault_publication_id, a.publication_id
  FROM public.accept_inbox_item(p_inbox_item_id, p_target_vault_id, p_tag_ids, me) AS a;
END;
$$;


ALTER FUNCTION "public"."accept_inbox_item"("p_inbox_item_id" "uuid", "p_target_vault_id" "uuid", "p_tag_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."accept_inbox_item"("p_inbox_item_id" "uuid", "p_target_vault_id" "uuid", "p_tag_ids" "uuid"[], "p_user_id" "uuid") RETURNS TABLE("vault_publication_id" "uuid", "publication_id" "uuid")
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $_$
DECLARE
    v_item RECORD;
    v_new_pub_id uuid;
    v_new_vault_pub_id uuid;
BEGIN
    SELECT * INTO v_item FROM inbox_items
        WHERE id = p_inbox_item_id AND user_id = p_user_id
        FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'inbox item not found' USING ERRCODE = 'P0002';
    END IF;

    IF v_item.status <> 'pending' THEN
        RAISE EXCEPTION 'inbox item is not pending' USING ERRCODE = '23514';
    END IF;

    INSERT INTO publications (
        user_id, title, authors, year, journal, doi, url,
        abstract, pdf_url, publication_type, bibtex_key,
        volume, issue, pages, booktitle, chapter, edition, editor,
        howpublished, institution, number, organization, publisher,
        school, series, type, eid, isbn, issn, keywords
    )
    SELECT
        p_user_id,
        COALESCE(NULLIF(btrim(v_item.parsed_fields->>'title'), ''), NULLIF(btrim(v_item.source_ref), ''), 'Untitled'),
        CASE
            WHEN jsonb_typeof(v_item.parsed_fields->'authors') = 'array'
                THEN ARRAY(SELECT jsonb_array_elements_text(v_item.parsed_fields->'authors'))
            ELSE '{}'
        END,
        CASE
            WHEN (v_item.parsed_fields->>'year') ~ '^\d{1,4}$'
                THEN (v_item.parsed_fields->>'year')::int
            ELSE NULL
        END,
        v_item.parsed_fields->>'journal',
        v_item.parsed_fields->>'doi',
        v_item.parsed_fields->>'url',
        v_item.parsed_fields->>'abstract',
        v_item.parsed_fields->>'pdf_url',
        COALESCE(v_item.parsed_fields->>'publication_type', 'article'),
        v_item.parsed_fields->>'bibtex_key',
        v_item.parsed_fields->>'volume',
        v_item.parsed_fields->>'issue',
        v_item.parsed_fields->>'pages',
        v_item.parsed_fields->>'booktitle',
        v_item.parsed_fields->>'chapter',
        v_item.parsed_fields->>'edition',
        CASE
            WHEN jsonb_typeof(v_item.parsed_fields->'editor') = 'array'
                THEN ARRAY(SELECT jsonb_array_elements_text(v_item.parsed_fields->'editor'))
            ELSE '{}'
        END,
        v_item.parsed_fields->>'howpublished',
        v_item.parsed_fields->>'institution',
        v_item.parsed_fields->>'number',
        v_item.parsed_fields->>'organization',
        v_item.parsed_fields->>'publisher',
        v_item.parsed_fields->>'school',
        v_item.parsed_fields->>'series',
        v_item.parsed_fields->>'type',
        v_item.parsed_fields->>'eid',
        v_item.parsed_fields->>'isbn',
        v_item.parsed_fields->>'issn',
        CASE
            WHEN jsonb_typeof(v_item.parsed_fields->'keywords') = 'array'
                THEN ARRAY(SELECT jsonb_array_elements_text(v_item.parsed_fields->'keywords'))
            ELSE '{}'
        END
    RETURNING id INTO v_new_pub_id;

    v_new_vault_pub_id := copy_publication_to_vault(v_new_pub_id, p_target_vault_id, p_user_id);

    IF p_tag_ids IS NOT NULL AND cardinality(p_tag_ids) > 0 THEN
        INSERT INTO publication_tags (vault_publication_id, publication_id, tag_id)
        SELECT v_new_vault_pub_id, NULL, t.id
        FROM tags t
        WHERE t.id = ANY(p_tag_ids)
            AND (t.vault_id = p_target_vault_id OR (t.vault_id IS NULL AND t.user_id = p_user_id));
    END IF;

    UPDATE inbox_items
        SET status = 'accepted', filed_publication_id = v_new_pub_id
        WHERE id = p_inbox_item_id;

    UPDATE vaults SET updated_at = now() WHERE id = p_target_vault_id;

    RETURN QUERY SELECT v_new_vault_pub_id, v_new_pub_id;
END;
$_$;


ALTER FUNCTION "public"."accept_inbox_item"("p_inbox_item_id" "uuid", "p_target_vault_id" "uuid", "p_tag_ids" "uuid"[], "p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."biblio_last_name"("author" "text") RETURNS "text"
    LANGUAGE "plpgsql" IMMUTABLE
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


ALTER FUNCTION "public"."biblio_last_name"("author" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."biblio_last_names"("authors" "jsonb") RETURNS "text"[]
    LANGUAGE "sql" IMMUTABLE
    AS $$
  SELECT COALESCE(array_agg(DISTINCT n), '{}')
  FROM (SELECT public.biblio_last_name(a) AS n
        FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(authors) = 'array' THEN authors ELSE '[]'::jsonb END) AS a) AS names
  WHERE n <> '';
$$;


ALTER FUNCTION "public"."biblio_last_names"("authors" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."biblio_normalize"("value" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    AS $$
  SELECT btrim(regexp_replace(
    translate(lower(replace(replace(
      regexp_replace(regexp_replace(COALESCE(value, ''), '\\[a-zA-Z]+', '', 'g'), '\\[^a-zA-Z\s]', '', 'g'),
      '{', ''), '}', '')),
      'àáâãäåāăąçćčďèéêëēėęěìíîïīįłñńňòóôõöōőřśšşťùúûüūůűųýÿźżž',
      'aaaaaaaaacccdeeeeeeeeiiiiiilnnnoooooooorsssstuuuuuuuuyyzzz'),
    '[^a-z0-9]+', ' ', 'g'));
$$;


ALTER FUNCTION "public"."biblio_normalize"("value" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."biblio_title_words"("title" "text") RETURNS "text"[]
    LANGUAGE "sql" IMMUTABLE
    AS $$
  SELECT COALESCE(array_agg(DISTINCT w), '{}')
  FROM unnest(string_to_array(public.biblio_normalize(title), ' ')) AS w
  WHERE length(w) >= 4
    AND w <> ALL (ARRAY['with', 'from', 'that', 'this', 'into', 'over', 'using', 'based', 'towards', 'toward',
                        'their', 'these', 'those', 'what', 'when', 'where', 'which', 'while', 'about', 'through',
                        'between', 'than', 'they', 'them', 'have', 'does']);
$$;


ALTER FUNCTION "public"."biblio_title_words"("title" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."broadcast_vault_paper_change"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  vault_ids uuid[];
  vault_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'publication_tags' THEN
    vault_ids := ARRAY(
      SELECT vp.vault_id FROM public.vault_publications AS vp
      WHERE vp.id IN (NEW.vault_publication_id, OLD.vault_publication_id)
      UNION
      SELECT vp.vault_id FROM public.vault_publications AS vp
      WHERE vp.original_publication_id IN (NEW.publication_id, OLD.publication_id));
  ELSE
    vault_ids := ARRAY(
      SELECT DISTINCT vp.vault_id FROM public.vault_publications AS vp
      WHERE vp.id IN (NEW.publication_id, NEW.related_publication_id, OLD.publication_id, OLD.related_publication_id));
  END IF;

  FOREACH vault_id IN ARRAY vault_ids LOOP
    BEGIN
      PERFORM realtime.broadcast_changes('vault:' || vault_id::text, TG_OP, TG_OP, TG_TABLE_NAME, TG_TABLE_SCHEMA, NEW, OLD);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'broadcast to vault % failed: %', vault_id, SQLERRM;
    END;
  END LOOP;
  RETURN NULL;
END;
$$;


ALTER FUNCTION "public"."broadcast_vault_paper_change"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_edit_vault"("p_vault_id" "uuid", "p_user_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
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


ALTER FUNCTION "public"."can_edit_vault"("p_vault_id" "uuid", "p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."clear_approved_request_for_removed_share"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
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


ALTER FUNCTION "public"."clear_approved_request_for_removed_share"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."codex_keyword_topics"("p_keywords" "text"[]) RETURNS "text"[]
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    SET "search_path" TO ''
    AS $$
  SELECT COALESCE(array_agg(DISTINCT btrim(regexp_replace(replace(lower(k), '-', ' '), '\s+', ' ', 'g'))), '{}')
  FROM unnest(p_keywords) AS k;
$$;


ALTER FUNCTION "public"."codex_keyword_topics"("p_keywords" "text"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."codex_public_papers_mentioning"("p_topic" "text") RETURNS SETOF "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT vp.id
  FROM public.vault_publications AS vp
  JOIN public.vaults AS v ON v.id = vp.vault_id
  WHERE v.visibility = 'public' AND public.codex_keyword_topics(vp.keywords) @> ARRAY[p_topic]
  UNION
  SELECT vp.id
  FROM public.vault_publications AS vp
  JOIN public.vaults AS v ON v.id = vp.vault_id
  WHERE v.visibility = 'public' AND strpos(lower(vp.notes), p_topic) > 0;
$$;


ALTER FUNCTION "public"."codex_public_papers_mentioning"("p_topic" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."codex_topic_matches"("p_topic" "text") RETURNS TABLE("id" "uuid", "paper" "jsonb", "vault_id" "uuid", "tag_ids" "uuid"[], "signals" "jsonb", "direct" boolean, "citations" integer)
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
DECLARE
  topic text := public.normalize_topic(p_topic);
  vault_ids uuid[];
  public_ids uuid[];
  topic_tag_ids uuid[];
  candidate_ids uuid[];
  paper_ids uuid[];
BEGIN
  IF topic = '' THEN RETURN; END IF;

  -- As get_codex_topic(): the papers mentioning the topic, and the public papers related to them.
  vault_ids := ARRAY(SELECT v.id FROM public.vaults AS v WHERE v.visibility = 'public');
  public_ids := ARRAY(SELECT vp.id FROM public.vault_publications AS vp WHERE vp.vault_id = ANY (vault_ids));
  topic_tag_ids := ARRAY(SELECT t.id FROM public.tags AS t WHERE public.normalize_topic(t.name) = topic);
  candidate_ids := ARRAY(
    SELECT m.id FROM public.codex_public_papers_mentioning(topic) AS m(id)
    UNION
    SELECT pt.vault_publication_id FROM public.tag_links_for_papers(public_ids, '{}') AS pt
    WHERE pt.tag_id = ANY (topic_tag_ids));
  paper_ids := ARRAY(
    SELECT unnest(candidate_ids)
    UNION
    SELECT vp.id
    FROM public.relations_for_papers(candidate_ids) AS r
    JOIN public.vault_publications AS vp
      ON vp.id = CASE WHEN r.publication_id = ANY (candidate_ids) THEN r.related_publication_id ELSE r.publication_id END
    WHERE vp.vault_id = ANY (vault_ids));

  RETURN QUERY
  WITH papers AS MATERIALIZED (
    SELECT vp.id, vp.vault_id, vp.keywords, vp.notes,
           to_jsonb(vp) || jsonb_build_object('reading_state', 'unread', 'important', false) AS paper
    FROM public.vault_publications AS vp
    WHERE vp.id = ANY (paper_ids)
  ),
  links AS MATERIALIZED (
    SELECT pt.id AS link_id, pt.vault_publication_id AS paper_id, pt.tag_id, t.name
    FROM public.tag_links_for_papers(paper_ids, '{}') AS pt
    JOIN public.tags AS t ON t.id = pt.tag_id
  ),
  -- Grouped once per paper, not looked up per paper: a topic has hundreds of papers and
  -- thousands of tag links and relations.
  tag_ids AS (
    SELECT l.paper_id, array_agg(l.tag_id ORDER BY l.link_id) AS ids FROM links AS l GROUP BY l.paper_id
  ),
  tag_signals AS (
    SELECT l.paper_id, jsonb_agg(jsonb_build_object('type', 'tag', 'value', l.name) ORDER BY l.link_id) AS signals
    FROM links AS l WHERE public.normalize_topic(l.name) = topic GROUP BY l.paper_id
  ),
  keyword_signals AS (
    SELECT p.id AS paper_id, jsonb_agg(jsonb_build_object('type', 'keyword', 'value', k.word) ORDER BY k.n) AS signals
    FROM papers AS p, unnest(p.keywords) WITH ORDINALITY AS k(word, n)
    WHERE public.normalize_topic(k.word) = topic GROUP BY p.id
  ),
  direct_signals AS MATERIALIZED (
    SELECT p.id,
           COALESCE(ts.signals, '[]'::jsonb) || COALESCE(ks.signals, '[]'::jsonb)
           -- The page shows "mentioned in notes", not the notes: no snippet.
           || CASE WHEN COALESCE(p.notes, '') <> '' AND strpos(lower(p.notes), topic) > 0
                   THEN jsonb_build_array(jsonb_build_object('type', 'notes', 'snippet', '')) ELSE '[]'::jsonb END AS signals
    FROM papers AS p
    LEFT JOIN tag_signals AS ts ON ts.paper_id = p.id
    LEFT JOIN keyword_signals AS ks ON ks.paper_id = p.id
  ),
  directs AS MATERIALIZED (
    SELECT d.id FROM direct_signals AS d WHERE jsonb_array_length(d.signals) > 0
  ),
  relations AS MATERIALIZED (
    SELECT r.id, r.publication_id, r.related_publication_id
    FROM public.relations_for_papers(candidate_ids) AS r
    WHERE r.publication_id = ANY (paper_ids) AND r.related_publication_id = ANY (paper_ids)
  ),
  -- A related paper's citations: each direct match it's related to, once, by first relation.
  edges AS MATERIALIZED (
    SELECT e.via, e.other, min(e.relation_id::text) AS first_relation
    FROM (
      SELECT r.id AS relation_id, r.publication_id AS via, r.related_publication_id AS other FROM relations AS r
      UNION ALL
      SELECT r.id, r.related_publication_id, r.publication_id FROM relations AS r
    ) AS e
    JOIN directs AS d ON d.id = e.via
    LEFT JOIN directs AS o ON o.id = e.other
    WHERE o.id IS NULL
    GROUP BY e.via, e.other
  ),
  citation_signals AS (
    SELECT e.other AS paper_id,
           jsonb_agg(jsonb_build_object('type', 'citation', 'viaPublicationId', e.via) ORDER BY e.first_relation, e.via) AS signals
    FROM edges AS e GROUP BY e.other
  ),
  citation_counts AS (
    SELECT e.via AS paper_id, count(*)::integer AS n FROM edges AS e GROUP BY e.via
  )
  SELECT p.id, p.paper, p.vault_id,
         COALESCE(ti.ids, '{}'),
         CASE WHEN d.id IS NOT NULL THEN ds.signals ELSE cs.signals END,
         d.id IS NOT NULL,
         CASE WHEN d.id IS NOT NULL THEN COALESCE(cc.n, 0) ELSE 0 END
  FROM papers AS p
  JOIN direct_signals AS ds ON ds.id = p.id
  LEFT JOIN directs AS d ON d.id = p.id
  LEFT JOIN tag_ids AS ti ON ti.paper_id = p.id
  LEFT JOIN citation_signals AS cs ON cs.paper_id = p.id
  LEFT JOIN citation_counts AS cc ON cc.paper_id = p.id
  WHERE d.id IS NOT NULL OR cs.paper_id IS NOT NULL;
END;
$$;


ALTER FUNCTION "public"."codex_topic_matches"("p_topic" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."copy_publication_to_vault"("pub_id" "uuid", "target_vault_id" "uuid", "user_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
DECLARE
    new_pub_id UUID;
    pub_record publications%ROWTYPE;
    source_record vault_publications%ROWTYPE;
BEGIN
    -- Get the canonical publication row.
    SELECT * INTO pub_record FROM publications WHERE id = pub_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Publication not found';
    END IF;

    -- Standard bibliographic metadata is mostly static/canonical. When the
    -- canonical row is sparse, use the richest accessible vault instance for the
    -- same original publication as a fallback. Vault-local fields (notes, tags,
    -- and vault membership) intentionally do not get merged here.
    SELECT * INTO source_record
    FROM vault_publications
    WHERE original_publication_id = pub_id
    ORDER BY
        (
            (CASE WHEN title IS NOT NULL AND btrim(title) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN authors IS NOT NULL AND cardinality(authors) > 0 THEN 1 ELSE 0 END) +
            (CASE WHEN year IS NOT NULL THEN 1 ELSE 0 END) +
            (CASE WHEN journal IS NOT NULL AND btrim(journal) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN volume IS NOT NULL AND btrim(volume) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN issue IS NOT NULL AND btrim(issue) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN pages IS NOT NULL AND btrim(pages) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN doi IS NOT NULL AND btrim(doi) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN url IS NOT NULL AND btrim(url) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN abstract IS NOT NULL AND btrim(abstract) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN pdf_url IS NOT NULL AND btrim(pdf_url) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN bibtex_key IS NOT NULL AND btrim(bibtex_key) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN publication_type IS NOT NULL AND btrim(publication_type) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN booktitle IS NOT NULL AND btrim(booktitle) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN chapter IS NOT NULL AND btrim(chapter) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN edition IS NOT NULL AND btrim(edition) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN editor IS NOT NULL AND cardinality(editor) > 0 THEN 1 ELSE 0 END) +
            (CASE WHEN howpublished IS NOT NULL AND btrim(howpublished) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN institution IS NOT NULL AND btrim(institution) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN number IS NOT NULL AND btrim(number) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN organization IS NOT NULL AND btrim(organization) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN publisher IS NOT NULL AND btrim(publisher) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN school IS NOT NULL AND btrim(school) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN series IS NOT NULL AND btrim(series) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN type IS NOT NULL AND btrim(type) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN eid IS NOT NULL AND btrim(eid) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN isbn IS NOT NULL AND btrim(isbn) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN issn IS NOT NULL AND btrim(issn) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN keywords IS NOT NULL AND cardinality(keywords) > 0 THEN 1 ELSE 0 END)
        ) DESC,
        updated_at DESC NULLS LAST,
        created_at DESC NULLS LAST
    LIMIT 1;

    -- Insert a copy into vault_publications using canonical values first, then
    -- best-available instance metadata. Notes are vault-local, so new vault
    -- copies start with null notes instead of inheriting another vault's notes.
    INSERT INTO vault_publications (
        vault_id, original_publication_id, title, authors, year, journal, volume, issue,
        pages, doi, url, abstract, pdf_url, bibtex_key, publication_type, notes,
        booktitle, chapter, edition, editor, howpublished, institution, number,
        organization, publisher, school, series, type, eid, isbn, issn, keywords,
        created_by, version
    )
    VALUES (
        target_vault_id, pub_id,
        COALESCE(NULLIF(pub_record.title, ''), NULLIF(source_record.title, '')),
        COALESCE(NULLIF(pub_record.authors, '{}'::text[]), NULLIF(source_record.authors, '{}'::text[]), '{}'::text[]),
        COALESCE(pub_record.year, source_record.year),
        COALESCE(NULLIF(pub_record.journal, ''), NULLIF(source_record.journal, '')),
        COALESCE(NULLIF(pub_record.volume, ''), NULLIF(source_record.volume, '')),
        COALESCE(NULLIF(pub_record.issue, ''), NULLIF(source_record.issue, '')),
        COALESCE(NULLIF(pub_record.pages, ''), NULLIF(source_record.pages, '')),
        COALESCE(NULLIF(pub_record.doi, ''), NULLIF(source_record.doi, '')),
        COALESCE(NULLIF(pub_record.url, ''), NULLIF(source_record.url, '')),
        COALESCE(NULLIF(pub_record.abstract, ''), NULLIF(source_record.abstract, '')),
        COALESCE(NULLIF(pub_record.pdf_url, ''), NULLIF(source_record.pdf_url, '')),
        COALESCE(NULLIF(pub_record.bibtex_key, ''), NULLIF(source_record.bibtex_key, '')),
        COALESCE(NULLIF(pub_record.publication_type, ''), NULLIF(source_record.publication_type, ''), 'article'),
        NULL,
        COALESCE(NULLIF(pub_record.booktitle, ''), NULLIF(source_record.booktitle, '')),
        COALESCE(NULLIF(pub_record.chapter, ''), NULLIF(source_record.chapter, '')),
        COALESCE(NULLIF(pub_record.edition, ''), NULLIF(source_record.edition, '')),
        COALESCE(NULLIF(pub_record.editor, '{}'::text[]), NULLIF(source_record.editor, '{}'::text[]), '{}'::text[]),
        COALESCE(NULLIF(pub_record.howpublished, ''), NULLIF(source_record.howpublished, '')),
        COALESCE(NULLIF(pub_record.institution, ''), NULLIF(source_record.institution, '')),
        COALESCE(NULLIF(pub_record.number, ''), NULLIF(source_record.number, '')),
        COALESCE(NULLIF(pub_record.organization, ''), NULLIF(source_record.organization, '')),
        COALESCE(NULLIF(pub_record.publisher, ''), NULLIF(source_record.publisher, '')),
        COALESCE(NULLIF(pub_record.school, ''), NULLIF(source_record.school, '')),
        COALESCE(NULLIF(pub_record.series, ''), NULLIF(source_record.series, '')),
        COALESCE(NULLIF(pub_record.type, ''), NULLIF(source_record.type, '')),
        COALESCE(NULLIF(pub_record.eid, ''), NULLIF(source_record.eid, '')),
        COALESCE(NULLIF(pub_record.isbn, ''), NULLIF(source_record.isbn, '')),
        COALESCE(NULLIF(pub_record.issn, ''), NULLIF(source_record.issn, '')),
        COALESCE(NULLIF(pub_record.keywords, '{}'::text[]), NULLIF(source_record.keywords, '{}'::text[]), '{}'::text[]),
        user_id, 1
    )
    RETURNING id INTO new_pub_id;

    RETURN new_pub_id;
END;
$$;


ALTER FUNCTION "public"."copy_publication_to_vault"("pub_id" "uuid", "target_vault_id" "uuid", "user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_user_profile"("p_user_id" "uuid", "p_email" "text", "p_display_name" "text") RETURNS TABLE("id" "uuid", "user_id" "uuid", "display_name" "text", "email" "text", "avatar_url" "text", "username" "text", "bio" "text", "github_url" "text", "linkedin_url" "text", "bluesky_url" "text", "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "is_setup" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF "auth"."uid"() IS NOT NULL AND "auth"."uid"() <> p_user_id THEN
    RAISE EXCEPTION 'Cannot create a profile for another user';
  END IF;

  INSERT INTO public.profiles (
    user_id, email, display_name, username, bio, avatar_url,
    github_url, linkedin_url, bluesky_url, is_setup
  ) VALUES (
    p_user_id, p_email, p_display_name, null, null, null,
    null, null, null, false
  )
  ON CONFLICT ON CONSTRAINT "profiles_user_id_key" DO NOTHING;

  RETURN QUERY
  SELECT * FROM public.profiles p
  WHERE p.user_id = p_user_id;
END;
$$;


ALTER FUNCTION "public"."create_user_profile"("p_user_id" "uuid", "p_email" "text", "p_display_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_vault_publication"("p_vault_id" "uuid", "p_data" "jsonb", "p_tag_ids" "uuid"[] DEFAULT '{}'::"uuid"[]) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  RETURN public.create_vault_publication_as(p_vault_id, p_data, p_tag_ids, auth.uid());
END;
$$;


ALTER FUNCTION "public"."create_vault_publication"("p_vault_id" "uuid", "p_data" "jsonb", "p_tag_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_vault_publication_as"("p_vault_id" "uuid", "p_data" "jsonb", "p_tag_ids" "uuid"[], "p_actor_user_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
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
$_$;


ALTER FUNCTION "public"."create_vault_publication_as"("p_vault_id" "uuid", "p_data" "jsonb", "p_tag_ids" "uuid"[], "p_actor_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_user"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  user_id_to_delete UUID;
BEGIN
  -- Get the current user's ID
  user_id_to_delete := auth.uid();
  
  IF user_id_to_delete IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Delete all user data in order (respecting foreign key constraints)
  DELETE FROM public.publication_tags 
  WHERE publication_id IN (
    SELECT id FROM public.publications WHERE user_id = user_id_to_delete
  );
  
  DELETE FROM public.publication_relations 
  WHERE publication_id IN (
    SELECT id FROM public.publications WHERE user_id = user_id_to_delete
  ) OR related_publication_id IN (
    SELECT id FROM public.publications WHERE user_id = user_id_to_delete
  );
  
  DELETE FROM public.publications WHERE user_id = user_id_to_delete;
  
  DELETE FROM public.vault_shares WHERE shared_by = user_id_to_delete;
  DELETE FROM public.vault_favorites WHERE user_id = user_id_to_delete;
  DELETE FROM public.vault_forks WHERE forked_by = user_id_to_delete;
  DELETE FROM public.tags WHERE user_id = user_id_to_delete;
  DELETE FROM public.vaults WHERE user_id = user_id_to_delete;
  DELETE FROM public.profiles WHERE user_id = user_id_to_delete;
  
  -- Delete the auth user (requires auth schema access)
  DELETE FROM auth.users WHERE id = user_id_to_delete;
  
END;
$$;


ALTER FUNCTION "public"."delete_user"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."delete_user"() IS 'Allows a user to delete their own account and all associated data';



CREATE OR REPLACE FUNCTION "public"."delete_vault"("p_vault_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_owner_id uuid;
  v_fork_count integer;
BEGIN
  SELECT "user_id" INTO v_owner_id FROM "vaults" WHERE "id" = p_vault_id;
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'vault not found';
  END IF;
  IF v_owner_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'only the vault owner can delete this vault';
  END IF;

  SELECT count(*) INTO v_fork_count FROM "vault_forks" WHERE "original_vault_id" = p_vault_id;
  IF v_fork_count > 0 THEN
    RAISE EXCEPTION 'vault has % fork(s) and cannot be deleted', v_fork_count;
  END IF;

  DELETE FROM "vaults" WHERE "id" = p_vault_id;
END;
$$;


ALTER FUNCTION "public"."delete_vault"("p_vault_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."detach_vault_publication"("p_vault_publication_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  me uuid := auth.uid();
  copy public.vault_publications;
  new_id uuid;
  result jsonb;
BEGIN
  SELECT vp.* INTO copy FROM public.vault_publications AS vp WHERE vp.id = p_vault_publication_id;
  -- One answer for a paper that doesn't exist, one the caller can't detach, and one that isn't synced.
  IF me IS NULL OR copy.id IS NULL
     OR NOT (public.vault_publication_sync_source(p_vault_publication_id)->>'synced')::boolean
     OR EXISTS (SELECT 1 FROM public.vaults AS v WHERE v.id = copy.vault_id AND v.archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'this paper can''t be detached' USING ERRCODE = '42501';
  END IF;

  -- Its own library record, with the copy's bibliographic fields as they are now.
  INSERT INTO public.publications (
    user_id, title, authors, year, journal, volume, issue, pages, doi, url, abstract, pdf_url, bibtex_key,
    publication_type, booktitle, chapter, edition, editor, howpublished, institution, number, organization,
    publisher, school, series, type, eid, isbn, issn, keywords)
  VALUES (
    me, copy.title, COALESCE(copy.authors, '{}'), copy.year, copy.journal, copy.volume, copy.issue, copy.pages,
    copy.doi, copy.url, copy.abstract, copy.pdf_url, copy.bibtex_key, copy.publication_type, copy.booktitle,
    copy.chapter, copy.edition, copy.editor, copy.howpublished, copy.institution, copy.number,
    copy.organization, copy.publisher, copy.school, copy.series, copy.type, copy.eid, copy.isbn, copy.issn,
    copy.keywords)
  RETURNING id INTO new_id;

  -- A PDF you stored on the shared paper's record, onto the copy, unless it has its own.
  INSERT INTO public.publication_pdf_assets (user_id, vault_publication_id, storage_provider, source_pdf_url, stored_pdf_url, stored_file_id, status, error_message)
  SELECT me, copy.id, a.storage_provider, a.source_pdf_url, a.stored_pdf_url, a.stored_file_id, a.status, a.error_message
  FROM public.publication_pdf_assets AS a
  WHERE a.user_id = me AND a.publication_id = copy.original_publication_id AND a.vault_publication_id IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.publication_pdf_assets AS b
                    WHERE b.vault_publication_id = copy.id AND b.storage_provider = a.storage_provider);

  UPDATE public.vault_publications SET original_publication_id = new_id, detached_at = now()
  WHERE id = copy.id;

  SELECT to_jsonb(vp) INTO result FROM public.vault_publications AS vp WHERE vp.id = copy.id;
  RETURN result;
END;
$$;


ALTER FUNCTION "public"."detach_vault_publication"("p_vault_publication_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."doi_normalize"("doi" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    AS $$
  SELECT lower(btrim(regexp_replace(regexp_replace(btrim(COALESCE(doi, '')), '^https?://(dx\.|www\.)?doi\.org/', '', 'i'), '^doi:\s*', '', 'i')));
$$;


ALTER FUNCTION "public"."doi_normalize"("doi" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."editable_vault_ids"() RETURNS "uuid"[]
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT COALESCE(array_agg(DISTINCT v.id), '{}')
  FROM public.vaults AS v
  LEFT JOIN public.vault_shares AS s ON s.vault_id = v.id AND s.shared_with_user_id = auth.uid()
  WHERE v.archived_at IS NULL
    AND (v.user_id = auth.uid() OR (s.shared_with_user_id IS NOT NULL AND s.role <> 'viewer'));
$$;


ALTER FUNCTION "public"."editable_vault_ids"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."enforce_forked_vaults_public"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.vault_forks vf
    WHERE vf.forked_vault_id = NEW.id
  ) AND NEW.visibility <> 'public' THEN
    RAISE EXCEPTION 'forked vaults must remain public';
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."enforce_forked_vaults_public"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."enforce_vault_archive_immutability"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  IF OLD."archived_at" IS NOT NULL THEN
    RAISE EXCEPTION 'vault % is archived and cannot be modified', OLD."id";
  END IF;

  IF NEW."archived_at" IS NOT NULL THEN
    -- Note: updated_at is deliberately excluded because update_vaults_updated_at trigger unconditionally bumps it on every UPDATE
    IF NEW."name" IS DISTINCT FROM OLD."name"
      OR NEW."description" IS DISTINCT FROM OLD."description"
      OR NEW."color" IS DISTINCT FROM OLD."color"
      OR NEW."public_slug" IS DISTINCT FROM OLD."public_slug"
      OR NEW."category" IS DISTINCT FROM OLD."category"
      OR NEW."abstract" IS DISTINCT FROM OLD."abstract"
      OR NEW."visibility" IS DISTINCT FROM OLD."visibility"
      OR NEW."user_id" IS DISTINCT FROM OLD."user_id"
    THEN
      RAISE EXCEPTION 'archiving a vault cannot be combined with other changes';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."enforce_vault_archive_immutability"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."enforce_vault_section_owner_only"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
  v_owner_id uuid;
BEGIN
  IF NEW.section_id IS DISTINCT FROM OLD.section_id
    OR NEW.section_position IS DISTINCT FROM OLD.section_position
    OR NEW.featured IS DISTINCT FROM OLD.featured
    OR NEW.featured_note IS DISTINCT FROM OLD.featured_note
  THEN
    IF current_user <> 'service_role' THEN
      SELECT user_id INTO v_owner_id FROM public.vaults WHERE id = OLD.vault_id;
      IF v_owner_id IS DISTINCT FROM (select auth.uid()) THEN
        RAISE EXCEPTION 'only the vault owner can change section/featured state';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."enforce_vault_section_owner_only"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fill_display_fields"("base" "jsonb", "others" "jsonb"[]) RETURNS "jsonb"
    LANGUAGE "plpgsql" IMMUTABLE
    AS $$
DECLARE
  f text;
  o jsonb;
  v jsonb;
  patch jsonb := '{}';
BEGIN
  IF others IS NULL OR cardinality(others) = 0 THEN RETURN base; END IF;
  FOREACH f IN ARRAY ARRAY['title', 'authors', 'year', 'journal', 'volume', 'issue', 'pages', 'doi',
      'url', 'abstract', 'pdf_url', 'bibtex_key', 'publication_type', 'booktitle', 'chapter', 'edition',
      'editor', 'howpublished', 'institution', 'number', 'organization', 'publisher', 'school', 'series',
      'type', 'eid', 'isbn', 'issn', 'keywords'] LOOP
    v := base->f;
    CONTINUE WHEN NOT (v IS NULL OR jsonb_typeof(v) = 'null'
                       OR (jsonb_typeof(v) = 'string' AND btrim(v #>> '{}') = '')
                       OR (jsonb_typeof(v) = 'array' AND jsonb_array_length(v) = 0));
    FOREACH o IN ARRAY others LOOP
      v := o->f;
      IF NOT (v IS NULL OR jsonb_typeof(v) = 'null'
              OR (jsonb_typeof(v) = 'string' AND btrim(v #>> '{}') = '')
              OR (jsonb_typeof(v) = 'array' AND jsonb_array_length(v) = 0)) THEN
        patch := patch || jsonb_build_object(f, v);
        EXIT;
      END IF;
    END LOOP;
  END LOOP;
  RETURN base || patch;
END;
$$;


ALTER FUNCTION "public"."fill_display_fields"("base" "jsonb", "others" "jsonb"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."find_profile_by_email"("p_email" "text") RETURNS TABLE("user_id" "uuid", "display_name" "text", "username" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT p.user_id, p.display_name, p.username
  FROM auth.users AS u
  JOIN public.profiles AS p ON p.user_id = u.id
  WHERE (SELECT auth.uid()) IS NOT NULL
    AND lower(u.email) = lower(btrim(p_email))
  LIMIT 1;
$$;


ALTER FUNCTION "public"."find_profile_by_email"("p_email" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_codex_topic_summary"("p_topic" "text") RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  WITH m AS MATERIALIZED (SELECT * FROM public.codex_topic_matches(p_topic)),
  matched_vaults AS MATERIALIZED (
    SELECT v.* FROM public.vaults AS v WHERE v.id IN (SELECT m.vault_id FROM m)
  ),
  co_topics AS (
    SELECT c.name, count(*) AS n
    FROM m,
    LATERAL (
      SELECT public.normalize_topic(k) AS name
      FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(m.paper->'keywords') = 'array' THEN m.paper->'keywords' ELSE '[]'::jsonb END) AS k
      UNION
      SELECT public.normalize_topic(t.name) FROM public.tags AS t WHERE t.id = ANY (m.tag_ids)
      UNION
      SELECT public.normalize_topic(s->>'value') FROM jsonb_array_elements(m.signals) AS s WHERE s->>'type' IN ('tag', 'keyword')
    ) AS c
    WHERE m.direct AND c.name IS NOT NULL AND c.name <> public.normalize_topic(p_topic)
    GROUP BY c.name
  )
  SELECT jsonb_build_object(
    'direct_total', (SELECT count(*) FROM m WHERE m.direct),
    'related_total', (SELECT count(*) FROM m WHERE NOT m.direct),
    'new_in_30_days', (SELECT count(*) FROM m WHERE m.direct AND (m.paper->>'created_at')::timestamptz >= now() - interval '30 days'),
    'related_topics', COALESCE((SELECT jsonb_agg(c.name ORDER BY c.n DESC, c.name COLLATE "und-x-icu") FROM co_topics AS c), '[]'::jsonb),
    'vaults', COALESCE((SELECT jsonb_agg(to_jsonb(v) ORDER BY v.id) FROM matched_vaults AS v), '[]'::jsonb),
    'popularity', COALESCE((SELECT jsonb_object_agg(v.id, jsonb_build_object(
        'favorites', (SELECT count(*) FROM public.vault_favorites AS f WHERE f.vault_id = v.id),
        'forks', (SELECT count(*) FROM public.vault_forks AS f WHERE f.original_vault_id = v.id))) FROM matched_vaults AS v), '{}'::jsonb),
    'curators', COALESCE((SELECT jsonb_object_agg(p.user_id, jsonb_build_object('display_name', p.display_name, 'username', p.username))
        FROM public.profiles AS p
        WHERE p.user_id IN (SELECT v.user_id FROM matched_vaults AS v WHERE v.id IN (SELECT m.vault_id FROM m WHERE m.direct))), '{}'::jsonb));
$$;


ALTER FUNCTION "public"."get_codex_topic_summary"("p_topic" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_codex_topics"("p_query" "text" DEFAULT NULL::"text", "p_limit" integer DEFAULT 12) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
DECLARE
  q text := NULLIF(lower(p_query), '');
  -- The query's longest word. A topic containing the query contains it too, and so does the
  -- keyword or tag name it came from, since normalizing only changes hyphens and whitespace. Most
  -- keywords fail this cheap test, so only the rest need normalizing.
  needle text := '';
  vault_ids uuid[];
  paper_ids uuid[];
  result jsonb;
BEGIN
  IF q IS NOT NULL THEN
    needle := COALESCE((SELECT w FROM regexp_split_to_table(q, '[\s-]+') AS w ORDER BY length(w) DESC LIMIT 1), '');
  END IF;
  vault_ids := ARRAY(SELECT v.id FROM public.vaults AS v WHERE v.visibility = 'public');
  paper_ids := ARRAY(SELECT vp.id FROM public.vault_publications AS vp WHERE vp.vault_id = ANY (vault_ids));

  WITH links AS (
    SELECT pt.vault_publication_id AS paper_id, pt.tag_id FROM public.tag_links_for_papers(paper_ids, '{}') AS pt
  ),
  keyword_mentions AS (
    SELECT vp.id AS paper_id, k AS keyword
    FROM public.vault_publications AS vp, unnest(vp.keywords) AS k
    WHERE vp.id = ANY (paper_ids) AND strpos(lower(k), needle) > 0
  ),
  -- Each distinct keyword and tag name is normalized and matched once, not once per paper.
  -- MATERIALIZED keeps Postgres from pushing the query's filter below the DISTINCT, which made it
  -- normalize every mention again.
  distinct_keywords AS MATERIALIZED (
    SELECT DISTINCT km.keyword FROM keyword_mentions AS km
  ),
  keyword_topics AS (
    SELECT n.keyword, n.topic
    FROM (SELECT d.keyword, btrim(regexp_replace(replace(lower(d.keyword), '-', ' '), '\s+', ' ', 'g')) AS topic
          FROM distinct_keywords AS d) AS n
    WHERE n.topic <> '' AND (q IS NULL OR strpos(n.topic, q) > 0)
  ),
  tag_topics AS (
    SELECT n.id, n.topic
    FROM (SELECT t.id, btrim(regexp_replace(replace(lower(t.name), '-', ' '), '\s+', ' ', 'g')) AS topic
          FROM public.tags AS t
          WHERE t.id = ANY (ARRAY(SELECT DISTINCT l.tag_id FROM links AS l)) AND strpos(lower(t.name), needle) > 0) AS n
    WHERE n.topic <> '' AND (q IS NULL OR strpos(n.topic, q) > 0)
  ),
  -- Distinct (paper, topic) pairs, so counting them counts papers.
  mentions AS (
    SELECT km.paper_id, kt.topic FROM keyword_mentions AS km JOIN keyword_topics AS kt ON kt.keyword = km.keyword
    UNION
    SELECT l.paper_id, tt.topic FROM links AS l JOIN tag_topics AS tt ON tt.id = l.tag_id
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object('topic', c.topic, 'papers', c.papers) ORDER BY c.papers DESC, c.topic), '[]'::jsonb)
    INTO result
  FROM (
    SELECT m.topic, count(*) AS papers
    FROM mentions AS m
    GROUP BY m.topic
    ORDER BY papers DESC, m.topic
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 12), 1), 100)
  ) AS c;
  RETURN result;
END;
$$;


ALTER FUNCTION "public"."get_codex_topics"("p_query" "text", "p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_codex_vaults"("p_search" "text" DEFAULT NULL::"text", "p_category" "text" DEFAULT NULL::"text", "p_limit" integer DEFAULT 36, "p_after_updated_at" timestamp with time zone DEFAULT NULL::timestamp with time zone, "p_after_id" "uuid" DEFAULT NULL::"uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
DECLARE
  q text := NULLIF(lower(p_search), '');
  page_size integer := LEAST(GREATEST(COALESCE(p_limit, 36), 1), 200);
  total bigint;
  page_ids uuid[];
  has_more boolean;
  last_updated_at timestamptz;
  result jsonb;
BEGIN
  WITH matched AS (
    SELECT v.id, v.updated_at
    FROM public.vaults AS v
    WHERE v.visibility = 'public'
      AND (p_category IS NULL OR v.category = p_category)
      AND (q IS NULL
           OR strpos(lower(v.name), q) > 0
           OR strpos(lower(COALESCE(v.description, '')), q) > 0
           OR strpos(lower(COALESCE(v.abstract, '')), q) > 0
           OR strpos(lower(COALESCE(v.category, '')), q) > 0)
  )
  SELECT (SELECT count(*) FROM matched),
         ARRAY(SELECT m.id FROM matched AS m
               WHERE p_after_updated_at IS NULL OR (m.updated_at, m.id) < (p_after_updated_at, p_after_id)
               ORDER BY m.updated_at DESC, m.id DESC
               LIMIT page_size + 1)
    INTO total, page_ids;

  has_more := cardinality(page_ids) > page_size;
  IF has_more THEN
    page_ids := page_ids[1:page_size];
    SELECT v.updated_at INTO last_updated_at FROM public.vaults AS v WHERE v.id = page_ids[page_size];
  END IF;

  SELECT jsonb_build_object(
    'vaults', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(v) || jsonb_build_object(
          'publication_count', COALESCE(papers.n, 0),
          'favorites_count', COALESCE(favorites.n, 0),
          'fork_count', COALESCE(forks.n, 0),
          'is_fork', EXISTS (SELECT 1 FROM public.vault_forks AS f WHERE f.forked_vault_id = v.id),
          'stats', (SELECT to_jsonb(s) FROM public.vault_stats AS s WHERE s.vault_id = v.id),
          'owner', (SELECT jsonb_build_object('display_name', p.display_name, 'avatar_url', p.avatar_url, 'username', p.username)
                    FROM public.profiles AS p WHERE p.user_id = v.user_id))
        ORDER BY v.updated_at DESC, v.id DESC)
      FROM public.vaults AS v
      LEFT JOIN (SELECT vp.vault_id, count(*) AS n FROM public.vault_publications AS vp
                 WHERE vp.vault_id = ANY (page_ids) GROUP BY vp.vault_id) AS papers ON papers.vault_id = v.id
      LEFT JOIN (SELECT f.vault_id, count(*) AS n FROM public.vault_favorites AS f
                 WHERE f.vault_id = ANY (page_ids) GROUP BY f.vault_id) AS favorites ON favorites.vault_id = v.id
      LEFT JOIN (SELECT f.original_vault_id AS vault_id, count(*) AS n FROM public.vault_forks AS f
                 WHERE f.original_vault_id = ANY (page_ids) GROUP BY f.original_vault_id) AS forks ON forks.vault_id = v.id
      WHERE v.id = ANY (page_ids)), '[]'::jsonb),
    'total', total,
    'next', CASE WHEN has_more THEN jsonb_build_object('updated_at', last_updated_at, 'id', page_ids[page_size]) END,
    'categories', CASE WHEN p_after_updated_at IS NULL THEN COALESCE((
      SELECT jsonb_agg(c.category ORDER BY c.latest DESC, c.category)
      FROM (SELECT v.category, max(v.updated_at) AS latest
            FROM public.vaults AS v
            WHERE v.visibility = 'public' AND v.category <> ''
            GROUP BY v.category) AS c), '[]'::jsonb) END
  ) INTO result;
  RETURN result;
END;
$$;


ALTER FUNCTION "public"."get_codex_vaults"("p_search" "text", "p_category" "text", "p_limit" integer, "p_after_updated_at" timestamp with time zone, "p_after_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_researcher_stats"("p_user_ids" "uuid"[]) RETURNS TABLE("user_id" "uuid", "vault_count" bigint, "public_vault_count" bigint, "publication_count" bigint)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  RETURN QUERY
  WITH requested_users AS (
    SELECT r.user_id FROM unnest(p_user_ids) AS r(user_id) GROUP BY r.user_id
  ),
  vault_counts AS (
    SELECT v.user_id,
           count(*) AS vaults,
           count(*) FILTER (WHERE v.visibility = 'public') AS public_vaults
    FROM public.vaults AS v
    WHERE v.user_id = ANY (p_user_ids)
    GROUP BY v.user_id
  ),
  -- A researcher's papers: their canonical papers, and the papers in their vaults that have none.
  paper_counts AS (
    SELECT papers.user_id, count(*) AS papers
    FROM (
      SELECT p.user_id, p.id FROM public.publications AS p WHERE p.user_id = ANY (p_user_ids)
      UNION
      SELECT v.user_id, vp.id
      FROM public.vaults AS v
      JOIN public.vault_publications AS vp ON vp.vault_id = v.id
      WHERE v.user_id = ANY (p_user_ids) AND vp.original_publication_id IS NULL
    ) AS papers
    GROUP BY papers.user_id
  )
  SELECT r.user_id,
         COALESCE(vc.vaults, 0)::bigint,
         COALESCE(vc.public_vaults, 0)::bigint,
         COALESCE(pc.papers, 0)::bigint
  FROM requested_users AS r
  LEFT JOIN vault_counts AS vc ON vc.user_id = r.user_id
  LEFT JOIN paper_counts AS pc ON pc.user_id = r.user_id;
END;
$$;


ALTER FUNCTION "public"."get_researcher_stats"("p_user_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_researchers"("p_search" "text" DEFAULT NULL::"text", "p_sort" "text" DEFAULT 'joined'::"text", "p_limit" integer DEFAULT 36, "p_offset" integer DEFAULT 0) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
DECLARE
  q text := NULLIF(lower(p_search), '');
  page_size integer := LEAST(GREATEST(COALESCE(p_limit, 36), 1), 200);
  skip_rows integer := GREATEST(COALESCE(p_offset, 0), 0);
  ids uuid[];
  result jsonb;
BEGIN
  ids := ARRAY(
    SELECT p.user_id FROM public.profiles AS p
    WHERE p.is_setup = true
      AND (q IS NULL
           OR strpos(lower(COALESCE(p.display_name, '')), q) > 0
           OR strpos(lower(COALESCE(p.username, '')), q) > 0
           OR strpos(lower(COALESCE(p.bio, '')), q) > 0));

  WITH cards AS (
    -- The columns clients can read (src/lib/profile.ts): never email.
    SELECT p.id, p.user_id, p.display_name, p.avatar_url, p.username, p.bio, p.github_url,
           p.linkedin_url, p.bluesky_url, p.is_setup, p.created_at, p.updated_at,
           s.vault_count, s.public_vault_count, s.publication_count,
           row_number() OVER (ORDER BY
             CASE WHEN p_sort = 'publications' THEN s.publication_count END DESC NULLS LAST,
             CASE WHEN p_sort = 'vaults' THEN s.vault_count END DESC NULLS LAST,
             CASE WHEN p_sort = 'name' THEN COALESCE(NULLIF(p.display_name, ''), NULLIF(p.username, ''), '') END ASC NULLS LAST,
             p.created_at DESC, p.user_id) AS ord
    FROM public.profiles AS p
    JOIN public.get_researcher_stats(ids) AS s ON s.user_id = p.user_id
    WHERE p.user_id = ANY (ids)
  )
  SELECT jsonb_build_object(
    'researchers', COALESCE((
      SELECT jsonb_agg(to_jsonb(c) - 'ord' ORDER BY c.ord)
      FROM cards AS c WHERE c.ord > skip_rows AND c.ord <= skip_rows + page_size), '[]'::jsonb),
    'total', cardinality(ids)
  ) INTO result;
  RETURN result;
END;
$$;


ALTER FUNCTION "public"."get_researchers"("p_search" "text", "p_sort" "text", "p_limit" integer, "p_offset" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_vault_meta"("p_vault_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  SELECT jsonb_build_object(
    'vault', (SELECT to_jsonb(v) FROM public.vaults AS v WHERE v.id = p_vault_id),
    'tags', COALESCE(
      (SELECT jsonb_agg(to_jsonb(t) ORDER BY t.vault_id IS NULL, t.name, t.id)
       FROM public.tags AS t
       WHERE t.vault_id = p_vault_id OR (t.user_id = (SELECT auth.uid()) AND t.vault_id IS NULL)), '[]'::jsonb),
    'vault_shares', COALESCE(
      (SELECT jsonb_agg(to_jsonb(s) ORDER BY s.created_at, s.id)
       FROM public.vault_shares AS s WHERE s.vault_id = p_vault_id), '[]'::jsonb),
    'paper_count', (SELECT count(*) FROM public.vault_publications AS vp WHERE vp.vault_id = p_vault_id),
    'last_update', (
      SELECT jsonb_build_object('updated_at', vp.updated_at, 'updated_by', COALESCE(vp.updated_by, vp.created_by))
      FROM public.vault_publications AS vp
      WHERE vp.vault_id = p_vault_id
      ORDER BY vp.updated_at DESC, vp.id
      LIMIT 1)
  );
$$;


ALTER FUNCTION "public"."get_vault_meta"("p_vault_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_vault_metadata"("vault_id" "uuid") RETURNS TABLE("id" "uuid", "name" "text", "description" "text", "visibility" "public"."vault_visibility", "color" "text", "updated_at" timestamp with time zone, "created_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  -- Only return metadata for public or protected vaults
  -- Private vaults should not expose any information
  RETURN QUERY
  SELECT 
    v.id,
    v.name,
    v.description,
    v.visibility,
    v.color,
    v.updated_at,
    v.created_at
  FROM vaults v
  WHERE v.id = vault_id
    AND v.visibility IN ('public', 'protected');
END;
$$;


ALTER FUNCTION "public"."get_vault_metadata"("vault_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."get_vault_metadata"("vault_id" "uuid") IS 'Returns basic metadata for public/protected vaults only. Does not grant access to vault contents.';



CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  BEGIN
    PERFORM create_user_profile(
      NEW.id,
      NEW.email,
      COALESCE(NEW.raw_user_meta_data ->> 'display_name', split_part(COALESCE(NEW.email, ''), '@', 1))
    );
  EXCEPTION WHEN OTHERS THEN
    -- Profile creation failed. Log a warning but do NOT raise — we must not
    -- block the auth.users INSERT. ensureProfileExists() will create the
    -- profile on the user's first sign-in.
    RAISE WARNING 'handle_new_user: could not create profile for user %: %', NEW.id, SQLERRM;
  END;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."handle_new_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."has_vault_access"("p_user_id" "uuid", "p_vault_id" "uuid", "p_required_role" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  -- Owner always has access
  IF EXISTS (
    SELECT 1 FROM vaults
    WHERE id = p_vault_id AND user_id = p_user_id
  ) THEN
    RETURN TRUE;
  END IF;

  -- Check if vault is public and role is viewer or lower
  IF EXISTS (
    SELECT 1 FROM vaults
    WHERE id = p_vault_id AND visibility = 'public'
  ) AND (p_required_role = 'viewer' OR p_required_role = 'reader') THEN
    RETURN TRUE;
  END IF;

  -- Check if user has been granted access via shares
  IF EXISTS (
    SELECT 1 FROM vault_shares
    WHERE vault_id = p_vault_id
    AND shared_with_user_id = p_user_id
    AND (
      (p_required_role = 'viewer' AND role IN ('viewer', 'editor', 'owner'))
      OR
      (p_required_role = 'editor' AND role IN ('editor', 'owner'))
      OR
      (p_required_role = 'owner' AND role = 'owner')
    )
  ) THEN
    RETURN TRUE;
  END IF;

  -- Check if user has approved access request
  IF EXISTS (
    SELECT 1 FROM vault_access_requests
    WHERE vault_id = p_vault_id
    AND requester_id = p_user_id
    AND status = 'approved'
  ) THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$;


ALTER FUNCTION "public"."has_vault_access"("p_user_id" "uuid", "p_vault_id" "uuid", "p_required_role" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."increment_vault_downloads"("vault_uuid" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  INSERT INTO public.vault_stats (vault_id, download_count)
  VALUES (vault_uuid, 1)
  ON CONFLICT (vault_id)
  DO UPDATE SET 
    download_count = vault_stats.download_count + 1,
    updated_at = now();
END;
$$;


ALTER FUNCTION "public"."increment_vault_downloads"("vault_uuid" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."increment_vault_views"("vault_uuid" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  INSERT INTO public.vault_stats (vault_id, view_count)
  VALUES (vault_uuid, 1)
  ON CONFLICT (vault_id)
  DO UPDATE SET 
    view_count = vault_stats.view_count + 1,
    updated_at = now();
END;
$$;


ALTER FUNCTION "public"."increment_vault_views"("vault_uuid" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."keep_relation_created_by"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  NEW.created_by := OLD.created_by;
  RETURN NEW;
END $$;


ALTER FUNCTION "public"."keep_relation_created_by"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."library_entries"("p_with_paper" boolean DEFAULT true) RETURNS TABLE("entry_id" "uuid", "paper" "jsonb", "is_library_record" boolean, "copy_ids" "uuid"[], "vault_ids" "uuid"[], "tag_ids" "uuid"[])
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    SET "enable_nestloop" TO 'off'
    AS $$
DECLARE
  me uuid := auth.uid();
  my_email text := auth.email();
  vault_list uuid[];
  copy_list uuid[];
  original_list uuid[];
  library_list uuid[];
BEGIN
  SELECT COALESCE(array_agg(mine.id), '{}') INTO vault_list FROM (
    SELECT v.id FROM public.vaults AS v WHERE v.user_id = me
    UNION SELECT s.vault_id FROM public.vault_shares AS s WHERE s.shared_with_user_id = me
    UNION SELECT s.vault_id FROM public.vault_shares AS s WHERE s.shared_with_email = my_email
  ) AS mine;
  -- The copies, and the library papers they copy, in one pass: every read of vault_publications
  -- pays for its row-level security.
  SELECT COALESCE(array_agg(vp.id), '{}'),
         COALESCE(array_agg(DISTINCT vp.original_publication_id) FILTER (WHERE vp.original_publication_id IS NOT NULL), '{}')
    INTO copy_list, original_list
  FROM public.vault_publications AS vp WHERE vp.vault_id = ANY (vault_list);
  -- = ANY (array), not IN (subquery): the subquery made a nested loop over papers x copies.
  SELECT COALESCE(array_agg(readable.id), '{}') INTO library_list FROM (
    SELECT p.id FROM public.publications AS p WHERE p.user_id = me
    UNION
    SELECT p.id FROM public.publications AS p WHERE p.id = ANY (original_list)
  ) AS readable;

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
           CASE WHEN p_with_paper THEN public.fill_display_fields(to_jsonb(p), g.rows) END AS paper,
           true AS is_library_record, p.id AS key
    FROM public.publications AS p LEFT JOIN groups AS g ON g.key = p.id
    WHERE p.id = ANY (library_list)
    UNION ALL
    -- A library paper the caller can't read: its newest copy stands in, filled from the others.
    -- A vault-only copy: itself.
    SELECT g.ids[1], CASE WHEN p_with_paper THEN public.fill_display_fields(g.rows[1], g.rows[2:]) END, false, g.key
    FROM groups AS g
    WHERE NOT (g.key = ANY (library_list))
  )
  SELECT e.entry_id, e.paper, e.is_library_record,
         COALESCE(g.ids, '{}'), COALESCE(g.vaults, '{}'), COALESCE(t.tag_ids, '{}')
  FROM entries AS e
  LEFT JOIN groups AS g ON g.key = e.key
  LEFT JOIN tags_by_key AS t ON t.key = e.key;
END;
$$;


ALTER FUNCTION "public"."library_entries"("p_with_paper" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."library_filter_counts"("p_filter_sets" "jsonb") RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  WITH entries AS MATERIALIZED (
    SELECT e.entry_id, e.paper, e.tag_ids, e.vault_ids FROM public.library_entries() AS e
  ),
  sets AS (
    SELECT s.rules, s.n
    FROM jsonb_array_elements(COALESCE(p_filter_sets, '[]'::jsonb)) WITH ORDINALITY AS s(rules, n)
  ),
  matches AS MATERIALIZED (
    SELECT sets.n, e.entry_id
    FROM sets CROSS JOIN entries AS e
    WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(sets.rules, '[]'::jsonb)) AS rule
                      WHERE NOT public.paper_filter_matches(e.paper, e.tag_ids, e.vault_ids, rule))
  )
  SELECT jsonb_build_object(
    'counts', COALESCE((SELECT jsonb_agg((SELECT count(*) FROM matches AS m WHERE m.n = sets.n) ORDER BY sets.n) FROM sets), '[]'::jsonb),
    'any', (SELECT count(DISTINCT m.entry_id) FROM matches AS m));
$$;


ALTER FUNCTION "public"."library_filter_counts"("p_filter_sets" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."library_match_candidates"("p_items" "jsonb", "p_limit" integer DEFAULT 100) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  WITH entries AS MATERIALIZED (
    SELECT e.entry_id, e.paper, e.is_library_record, e.tag_ids, e.vault_ids,
           public.doi_normalize(e.paper->>'doi') AS doi,
           public.biblio_normalize(e.paper->>'title') AS title,
           public.biblio_title_words(e.paper->>'title') AS words,
           public.biblio_last_names(e.paper->'authors') AS names
    FROM public.library_entries() AS e
  ),
  items AS MATERIALIZED (
    SELECT i.value->>'key' AS key,
           public.doi_normalize(i.value->>'doi') AS doi,
           public.biblio_normalize(i.value->>'title') AS title,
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
                      (it.title <> '' AND it.title = e.title) DESC,
                      cardinality(ARRAY(SELECT unnest(it.words) INTERSECT SELECT unnest(e.words)))
                        + cardinality(ARRAY(SELECT unnest(it.names) INTERSECT SELECT unnest(e.names))) DESC,
                      cardinality(ARRAY(SELECT unnest(string_to_array(it.title, ' ')) INTERSECT SELECT unnest(string_to_array(e.title, ' ')))) DESC,
                      abs(length(it.title) - length(e.title)),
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


ALTER FUNCTION "public"."library_match_candidates"("p_items" "jsonb", "p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."library_paper_ids"("p_query" "text" DEFAULT NULL::"text", "p_filters" "jsonb" DEFAULT '[]'::"jsonb") RETURNS "uuid"[]
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  SELECT COALESCE(array_agg(e.entry_id), '{}')
  FROM public.library_entries(btrim(COALESCE(p_query, '')) <> '' OR jsonb_array_length(COALESCE(p_filters, '[]'::jsonb)) > 0) AS e
  WHERE public.paper_search_matches(e.paper, p_query)
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_filters, '[]'::jsonb)) AS rule
                    WHERE NOT public.paper_filter_matches(e.paper, e.tag_ids, e.vault_ids, rule));
$$;


ALTER FUNCTION "public"."library_paper_ids"("p_query" "text", "p_filters" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."library_tag_counts"("p_filters" "jsonb" DEFAULT '[]'::"jsonb") RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  SELECT COALESCE(jsonb_object_agg(t.tag_id, t.n), '{}'::jsonb) FROM (
    SELECT tag_id, count(*) AS n
    FROM public.library_entries(jsonb_array_length(COALESCE(p_filters, '[]'::jsonb)) > 0) AS e, unnest(e.tag_ids) AS tag_id
    WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_filters, '[]'::jsonb)) AS rule
                      WHERE NOT public.paper_filter_matches(e.paper, e.tag_ids, e.vault_ids, rule))
    GROUP BY tag_id) AS t;
$$;


ALTER FUNCTION "public"."library_tag_counts"("p_filters" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."link_vault_share_to_account"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF NEW.shared_with_user_id IS NULL AND NEW.shared_with_email IS NOT NULL THEN
    SELECT u.id INTO NEW.shared_with_user_id
    FROM auth.users AS u
    WHERE lower(u.email) = lower(NEW.shared_with_email)
      AND u.email_confirmed_at IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.vault_shares AS other
        WHERE other.vault_id = NEW.vault_id
          AND other.shared_with_user_id = u.id
          AND other.id IS DISTINCT FROM NEW.id
      )
    LIMIT 1;
  END IF;
  RETURN NEW;
END
$$;


ALTER FUNCTION "public"."link_vault_share_to_account"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."link_vault_shares_for_account"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  BEGIN
    UPDATE public.vault_shares AS s
    SET shared_with_user_id = NEW.id
    WHERE s.id IN (
      -- One share per vault: the strongest role, then the oldest.
      SELECT DISTINCT ON (p.vault_id) p.id
      FROM public.vault_shares AS p
      WHERE p.shared_with_user_id IS NULL
        AND lower(p.shared_with_email) = lower(NEW.email)
        AND NOT EXISTS (
          SELECT 1 FROM public.vault_shares AS other
          WHERE other.vault_id = p.vault_id AND other.shared_with_user_id = NEW.id
        )
      ORDER BY p.vault_id,
               CASE p.role WHEN 'owner' THEN 3 WHEN 'editor' THEN 2 ELSE 1 END DESC,
               p.created_at, p.id
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'link_vault_shares_for_account: could not link shares for user %: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END
$$;


ALTER FUNCTION "public"."link_vault_shares_for_account"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."list_codex_topic_papers"("p_topic" "text", "p_direct" boolean DEFAULT true, "p_query" "text" DEFAULT NULL::"text", "p_filters" "jsonb" DEFAULT '[]'::"jsonb", "p_sort" "text" DEFAULT 'created'::"text", "p_direction" "text" DEFAULT 'desc'::"text", "p_after" "jsonb" DEFAULT NULL::"jsonb", "p_limit" integer DEFAULT 100) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $_$
DECLARE
  key_expr text;
  key_type text;
  dir text := CASE WHEN lower(p_direction) = 'asc' THEN 'ASC' ELSE 'DESC' END;
  cmp text := CASE WHEN lower(p_direction) = 'asc' THEN '>' ELSE '<' END;
  page_size integer := LEAST(GREATEST(COALESCE(p_limit, 100), 1), 500);
  result jsonb;
  page jsonb;
  has_more boolean;
  last_row jsonb;
BEGIN
  key_expr := CASE p_sort
    WHEN 'title' THEN 'COALESCE(m.paper->>''title'', '''') COLLATE "und-x-icu"'
    WHEN 'authors' THEN 'COALESCE(m.paper->''authors''->>0, '''') COLLATE "und-x-icu"'
    WHEN 'year' THEN 'COALESCE((m.paper->>''year'')::integer, 0)'
    WHEN 'journal' THEN 'COALESCE(m.paper->>''journal'', '''') COLLATE "und-x-icu"'
    WHEN 'type' THEN 'COALESCE(m.paper->>''publication_type'', '''') COLLATE "und-x-icu"'
    WHEN 'reading_state' THEN '0'
    WHEN 'important' THEN '0'
    ELSE '(m.paper->>''created_at'')::timestamptz'
  END;
  key_type := CASE
    WHEN p_sort IN ('title', 'authors', 'journal', 'type') THEN 'text COLLATE "und-x-icu"'
    WHEN p_sort IN ('year', 'reading_state', 'important') THEN 'integer'
    ELSE 'timestamptz'
  END;

  EXECUTE format($q$
    WITH m AS MATERIALIZED (
      SELECT t.* FROM public.codex_topic_matches($3) AS t
      WHERE t.direct = $6
        AND public.paper_search_matches(t.paper, $4)
        AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE($5, '[]'::jsonb)) AS rule
                        WHERE NOT public.paper_filter_matches(t.paper, t.tag_ids, ARRAY[t.vault_id], rule))
    ),
    rows AS (
      SELECT jsonb_build_object('paper', m.paper, 'id', m.id, 'vault', m.vault_id, 'signals', m.signals,
                                'citations', m.citations, 'k', (%1$s)::text) AS row,
             row_number() OVER (ORDER BY %1$s %2$s, m.id %2$s) AS ord
      FROM m
      WHERE ($1::jsonb IS NULL OR ((%1$s), m.id) %3$s ((($1->>'k')::%4$s), ($1->>'id')::uuid))
      ORDER BY %1$s %2$s, m.id %2$s
      LIMIT $2
    )
    SELECT jsonb_build_object('page', COALESCE((SELECT jsonb_agg(row ORDER BY ord) FROM rows), '[]'::jsonb), 'total', (SELECT count(*) FROM m))
  $q$, key_expr, dir, cmp, key_type)
  INTO result
  USING p_after, page_size + 1, p_topic, p_query, p_filters, COALESCE(p_direct, true);

  page := result->'page';
  has_more := jsonb_array_length(page) > page_size;
  IF has_more THEN page := page - page_size; END IF;
  last_row := page->(jsonb_array_length(page) - 1);

  RETURN jsonb_build_object(
    'papers', COALESCE((SELECT jsonb_agg(r->'paper') FROM jsonb_array_elements(page) AS r), '[]'::jsonb),
    'signals', COALESCE((SELECT jsonb_object_agg(r->>'id', r->'signals') FROM jsonb_array_elements(page) AS r), '{}'::jsonb),
    'vaults', COALESCE((SELECT jsonb_object_agg(r->>'id', r->'vault') FROM jsonb_array_elements(page) AS r), '{}'::jsonb),
    'citations', COALESCE((SELECT jsonb_object_agg(r->>'id', r->'citations') FROM jsonb_array_elements(page) AS r), '{}'::jsonb),
    'total', (result->>'total')::integer,
    'next_cursor', CASE WHEN has_more THEN jsonb_build_object('k', last_row->>'k', 'id', last_row->>'id') END
  );
END;
$_$;


ALTER FUNCTION "public"."list_codex_topic_papers"("p_topic" "text", "p_direct" boolean, "p_query" "text", "p_filters" "jsonb", "p_sort" "text", "p_direction" "text", "p_after" "jsonb", "p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."list_library_papers"("p_query" "text" DEFAULT NULL::"text", "p_filters" "jsonb" DEFAULT '[]'::"jsonb", "p_sort" "text" DEFAULT 'created'::"text", "p_direction" "text" DEFAULT 'desc'::"text", "p_after" "jsonb" DEFAULT NULL::"jsonb", "p_limit" integer DEFAULT 100) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $_$
DECLARE
  key_expr text;
  key_type text;
  dir text := CASE WHEN lower(p_direction) = 'asc' THEN 'ASC' ELSE 'DESC' END;
  cmp text := CASE WHEN lower(p_direction) = 'asc' THEN '>' ELSE '<' END;
  page_size integer := LEAST(GREATEST(COALESCE(p_limit, 100), 1), 500);
  result jsonb;
  page jsonb;
  has_more boolean;
  last_row jsonb;
  all_ids uuid[];
  page_ids uuid[];
BEGIN
  key_expr := CASE p_sort
    WHEN 'title' THEN 'COALESCE(m.paper->>''title'', '''') COLLATE "und-x-icu"'
    WHEN 'authors' THEN 'COALESCE(m.paper->''authors''->>0, '''') COLLATE "und-x-icu"'
    WHEN 'year' THEN 'COALESCE((m.paper->>''year'')::integer, 0)'
    WHEN 'journal' THEN 'COALESCE(m.paper->>''journal'', '''') COLLATE "und-x-icu"'
    WHEN 'type' THEN 'COALESCE(m.paper->>''publication_type'', '''') COLLATE "und-x-icu"'
    WHEN 'reading_state' THEN 'CASE m.paper->>''reading_state'' WHEN ''unread'' THEN 0 WHEN ''skimmed'' THEN 1 WHEN ''read'' THEN 2 ELSE 0 END'
    WHEN 'important' THEN 'COALESCE((m.paper->>''important'')::boolean, false)::integer'
    ELSE '(m.paper->>''created_at'')::timestamptz'
  END;
  key_type := CASE
    WHEN p_sort IN ('title', 'authors', 'journal', 'type') THEN 'text COLLATE "und-x-icu"'
    WHEN p_sort IN ('year', 'reading_state', 'important') THEN 'integer'
    ELSE 'timestamptz'
  END;

  -- The matches once; the page (one row more, to know whether there's a next) and the total from them.
  EXECUTE format($q$
    WITH m AS MATERIALIZED (
      SELECT e.* FROM public.library_entries() AS e
      WHERE public.paper_search_matches(e.paper, $3)
        AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE($4, '[]'::jsonb)) AS rule
                        WHERE NOT public.paper_filter_matches(e.paper, e.tag_ids, e.vault_ids, rule))
    ),
    rows AS (
      SELECT jsonb_build_object(
               'paper', m.paper || jsonb_build_object('is_library_record', m.is_library_record),
               'id', m.entry_id, 'copies', to_jsonb(m.copy_ids), 'vaults', to_jsonb(m.vault_ids), 'tags', to_jsonb(m.tag_ids),
               'k', (%1$s)::text) AS row,
             row_number() OVER (ORDER BY %1$s %2$s, m.entry_id %2$s) AS ord
      FROM m
      WHERE ($1::jsonb IS NULL OR ((%1$s), m.entry_id) %3$s ((($1->>'k')::%4$s), ($1->>'id')::uuid))
      ORDER BY %1$s %2$s, m.entry_id %2$s
      LIMIT $2
    )
    SELECT jsonb_build_object('page', COALESCE((SELECT jsonb_agg(row ORDER BY ord) FROM rows), '[]'::jsonb), 'total', (SELECT count(*) FROM m))
  $q$, key_expr, dir, cmp, key_type)
  INTO result
  USING p_after, page_size + 1, p_query, p_filters;

  page := result->'page';
  has_more := jsonb_array_length(page) > page_size;
  IF has_more THEN page := page - page_size; END IF;
  last_row := page->(jsonb_array_length(page) - 1);

  -- Relation counts per entry: relations touching the entry's own id or any of its copies.
  SELECT COALESCE(array_agg(DISTINCT x::uuid), '{}') INTO all_ids
    FROM jsonb_array_elements(page) AS r, LATERAL (SELECT r->>'id' AS x UNION ALL SELECT jsonb_array_elements_text(r->'copies')) AS ids;
  SELECT COALESCE(array_agg((r->>'id')::uuid), '{}') INTO page_ids FROM jsonb_array_elements(page) AS r;

  RETURN jsonb_build_object(
    'papers', COALESCE((SELECT jsonb_agg(r->'paper') FROM jsonb_array_elements(page) AS r), '[]'::jsonb),
    'tags', COALESCE((SELECT jsonb_object_agg(r->>'id', r->'tags') FROM jsonb_array_elements(page) AS r), '{}'::jsonb),
    'vaults', COALESCE((SELECT jsonb_object_agg(r->>'id', r->'vaults') FROM jsonb_array_elements(page) AS r), '{}'::jsonb),
    'copies', COALESCE((SELECT jsonb_object_agg(r->>'id', r->'copies') FROM jsonb_array_elements(page) AS r), '{}'::jsonb),
    'relation_counts', COALESCE((
      WITH rels AS (SELECT * FROM public.relations_for_papers(all_ids))
      SELECT jsonb_object_agg(c.entry_id, c.n) FROM (
        SELECT r->>'id' AS entry_id, count(DISTINCT rel.id) AS n
        FROM jsonb_array_elements(page) AS r
        JOIN rels AS rel ON rel.publication_id::text = r->>'id' OR rel.related_publication_id::text = r->>'id'
          OR r->'copies' ? rel.publication_id::text OR r->'copies' ? rel.related_publication_id::text
        GROUP BY 1) AS c), '{}'::jsonb),
    -- The page's stored Drive PDFs, readable to the caller: a library paper's own under its id, a
    -- vault copy's under the copy's id (the browser asked for these in a second request, 2.12.0).
    'pdf_assets', COALESCE(
      (SELECT jsonb_agg(jsonb_build_object(
         'publication_id', a.publication_id, 'vault_publication_id', a.vault_publication_id,
         'stored_pdf_url', a.stored_pdf_url) ORDER BY a.id)
       FROM public.publication_pdf_assets AS a
       WHERE a.storage_provider = 'google_drive' AND a.status = 'stored'
         AND (a.vault_publication_id = ANY (page_ids)
              OR (a.vault_publication_id IS NULL AND a.publication_id = ANY (page_ids)))), '[]'::jsonb),
    'total', (result->>'total')::integer,
    'next_cursor', CASE WHEN has_more THEN jsonb_build_object('k', last_row->>'k', 'id', last_row->>'id') END
  );
END;
$_$;


ALTER FUNCTION "public"."list_library_papers"("p_query" "text", "p_filters" "jsonb", "p_sort" "text", "p_direction" "text", "p_after" "jsonb", "p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."list_vault_papers"("p_vault_id" "uuid", "p_query" "text" DEFAULT NULL::"text", "p_filters" "jsonb" DEFAULT '[]'::"jsonb", "p_sort" "text" DEFAULT 'created'::"text", "p_direction" "text" DEFAULT 'desc'::"text", "p_after" "jsonb" DEFAULT NULL::"jsonb", "p_limit" integer DEFAULT 100) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $_$
DECLARE
  key_expr text;
  key_type text;
  dir text := CASE WHEN lower(p_direction) = 'asc' THEN 'ASC' ELSE 'DESC' END;
  cmp text := CASE WHEN lower(p_direction) = 'asc' THEN '>' ELSE '<' END;
  page_size integer := LEAST(GREATEST(COALESCE(p_limit, 100), 1), 500);
  matched uuid[];
  page jsonb;
  page_ids uuid[];
  original_ids uuid[];
  last_row jsonb;
  has_more boolean;
BEGIN
  key_expr := CASE p_sort
    WHEN 'title' THEN 'COALESCE(vp.title, '''') COLLATE "und-x-icu"'
    WHEN 'authors' THEN 'COALESCE(vp.authors[1], '''') COLLATE "und-x-icu"'
    WHEN 'year' THEN 'COALESCE(vp.year, 0)'
    WHEN 'journal' THEN 'COALESCE(vp.journal, '''') COLLATE "und-x-icu"'
    WHEN 'type' THEN 'COALESCE(vp.publication_type, '''') COLLATE "und-x-icu"'
    WHEN 'reading_state' THEN 'CASE vp.reading_state WHEN ''unread'' THEN 0 WHEN ''skimmed'' THEN 1 WHEN ''read'' THEN 2 ELSE 0 END'
    WHEN 'important' THEN 'COALESCE(vp.important, false)::integer'
    ELSE 'vp.created_at'
  END;
  key_type := CASE
    WHEN p_sort IN ('title', 'authors', 'journal', 'type') THEN 'text COLLATE "und-x-icu"'
    WHEN p_sort IN ('year', 'reading_state', 'important') THEN 'integer'
    ELSE 'timestamptz'
  END;

  SELECT COALESCE(array_agg(m), '{}') INTO matched FROM public.vault_paper_matches(p_vault_id, p_query, p_filters) AS m;

  -- One row more than a page, to know whether there's a next one.
  EXECUTE format($q$
    SELECT COALESCE(jsonb_agg(row ORDER BY ord), '[]'::jsonb)
    FROM (
      SELECT jsonb_build_object('paper', to_jsonb(vp), 'k', (%1$s)::text) AS row,
             row_number() OVER (ORDER BY %1$s %2$s, vp.id %2$s) AS ord
      FROM public.vault_publications AS vp
      WHERE vp.id = ANY ($1)
        AND ($2::jsonb IS NULL OR ((%1$s), vp.id) %3$s ((($2->>'k')::%4$s), ($2->>'id')::uuid))
      ORDER BY %1$s %2$s, vp.id %2$s
      LIMIT $3
    ) AS rows
  $q$, key_expr, dir, cmp, key_type)
  INTO page
  USING matched, p_after, page_size + 1;

  has_more := jsonb_array_length(page) > page_size;
  IF has_more THEN page := page - page_size; END IF;
  last_row := page->(jsonb_array_length(page) - 1);

  SELECT COALESCE(array_agg((r->'paper'->>'id')::uuid), '{}'),
         COALESCE(array_agg(DISTINCT (r->'paper'->>'original_publication_id')::uuid)
                  FILTER (WHERE r->'paper'->>'original_publication_id' IS NOT NULL), '{}')
    INTO page_ids, original_ids
    FROM jsonb_array_elements(page) AS r;

  RETURN jsonb_build_object(
    'papers', COALESCE((SELECT jsonb_agg(r->'paper') FROM jsonb_array_elements(page) AS r), '[]'::jsonb),
    'tag_links', COALESCE(
      (SELECT jsonb_agg(to_jsonb(pt) ORDER BY pt.id)
       FROM public.tag_links_for_papers(page_ids, original_ids) AS pt), '[]'::jsonb),
    'relation_counts', COALESCE(
      (SELECT jsonb_object_agg(c.id, c.n) FROM (
         SELECT p.id, count(*) AS n
         FROM public.relations_for_papers(page_ids) AS r
         JOIN unnest(page_ids) AS p(id) ON p.id IN (r.publication_id, r.related_publication_id)
         GROUP BY p.id) AS c), '{}'::jsonb),
    'pdf_assets', COALESCE(
      (SELECT jsonb_agg(jsonb_build_object(
         'publication_id', a.publication_id, 'vault_publication_id', a.vault_publication_id,
         'stored_pdf_url', a.stored_pdf_url) ORDER BY a.id)
       FROM public.publication_pdf_assets AS a
       WHERE a.storage_provider = 'google_drive' AND a.status = 'stored'
         AND (a.vault_publication_id = ANY (page_ids)
              OR (a.vault_publication_id IS NULL AND a.publication_id = ANY (original_ids)))), '[]'::jsonb),
    'total', cardinality(matched),
    'next_cursor', CASE WHEN has_more THEN jsonb_build_object('k', last_row->>'k', 'id', last_row->'paper'->>'id') END
  );
END;
$_$;


ALTER FUNCTION "public"."list_vault_papers"("p_vault_id" "uuid", "p_query" "text", "p_filters" "jsonb", "p_sort" "text", "p_direction" "text", "p_after" "jsonb", "p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."member_vault_ids"() RETURNS "uuid"[]
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT COALESCE(array_agg(DISTINCT x.id), '{}') FROM (
    SELECT v.id FROM public.vaults AS v WHERE v.user_id = auth.uid()
    UNION ALL
    SELECT s.vault_id FROM public.vault_shares AS s WHERE s.shared_with_user_id = auth.uid()
  ) AS x;
$$;


ALTER FUNCTION "public"."member_vault_ids"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."normalize_topic"("value" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    AS $$
  SELECT btrim(regexp_replace(replace(lower(COALESCE(value, '')), '-', ' '), '\s+', ' ', 'g'));
$$;


ALTER FUNCTION "public"."normalize_topic"("value" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_vault_access_requested"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  vault_name TEXT;
  vault_owner_id UUID;
  requester_display TEXT;
BEGIN
  SELECT name, user_id INTO vault_name, vault_owner_id FROM public.vaults WHERE id = NEW.vault_id;

  IF NEW.requester_name IS NOT NULL THEN
    requester_display := NEW.requester_name;
  ELSIF NEW.requester_email IS NOT NULL THEN
    requester_display := NEW.requester_email;
  ELSIF NEW.requester_id IS NOT NULL THEN
    SELECT COALESCE(display_name, email) INTO requester_display FROM public.profiles WHERE user_id = NEW.requester_id;
  ELSE
    requester_display := 'Someone';
  END IF;

  IF vault_owner_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, message, data)
    VALUES (
      vault_owner_id,
      'vault_access_requested',
      'New access request',
      requester_display || ' requested access to "' || vault_name || '"',
      jsonb_build_object('vault_id', NEW.vault_id, 'request_id', NEW.id, 'requester_id', NEW.requester_id, 'requester_email', NEW.requester_email)
    );
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."notify_vault_access_requested"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_vault_access_status_changed"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  vault_name TEXT;
  requester_user_id UUID;
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RETURN NEW;
  END IF;

  IF NEW.status = OLD.status THEN
    RETURN NEW; -- no change
  END IF;

  IF NEW.requester_id IS NULL THEN
    RETURN NEW; -- can't notify anonymous requesters in-app
  END IF;

  SELECT name INTO vault_name FROM public.vaults WHERE id = NEW.vault_id;
  requester_user_id := NEW.requester_id;

  IF NEW.status = 'approved' THEN
    INSERT INTO public.notifications (user_id, type, title, message, data)
    VALUES (
      requester_user_id,
      'vault_access_approved',
      'Access request approved',
      'Your request to access "' || vault_name || '" was approved',
      jsonb_build_object('vault_id', NEW.vault_id, 'request_id', NEW.id)
    );
  ELSIF NEW.status = 'rejected' THEN
    INSERT INTO public.notifications (user_id, type, title, message, data)
    VALUES (
      requester_user_id,
      'vault_access_rejected',
      'Access request rejected',
      'Your request to access "' || vault_name || '" was rejected',
      jsonb_build_object('vault_id', NEW.vault_id, 'request_id', NEW.id)
    );
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."notify_vault_access_status_changed"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_vault_favorited"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  vault_name TEXT;
  vault_owner_id UUID;
  favoriter_name TEXT;
BEGIN
  -- Get vault info
  SELECT name, user_id INTO vault_name, vault_owner_id 
  FROM public.vaults WHERE id = NEW.vault_id;
  
  -- Don't notify if user favorites their own vault
  IF vault_owner_id = NEW.user_id THEN
    RETURN NEW;
  END IF;
  
  -- Get favoriter display name
  SELECT COALESCE(display_name, email) INTO favoriter_name 
  FROM public.profiles WHERE user_id = NEW.user_id;
  
  INSERT INTO public.notifications (user_id, type, title, message, data)
  VALUES (
    vault_owner_id,
    'vault_favorited',
    'Your vault was favorited',
    favoriter_name || ' favorited your vault "' || vault_name || '"',
    jsonb_build_object('vault_id', NEW.vault_id, 'from_user_id', NEW.user_id)
  );
  
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."notify_vault_favorited"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_vault_forked"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  vault_name TEXT;
  vault_owner_id UUID;
  forker_name TEXT;
BEGIN
  -- Get original vault info
  SELECT name, user_id INTO vault_name, vault_owner_id 
  FROM public.vaults WHERE id = NEW.original_vault_id;
  
  -- Don't notify if user forks their own vault
  IF vault_owner_id = NEW.forked_by THEN
    RETURN NEW;
  END IF;
  
  -- Get forker display name
  SELECT COALESCE(display_name, email) INTO forker_name 
  FROM public.profiles WHERE user_id = NEW.forked_by;
  
  INSERT INTO public.notifications (user_id, type, title, message, data)
  VALUES (
    vault_owner_id,
    'vault_forked',
    'Your vault was forked',
    forker_name || ' forked your vault "' || vault_name || '"',
    jsonb_build_object('vault_id', NEW.original_vault_id, 'forked_vault_id', NEW.forked_vault_id, 'from_user_id', NEW.forked_by)
  );
  
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."notify_vault_forked"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_vault_shared"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  vault_name TEXT;
  sharer_name TEXT;
  target_user_id UUID;
BEGIN
  -- Get vault name
  SELECT name INTO vault_name FROM public.vaults WHERE id = NEW.vault_id;

  -- Get sharer display name
  SELECT COALESCE(display_name, email) INTO sharer_name
  FROM public.profiles WHERE user_id = NEW.shared_by;

  -- Determine target user
  IF NEW.shared_with_user_id IS NOT NULL THEN
    target_user_id := NEW.shared_with_user_id;
  ELSE
    -- Lookup user by email
    SELECT id INTO target_user_id FROM auth.users WHERE email = NEW.shared_with_email;
  END IF;

  -- Only create notification if we found a user
  IF target_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, message, data)
    VALUES (
      target_user_id,
      'vault_shared',
      'New vault shared with you',
      sharer_name || ' shared "' || vault_name || '" with you',
      jsonb_build_object('vault_id', NEW.vault_id, 'from_user_id', NEW.shared_by, 'permission', NEW.role)
    );
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."notify_vault_shared"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."paper_edit_syncs"("p_vault_id" "uuid", "p_original_id" "uuid", "p_actor_user_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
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


ALTER FUNCTION "public"."paper_edit_syncs"("p_vault_id" "uuid", "p_original_id" "uuid", "p_actor_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."paper_filter_matches"("paper" "jsonb", "tag_ids" "uuid"[], "vault_ids" "uuid"[], "rule" "jsonb") RETURNS boolean
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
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


ALTER FUNCTION "public"."paper_filter_matches"("paper" "jsonb", "tag_ids" "uuid"[], "vault_ids" "uuid"[], "rule" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."paper_search_matches"("paper" "jsonb", "query" "text") RETURNS boolean
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  SELECT query IS NULL OR btrim(query) = ''
    OR strpos(lower(COALESCE(paper->>'title', '')), lower(query)) > 0
    OR strpos(lower(COALESCE(paper->>'journal', '')), lower(query)) > 0
    OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(paper->'authors', '[]'::jsonb)) AS a
               WHERE strpos(lower(a), lower(query)) > 0);
$$;


ALTER FUNCTION "public"."paper_search_matches"("paper" "jsonb", "query" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."publication_tag_canonical_readable"("p_publication_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.publications AS p
    LEFT JOIN public.vault_papers AS vp ON p.id = vp.publication_id
    LEFT JOIN public.vaults AS v ON vp.vault_id = v.id
    LEFT JOIN public.vault_shares AS vs ON v.id = vs.vault_id AND vs.shared_with_user_id = (SELECT auth.uid())
    WHERE p.id = p_publication_id
      AND (p.user_id = (SELECT auth.uid())
           OR (v.id IS NOT NULL
               AND (v.user_id = (SELECT auth.uid())
                    OR (vs.shared_with_user_id IS NOT NULL AND vs.role IS NOT NULL)
                    OR v.visibility = 'public'))));
$$;


ALTER FUNCTION "public"."publication_tag_canonical_readable"("p_publication_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."publication_tag_canonical_writable"("p_publication_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.publications AS p
    LEFT JOIN public.vault_papers AS vp ON p.id = vp.publication_id
    LEFT JOIN public.vaults AS v ON vp.vault_id = v.id
    LEFT JOIN public.vault_shares AS vs ON v.id = vs.vault_id AND vs.shared_with_user_id = (SELECT auth.uid())
    WHERE p.id = p_publication_id
      AND (p.user_id = (SELECT auth.uid())
           OR (v.id IS NOT NULL
               AND v.archived_at IS NULL
               AND (v.user_id = (SELECT auth.uid())
                    OR (vs.shared_with_user_id IS NOT NULL AND vs.role IS NOT NULL AND vs.role <> 'viewer')))));
$$;


ALTER FUNCTION "public"."publication_tag_canonical_writable"("p_publication_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."publication_tag_tag_allowed"("p_tag_id" "uuid", "p_vault_publication_id" "uuid", "p_publication_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT (p_vault_publication_id IS NOT NULL AND EXISTS (
            SELECT 1
            FROM public.tags AS t
            JOIN public.vault_publications AS vp ON vp.id = p_vault_publication_id
            WHERE t.id = p_tag_id
              AND (t.vault_id = vp.vault_id OR (t.vault_id IS NULL AND t.user_id = (SELECT auth.uid())))))
      OR (p_vault_publication_id IS NULL AND p_publication_id IS NOT NULL AND EXISTS (
            SELECT 1
            FROM public.tags AS t
            WHERE t.id = p_tag_id
              AND (t.user_id = (SELECT auth.uid())
                   OR EXISTS (
                     SELECT 1
                     FROM public.vaults AS v
                     LEFT JOIN public.vault_shares AS vs ON v.id = vs.vault_id AND vs.shared_with_user_id = (SELECT auth.uid())
                     WHERE v.id = t.vault_id
                       AND v.archived_at IS NULL
                       AND (v.user_id = (SELECT auth.uid())
                            OR (vs.shared_with_user_id IS NOT NULL AND vs.role IS NOT NULL AND vs.role <> 'viewer'))))));
$$;


ALTER FUNCTION "public"."publication_tag_tag_allowed"("p_tag_id" "uuid", "p_vault_publication_id" "uuid", "p_publication_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."publication_tag_vault_paper_readable"("p_vault_publication_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.vault_publications AS vp
    LEFT JOIN public.vaults AS v ON vp.vault_id = v.id
    LEFT JOIN public.vault_shares AS vs ON v.id = vs.vault_id AND vs.shared_with_user_id = (SELECT auth.uid())
    WHERE vp.id = p_vault_publication_id
      AND (v.user_id = (SELECT auth.uid())
           OR (vs.shared_with_user_id IS NOT NULL AND vs.role IS NOT NULL)
           OR v.visibility = 'public'));
$$;


ALTER FUNCTION "public"."publication_tag_vault_paper_readable"("p_vault_publication_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."publication_tag_vault_paper_writable"("p_vault_publication_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.vault_publications AS vp
    LEFT JOIN public.vaults AS v ON vp.vault_id = v.id
    LEFT JOIN public.vault_shares AS vs ON v.id = vs.vault_id AND vs.shared_with_user_id = (SELECT auth.uid())
    WHERE vp.id = p_vault_publication_id
      AND v.archived_at IS NULL
      AND (v.user_id = (SELECT auth.uid())
           OR (vs.shared_with_user_id IS NOT NULL AND vs.role IS NOT NULL AND vs.role <> 'viewer')));
$$;


ALTER FUNCTION "public"."publication_tag_vault_paper_writable"("p_vault_publication_id" "uuid") OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."publication_relations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "publication_id" "uuid" NOT NULL,
    "related_publication_id" "uuid" NOT NULL,
    "relation_type" "text" DEFAULT 'related'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid" NOT NULL,
    CONSTRAINT "no_self_reference" CHECK (("publication_id" <> "related_publication_id")),
    CONSTRAINT "publication_relations_relation_type_check" CHECK (("relation_type" = ANY (ARRAY['cites'::"text", 'extends'::"text", 'builds_on'::"text", 'contradicts'::"text", 'reviews'::"text", 'related'::"text"])))
);


ALTER TABLE "public"."publication_relations" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."relations_for_papers"("p_publication_ids" "uuid"[]) RETURNS SETOF "public"."publication_relations"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT r.*
  FROM public.publication_relations AS r
  WHERE (r.publication_id = ANY (p_publication_ids) OR r.related_publication_id = ANY (p_publication_ids))
    AND EXISTS (
      SELECT 1
      FROM public.vault_publications AS vp
      JOIN public.vaults AS v ON v.id = vp.vault_id
      WHERE vp.id IN (r.publication_id, r.related_publication_id)
        AND (v.user_id = (SELECT auth.uid())
             OR v.visibility = 'public'
             OR EXISTS (
               SELECT 1 FROM public.vault_shares AS s
               WHERE s.vault_id = v.id AND s.shared_with_user_id = (SELECT auth.uid()) AND s.role IS NOT NULL)));
$$;


ALTER FUNCTION "public"."relations_for_papers"("p_publication_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."rollup_paper_patch"("p_original_id" "uuid", "p_patch" "jsonb", "p_except_copy_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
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
$$;


ALTER FUNCTION "public"."rollup_paper_patch"("p_original_id" "uuid", "p_patch" "jsonb", "p_except_copy_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_inbox_items_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."set_inbox_items_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."set_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_vault_publication_updated_by"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."set_vault_publication_updated_by"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_vault_sections_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."set_vault_sections_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."shared_vault_ids"() RETURNS "uuid"[]
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT COALESCE(array_agg(DISTINCT s.vault_id), '{}')
  FROM public.vault_shares AS s
  WHERE s.shared_with_user_id = auth.uid()
     OR (s.shared_with_email = (SELECT u.email FROM auth.users AS u WHERE u.id = auth.uid()) AND s.shared_with_user_id IS NULL);
$$;


ALTER FUNCTION "public"."shared_vault_ids"() OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."publication_tags" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "publication_id" "uuid",
    "tag_id" "uuid" NOT NULL,
    "vault_publication_id" "uuid",
    CONSTRAINT "publication_tags_one_id_required_check" CHECK ((("publication_id" IS NOT NULL) OR ("vault_publication_id" IS NOT NULL)))
);


ALTER TABLE "public"."publication_tags" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."tag_links_for_papers"("p_vault_publication_ids" "uuid"[], "p_publication_ids" "uuid"[]) RETURNS SETOF "public"."publication_tags"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  WITH readable_vault_papers AS (
    SELECT vp.id
    FROM public.vault_publications AS vp
    JOIN public.vaults AS v ON v.id = vp.vault_id
    WHERE vp.id = ANY (p_vault_publication_ids)
      AND (v.user_id = (SELECT auth.uid())
           OR v.visibility = 'public'
           OR EXISTS (
             SELECT 1 FROM public.vault_shares AS s
             WHERE s.vault_id = v.id AND s.shared_with_user_id = (SELECT auth.uid()) AND s.role IS NOT NULL))
  ),
  readable_papers AS (
    SELECT p.id FROM public.publications AS p
    WHERE p.id = ANY (p_publication_ids) AND p.user_id = (SELECT auth.uid())
  )
  SELECT pt.*
  FROM public.publication_tags AS pt
  WHERE pt.vault_publication_id = ANY (ARRAY(SELECT id FROM readable_vault_papers))
     OR pt.publication_id = ANY (ARRAY(SELECT id FROM readable_papers));
$$;


ALTER FUNCTION "public"."tag_links_for_papers"("p_vault_publication_ids" "uuid"[], "p_publication_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."take_openalex_budget"("p_bucket_key" "text", "p_cost_usd" numeric, "p_daily_budget_usd" numeric) RETURNS TABLE("allowed" boolean, "spent_usd" numeric)
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
DECLARE
    v_now timestamptz := clock_timestamp();
    v_next_reset timestamptz := date_trunc('day', v_now) + interval '1 day';
    v_reset_at timestamptz;
    v_spent numeric;
BEGIN
    SELECT "obs"."window_reset_at", "obs"."spent_usd" INTO v_reset_at, v_spent
    FROM "public"."openalex_budget_state" AS "obs"
    WHERE "obs"."bucket_key" = p_bucket_key
    FOR UPDATE;

    IF NOT FOUND THEN
        IF p_cost_usd > p_daily_budget_usd THEN
            INSERT INTO "public"."openalex_budget_state" ("bucket_key", "spent_usd", "window_reset_at")
            VALUES (p_bucket_key, 0, v_next_reset);
            RETURN QUERY SELECT false, 0::numeric;
            RETURN;
        END IF;

        INSERT INTO "public"."openalex_budget_state" ("bucket_key", "spent_usd", "window_reset_at")
        VALUES (p_bucket_key, p_cost_usd, v_next_reset);
        RETURN QUERY SELECT true, p_cost_usd;
        RETURN;
    END IF;

    IF v_reset_at <= v_now THEN
        v_spent := 0;
        v_reset_at := v_next_reset;
    END IF;

    IF v_spent + p_cost_usd > p_daily_budget_usd THEN
        UPDATE "public"."openalex_budget_state"
        SET "spent_usd" = v_spent, "window_reset_at" = v_reset_at
        WHERE "bucket_key" = p_bucket_key;
        RETURN QUERY SELECT false, v_spent;
        RETURN;
    END IF;

    UPDATE "public"."openalex_budget_state"
    SET "spent_usd" = v_spent + p_cost_usd, "window_reset_at" = v_reset_at
    WHERE "bucket_key" = p_bucket_key;
    RETURN QUERY SELECT true, v_spent + p_cost_usd;
END;
$$;


ALTER FUNCTION "public"."take_openalex_budget"("p_bucket_key" "text", "p_cost_usd" numeric, "p_daily_budget_usd" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."take_semantic_scholar_rate_limit"("p_bucket_key" "text", "p_max_requests" integer, "p_window_ms" integer) RETURNS TABLE("allowed" boolean, "retry_after_seconds" integer)
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
DECLARE
    v_now timestamptz := clock_timestamp();
    v_reset_at timestamptz;
    v_count integer;
BEGIN
    -- FOR UPDATE serializes concurrent callers on this one row. That's the
    -- whole point: it's the only thing that can coordinate across Netlify's
    -- independent, memory-isolated function instances. Contention is not a
    -- concern at Semantic Scholar's own per-key rate (on the order of one
    -- request per second) -- this row is touched far less often than that.
    SELECT "window_reset_at", "request_count" INTO v_reset_at, v_count
    FROM "public"."semantic_scholar_rate_limit_state"
    WHERE "bucket_key" = p_bucket_key
    FOR UPDATE;

    IF NOT FOUND THEN
        INSERT INTO "public"."semantic_scholar_rate_limit_state" ("bucket_key", "request_count", "window_reset_at")
        VALUES (p_bucket_key, 1, v_now + make_interval(secs => p_window_ms / 1000.0));
        RETURN QUERY SELECT true, 0;
        RETURN;
    END IF;

    IF v_reset_at <= v_now THEN
        UPDATE "public"."semantic_scholar_rate_limit_state"
        SET "request_count" = 1, "window_reset_at" = v_now + make_interval(secs => p_window_ms / 1000.0)
        WHERE "bucket_key" = p_bucket_key;
        RETURN QUERY SELECT true, 0;
        RETURN;
    END IF;

    IF v_count >= p_max_requests THEN
        RETURN QUERY SELECT false, GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_reset_at - v_now)))::integer);
        RETURN;
    END IF;

    UPDATE "public"."semantic_scholar_rate_limit_state"
    SET "request_count" = "request_count" + 1
    WHERE "bucket_key" = p_bucket_key;
    RETURN QUERY SELECT true, 0;
END;
$$;


ALTER FUNCTION "public"."take_semantic_scholar_rate_limit"("p_bucket_key" "text", "p_max_requests" integer, "p_window_ms" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_publication"("p_publication_id" "uuid", "p_patch" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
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


ALTER FUNCTION "public"."update_publication"("p_publication_id" "uuid", "p_patch" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_tag_depth"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NEW.parent_id IS NULL THEN
    NEW.depth := 0;
  ELSE
    SELECT depth + 1 INTO NEW.depth FROM public.tags WHERE id = NEW.parent_id;
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."update_tag_depth"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_updated_at_column"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."update_updated_at_column"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_vault_publication"("p_vault_publication_id" "uuid", "p_patch" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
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


ALTER FUNCTION "public"."update_vault_publication"("p_vault_publication_id" "uuid", "p_patch" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_vault_publication_with_rollup"("p_vault_publication_id" "uuid", "p_vault_id" "uuid", "p_patch" "jsonb", "p_actor_user_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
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
$$;


ALTER FUNCTION "public"."update_vault_publication_with_rollup"("p_vault_publication_id" "uuid", "p_vault_id" "uuid", "p_patch" "jsonb", "p_actor_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."user_can_access_vault"("p_vault_uuid" "uuid", "p_required_permission" "text" DEFAULT 'viewer'::"text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  vault_owner_id UUID;
  user_share_permission TEXT;
BEGIN
  -- Check if user is vault owner (most direct check)
  SELECT user_id INTO vault_owner_id FROM vaults WHERE id = p_vault_uuid;
  IF vault_owner_id = auth.uid() THEN RETURN TRUE; END IF;

  -- Check share permissions
  SELECT role INTO user_share_permission
  FROM vault_shares
  WHERE vault_id = p_vault_uuid
  AND (shared_with_user_id = auth.uid()
       OR (shared_with_email = (SELECT email FROM auth.users WHERE id = auth.uid()) AND shared_with_user_id IS NULL));

  -- Check if user has required permission level
  IF p_required_permission = 'viewer' AND user_share_permission IN ('viewer', 'editor', 'owner') THEN RETURN TRUE; END IF;
  IF p_required_permission = 'editor' AND user_share_permission IN ('editor', 'owner') THEN RETURN TRUE; END IF;
  IF p_required_permission = 'owner' AND user_share_permission = 'owner' THEN RETURN TRUE; END IF;

  -- A public vault can be viewed by anyone; it grants nothing more.
  IF p_required_permission = 'viewer'
     AND EXISTS (SELECT 1 FROM vaults WHERE id = p_vault_uuid AND visibility = 'public') THEN RETURN TRUE; END IF;

  RETURN FALSE;
END;
$$;


ALTER FUNCTION "public"."user_can_access_vault"("p_vault_uuid" "uuid", "p_required_permission" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."validate_username"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
BEGIN
  IF NEW.username IS NOT NULL THEN
    IF LENGTH(NEW.username) < 3 OR LENGTH(NEW.username) > 30 THEN
      RAISE EXCEPTION 'Username must be between 3 and 30 characters';
    END IF;
    IF NEW.username !~ '^[a-zA-Z0-9_]+$' THEN
      RAISE EXCEPTION 'Username can only contain letters, numbers, and underscores';
    END IF;
  END IF;
  RETURN NEW;
END;
$_$;


ALTER FUNCTION "public"."validate_username"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."vault_paper_ids"("p_vault_id" "uuid", "p_query" "text" DEFAULT NULL::"text", "p_filters" "jsonb" DEFAULT '[]'::"jsonb") RETURNS "uuid"[]
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  SELECT COALESCE(array_agg(m), '{}') FROM public.vault_paper_matches(p_vault_id, p_query, p_filters) AS m;
$$;


ALTER FUNCTION "public"."vault_paper_ids"("p_vault_id" "uuid", "p_query" "text", "p_filters" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."vault_paper_matches"("p_vault_id" "uuid", "p_query" "text" DEFAULT NULL::"text", "p_filters" "jsonb" DEFAULT '[]'::"jsonb") RETURNS SETOF "uuid"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
DECLARE
  rules jsonb := COALESCE(p_filters, '[]'::jsonb);
  vp_ids uuid[];
  needs_vaults boolean;
BEGIN
  SELECT COALESCE(array_agg(vp.id), '{}') INTO vp_ids FROM public.vault_publications AS vp WHERE vp.vault_id = p_vault_id;
  needs_vaults := EXISTS (SELECT 1 FROM jsonb_array_elements(rules) AS r WHERE r->>'field' = 'vault');
  RETURN QUERY
  WITH tags AS (
    SELECT pt.vault_publication_id AS id, array_agg(pt.tag_id) AS tag_ids
    FROM public.tag_links_for_papers(vp_ids, '{}') AS pt
    WHERE jsonb_array_length(rules) > 0
    GROUP BY pt.vault_publication_id
  )
  SELECT vp.id
  FROM public.vault_publications AS vp
  LEFT JOIN tags ON tags.id = vp.id
  WHERE vp.vault_id = p_vault_id
    AND public.paper_search_matches(to_jsonb(vp), p_query)
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(rules) AS rule
      WHERE NOT public.paper_filter_matches(
        to_jsonb(vp),
        tags.tag_ids,
        CASE WHEN needs_vaults THEN ARRAY(
          SELECT DISTINCT o.vault_id FROM public.vault_publications AS o
          WHERE o.id = vp.id OR (vp.original_publication_id IS NOT NULL AND o.original_publication_id = vp.original_publication_id))
        END,
        rule));
END;
$$;


ALTER FUNCTION "public"."vault_paper_matches"("p_vault_id" "uuid", "p_query" "text", "p_filters" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."vault_publication_sync_source"("p_vault_publication_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT COALESCE((
    SELECT jsonb_build_object(
      'synced', true,
      'owner', jsonb_build_object('display_name', pr.display_name, 'username', pr.username))
    FROM public.vault_publications AS vp
    JOIN public.vaults AS v ON v.id = vp.vault_id
    JOIN public.publications AS p ON p.id = vp.original_publication_id
    LEFT JOIN public.profiles AS pr ON pr.user_id = p.user_id
    WHERE vp.id = p_vault_publication_id
      AND v.user_id = (SELECT auth.uid())
      AND p.user_id <> (SELECT auth.uid())
      AND NOT EXISTS (SELECT 1 FROM public.vault_forks AS f WHERE f.forked_vault_id = v.id)),
    jsonb_build_object('synced', false, 'owner', NULL));
$$;


ALTER FUNCTION "public"."vault_publication_sync_source"("p_vault_publication_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."vault_tag_counts"("p_vault_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  SELECT COALESCE(jsonb_object_agg(c.tag_id, c.n), '{}'::jsonb) FROM (
    SELECT pt.tag_id, count(DISTINCT pt.vault_publication_id) AS n
    FROM public.tag_links_for_papers(
      ARRAY(SELECT vp.id FROM public.vault_publications AS vp WHERE vp.vault_id = p_vault_id), '{}') AS pt
    GROUP BY pt.tag_id) AS c;
$$;


ALTER FUNCTION "public"."vault_tag_counts"("p_vault_id" "uuid") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."api_key_vaults" (
    "api_key_id" "uuid" NOT NULL,
    "vault_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."api_key_vaults" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."api_keys" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "owner_user_id" "uuid" NOT NULL,
    "label" "text" NOT NULL,
    "key_prefix" "text" NOT NULL,
    "key_hash" "text" NOT NULL,
    "scopes" "text"[] NOT NULL,
    "description" "text",
    "expires_at" timestamp with time zone,
    "revoked_at" timestamp with time zone,
    "last_used_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    CONSTRAINT "api_keys_scopes_check" CHECK (("cardinality"("scopes") > 0)),
    CONSTRAINT "api_keys_scopes_include_read" CHECK ((('vaults:read'::"text" = ANY ("scopes")) IS TRUE))
);


ALTER TABLE "public"."api_keys" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."api_request_audit_logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "api_key_id" "uuid",
    "owner_user_id" "uuid",
    "request_id" "uuid" NOT NULL,
    "method" "text" NOT NULL,
    "path" "text" NOT NULL,
    "response_status" integer NOT NULL,
    "vault_id" "uuid",
    "ip_address" "text",
    "user_agent" "text",
    "duration_ms" integer,
    "metadata" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."api_request_audit_logs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."inbox_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "source_type" "text" NOT NULL,
    "source_ref" "text" NOT NULL,
    "parsed_fields" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "suggested_vault_id" "uuid",
    "suggested_tag_ids" "uuid"[],
    "duplicate_of_publication_id" "uuid",
    "filed_publication_id" "uuid",
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "inbox_items_source_type_check" CHECK (("source_type" = ANY (ARRAY['doi'::"text", 'arxiv'::"text", 's2_url'::"text", 'bibtex'::"text", 'pdf'::"text", 'manual'::"text"]))),
    CONSTRAINT "inbox_items_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'accepted'::"text", 'rejected'::"text", 'merged'::"text"])))
);

ALTER TABLE ONLY "public"."inbox_items" REPLICA IDENTITY FULL;


ALTER TABLE "public"."inbox_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."notifications" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "type" "text" NOT NULL,
    "title" "text" NOT NULL,
    "message" "text",
    "data" "jsonb",
    "read" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."notifications" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."openalex_budget_state" (
    "bucket_key" "text" NOT NULL,
    "spent_usd" numeric DEFAULT 0 NOT NULL,
    "window_reset_at" timestamp with time zone NOT NULL
);


ALTER TABLE "public"."openalex_budget_state" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "display_name" "text",
    "email" "text",
    "avatar_url" "text",
    "username" "text",
    "bio" "text",
    "github_url" "text",
    "linkedin_url" "text",
    "bluesky_url" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "is_setup" boolean DEFAULT false NOT NULL,
    CONSTRAINT "profiles_bluesky_url_http" CHECK ((("bluesky_url" IS NULL) OR ("bluesky_url" ~* '^https?://'::"text"))),
    CONSTRAINT "profiles_github_url_http" CHECK ((("github_url" IS NULL) OR ("github_url" ~* '^https?://'::"text"))),
    CONSTRAINT "profiles_linkedin_url_http" CHECK ((("linkedin_url" IS NULL) OR ("linkedin_url" ~* '^https?://'::"text")))
);


ALTER TABLE "public"."profiles" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."publication_pdf_assets" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "publication_id" "uuid",
    "vault_publication_id" "uuid",
    "storage_provider" "text" DEFAULT 'google_drive'::"text" NOT NULL,
    "source_pdf_url" "text",
    "stored_pdf_url" "text",
    "stored_file_id" "text",
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "error_message" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."publication_pdf_assets" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."publications" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "title" "text" NOT NULL,
    "authors" "text"[] DEFAULT '{}'::"text"[],
    "year" integer,
    "journal" "text",
    "volume" "text",
    "issue" "text",
    "pages" "text",
    "doi" "text",
    "url" "text",
    "abstract" "text",
    "pdf_url" "text",
    "bibtex_key" "text",
    "publication_type" "text" DEFAULT 'article'::"text",
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "booktitle" "text",
    "chapter" "text",
    "edition" "text",
    "editor" "text"[] DEFAULT '{}'::"text"[],
    "howpublished" "text",
    "institution" "text",
    "number" "text",
    "organization" "text",
    "publisher" "text",
    "school" "text",
    "series" "text",
    "type" "text",
    "eid" "text",
    "isbn" "text",
    "issn" "text",
    "keywords" "text"[] DEFAULT '{}'::"text"[],
    "reading_state" "text" DEFAULT 'unread'::"text" NOT NULL,
    "important" boolean DEFAULT false NOT NULL,
    CONSTRAINT "publications_reading_state_check" CHECK (("reading_state" = ANY (ARRAY['unread'::"text", 'skimmed'::"text", 'read'::"text"])))
);


ALTER TABLE "public"."publications" OWNER TO "postgres";


COMMENT ON COLUMN "public"."publications"."booktitle" IS 'Title of a book, part of which is being cited';



COMMENT ON COLUMN "public"."publications"."chapter" IS 'A chapter (or section) number';



COMMENT ON COLUMN "public"."publications"."edition" IS 'The edition of a book';



COMMENT ON COLUMN "public"."publications"."editor" IS 'Editor(s) of the book or collection';



COMMENT ON COLUMN "public"."publications"."howpublished" IS 'How something strange has been published';



COMMENT ON COLUMN "public"."publications"."institution" IS 'The sponsoring institution of a technical report';



COMMENT ON COLUMN "public"."publications"."number" IS 'The number of a journal, magazine, technical report, or work in a series';



COMMENT ON COLUMN "public"."publications"."organization" IS 'The organization that sponsors a conference or publishes a manual';



COMMENT ON COLUMN "public"."publications"."publisher" IS 'The publisher name';



COMMENT ON COLUMN "public"."publications"."school" IS 'The name of the academic institution where a thesis was written';



COMMENT ON COLUMN "public"."publications"."series" IS 'The name of a series or set of books';



COMMENT ON COLUMN "public"."publications"."type" IS 'The type of a technical report or thesis';



COMMENT ON COLUMN "public"."publications"."eid" IS 'Electronic identifier for electronic journals';



COMMENT ON COLUMN "public"."publications"."isbn" IS 'International Standard Book Number';



COMMENT ON COLUMN "public"."publications"."issn" IS 'International Standard Serial Number';



COMMENT ON COLUMN "public"."publications"."keywords" IS 'Keywords for searching or annotation';



COMMENT ON COLUMN "public"."publications"."reading_state" IS 'Personal reading-progress tracker: unread, skimmed, or read. Independent per row, never synced across vault copies.';



COMMENT ON COLUMN "public"."publications"."important" IS 'User-starred importance flag, orthogonal to reading_state.';



CREATE TABLE IF NOT EXISTS "public"."semantic_scholar_rate_limit_state" (
    "bucket_key" "text" NOT NULL,
    "request_count" integer DEFAULT 0 NOT NULL,
    "window_reset_at" timestamp with time zone NOT NULL
);


ALTER TABLE "public"."semantic_scholar_rate_limit_state" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."smart_collections" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "color" "text",
    "filters" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "description" "text"
);


ALTER TABLE "public"."smart_collections" OWNER TO "postgres";


COMMENT ON TABLE "public"."smart_collections" IS 'Owner-only saved filter rule sets. filters is a PublicationFilter[] (see FilterBuilder.tsx), matched live against the cross-vault publication set -- no membership is persisted here.';



COMMENT ON COLUMN "public"."smart_collections"."description" IS 'Optional free-text note on what this collection is for. Purely descriptive -- never used in matching.';



CREATE TABLE IF NOT EXISTS "public"."tags" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "color" "text" DEFAULT '#6366f1'::"text",
    "parent_id" "uuid",
    "depth" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "vault_id" "uuid"
);


ALTER TABLE "public"."tags" OWNER TO "postgres";


COMMENT ON TABLE "public"."tags" IS 'Tags can be user-scoped (for personal vaults) or vault-scoped (for shared vaults).';



COMMENT ON COLUMN "public"."tags"."color" IS 'User-chosen hex color for tag display. Defaults to indigo.';



COMMENT ON COLUMN "public"."tags"."vault_id" IS 'References to vault this tag belongs to. NULL for user-scoped tags, UUID for vault-scoped tags.';



CREATE TABLE IF NOT EXISTS "public"."user_google_drive_links" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "google_drive_email" "text",
    "encrypted_refresh_token" "text" NOT NULL,
    "scope" "text",
    "drive_folder_id" "text",
    "drive_folder_name" "text",
    "drive_folder_status" "text" DEFAULT 'pending_creation'::"text" NOT NULL,
    "last_linked_at" timestamp with time zone,
    "last_checked_at" timestamp with time zone,
    "last_error" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."user_google_drive_links" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_provider_keys" (
    "user_id" "uuid" NOT NULL,
    "provider" "text" NOT NULL,
    "encrypted_key" "text" NOT NULL,
    "key_hint" "text" NOT NULL,
    "status" "text" DEFAULT 'ok'::"text" NOT NULL,
    "last_error" "text",
    "last_used_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "user_provider_keys_key_hint_check" CHECK (("char_length"("key_hint") <= 8)),
    CONSTRAINT "user_provider_keys_provider_check" CHECK (("provider" = ANY (ARRAY['semantic_scholar'::"text", 'openalex'::"text"]))),
    CONSTRAINT "user_provider_keys_status_check" CHECK (("status" = ANY (ARRAY['ok'::"text", 'failing'::"text"])))
);


ALTER TABLE "public"."user_provider_keys" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."vault_access_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "vault_id" "uuid",
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "timezone"('utc'::"text", "now"()),
    "updated_at" timestamp with time zone DEFAULT "timezone"('utc'::"text", "now"()),
    "requester_email" "text",
    "requester_name" "text",
    "note" "text",
    "requester_id" "uuid" NOT NULL,
    "requested_role" "public"."vault_permission" DEFAULT 'viewer'::"public"."vault_permission" NOT NULL
);


ALTER TABLE "public"."vault_access_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."vault_favorites" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "vault_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."vault_favorites" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."vault_forks" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "original_vault_id" "uuid",
    "forked_vault_id" "uuid" NOT NULL,
    "forked_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."vault_forks" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."vault_papers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "vault_id" "uuid" NOT NULL,
    "publication_id" "uuid" NOT NULL,
    "added_by" "uuid" NOT NULL,
    "added_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."vault_papers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."vault_publications" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "vault_id" "uuid" NOT NULL,
    "original_publication_id" "uuid",
    "title" "text" NOT NULL,
    "authors" "text"[] DEFAULT '{}'::"text"[],
    "year" integer,
    "journal" "text",
    "volume" "text",
    "issue" "text",
    "pages" "text",
    "doi" "text",
    "url" "text",
    "abstract" "text",
    "pdf_url" "text",
    "bibtex_key" "text",
    "publication_type" "text",
    "notes" "text",
    "booktitle" "text",
    "chapter" "text",
    "edition" "text",
    "editor" "text"[],
    "howpublished" "text",
    "institution" "text",
    "number" "text",
    "organization" "text",
    "publisher" "text",
    "school" "text",
    "series" "text",
    "type" "text",
    "eid" "text",
    "isbn" "text",
    "issn" "text",
    "keywords" "text"[],
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "created_by" "uuid",
    "version" integer DEFAULT 1,
    "updated_by" "uuid",
    "reading_state" "text" DEFAULT 'unread'::"text" NOT NULL,
    "important" boolean DEFAULT false NOT NULL,
    "section_id" "uuid",
    "section_position" integer DEFAULT 0 NOT NULL,
    "featured" boolean DEFAULT false NOT NULL,
    "featured_note" "text",
    "detached_at" timestamp with time zone,
    CONSTRAINT "vault_publications_reading_state_check" CHECK (("reading_state" = ANY (ARRAY['unread'::"text", 'skimmed'::"text", 'read'::"text"])))
);

ALTER TABLE ONLY "public"."vault_publications" REPLICA IDENTITY FULL;


ALTER TABLE "public"."vault_publications" OWNER TO "postgres";


COMMENT ON COLUMN "public"."vault_publications"."updated_by" IS 'The user who last updated this vault publication';



COMMENT ON COLUMN "public"."vault_publications"."reading_state" IS 'Personal reading-progress tracker: unread, skimmed, or read. Independent per vault copy, never synced across sibling copies or the canonical row.';



COMMENT ON COLUMN "public"."vault_publications"."important" IS 'User-starred importance flag, orthogonal to reading_state.';



COMMENT ON COLUMN "public"."vault_publications"."detached_at" IS 'When this copy was detached from the shared paper it followed (detach_vault_publication); null if never.';



CREATE TABLE IF NOT EXISTS "public"."vault_sections" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "vault_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "position" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."vault_sections" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."vault_shares" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "vault_id" "uuid" NOT NULL,
    "shared_with_email" "text",
    "shared_with_user_id" "uuid",
    "shared_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "role" "public"."vault_permission" DEFAULT 'viewer'::"public"."vault_permission" NOT NULL,
    "shared_with_name" "text",
    CONSTRAINT "vault_shares_role_check" CHECK (("role" = ANY (ARRAY['viewer'::"public"."vault_permission", 'editor'::"public"."vault_permission", 'owner'::"public"."vault_permission"])))
);


ALTER TABLE "public"."vault_shares" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."vault_stats" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "vault_id" "uuid" NOT NULL,
    "view_count" integer DEFAULT 0,
    "download_count" integer DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."vault_stats" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."vaults" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "color" "text" DEFAULT '#6366f1'::"text",
    "public_slug" "text",
    "category" "text",
    "abstract" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "visibility" "public"."vault_visibility" DEFAULT 'private'::"public"."vault_visibility" NOT NULL,
    "archived_at" timestamp with time zone,
    CONSTRAINT "vaults_visibility_check" CHECK (("visibility" = ANY (ARRAY['private'::"public"."vault_visibility", 'protected'::"public"."vault_visibility", 'public'::"public"."vault_visibility"])))
);


ALTER TABLE "public"."vaults" OWNER TO "postgres";


ALTER TABLE ONLY "public"."api_key_vaults"
    ADD CONSTRAINT "api_key_vaults_pkey" PRIMARY KEY ("api_key_id", "vault_id");



ALTER TABLE ONLY "public"."api_keys"
    ADD CONSTRAINT "api_keys_key_hash_key" UNIQUE ("key_hash");



ALTER TABLE ONLY "public"."api_keys"
    ADD CONSTRAINT "api_keys_key_prefix_key" UNIQUE ("key_prefix");



ALTER TABLE ONLY "public"."api_keys"
    ADD CONSTRAINT "api_keys_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."api_request_audit_logs"
    ADD CONSTRAINT "api_request_audit_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."inbox_items"
    ADD CONSTRAINT "inbox_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."openalex_budget_state"
    ADD CONSTRAINT "openalex_budget_state_pkey" PRIMARY KEY ("bucket_key");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_user_id_key" UNIQUE ("user_id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_username_key" UNIQUE ("username");



ALTER TABLE ONLY "public"."publication_pdf_assets"
    ADD CONSTRAINT "publication_pdf_assets_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."publication_pdf_assets"
    ADD CONSTRAINT "publication_pdf_assets_vault_publication_id_storage_provide_key" UNIQUE ("vault_publication_id", "storage_provider");



ALTER TABLE ONLY "public"."publication_relations"
    ADD CONSTRAINT "publication_relations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."publication_tags"
    ADD CONSTRAINT "publication_tags_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."publications"
    ADD CONSTRAINT "publications_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."semantic_scholar_rate_limit_state"
    ADD CONSTRAINT "semantic_scholar_rate_limit_state_pkey" PRIMARY KEY ("bucket_key");



ALTER TABLE ONLY "public"."smart_collections"
    ADD CONSTRAINT "smart_collections_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tags"
    ADD CONSTRAINT "tags_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tags"
    ADD CONSTRAINT "tags_vault_name_unique" UNIQUE ("vault_id", "name");



ALTER TABLE ONLY "public"."publication_relations"
    ADD CONSTRAINT "unique_relation" UNIQUE ("publication_id", "related_publication_id");



ALTER TABLE ONLY "public"."vault_access_requests"
    ADD CONSTRAINT "unique_vault_requester_id" UNIQUE ("vault_id", "requester_id");



ALTER TABLE ONLY "public"."user_google_drive_links"
    ADD CONSTRAINT "user_google_drive_links_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."user_google_drive_links"
    ADD CONSTRAINT "user_google_drive_links_user_id_key" UNIQUE ("user_id");



ALTER TABLE ONLY "public"."user_provider_keys"
    ADD CONSTRAINT "user_provider_keys_pkey" PRIMARY KEY ("user_id", "provider");



ALTER TABLE ONLY "public"."vault_access_requests"
    ADD CONSTRAINT "vault_access_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vault_favorites"
    ADD CONSTRAINT "vault_favorites_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vault_favorites"
    ADD CONSTRAINT "vault_favorites_vault_id_user_id_key" UNIQUE ("vault_id", "user_id");



ALTER TABLE ONLY "public"."vault_forks"
    ADD CONSTRAINT "vault_forks_forked_vault_id_key" UNIQUE ("forked_vault_id");



ALTER TABLE ONLY "public"."vault_forks"
    ADD CONSTRAINT "vault_forks_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vault_papers"
    ADD CONSTRAINT "vault_papers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vault_papers"
    ADD CONSTRAINT "vault_papers_vault_id_publication_id_key" UNIQUE ("vault_id", "publication_id");



ALTER TABLE ONLY "public"."vault_publications"
    ADD CONSTRAINT "vault_publications_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vault_sections"
    ADD CONSTRAINT "vault_sections_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vault_shares"
    ADD CONSTRAINT "vault_shares_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vault_stats"
    ADD CONSTRAINT "vault_stats_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vault_stats"
    ADD CONSTRAINT "vault_stats_vault_id_key" UNIQUE ("vault_id");



ALTER TABLE ONLY "public"."vaults"
    ADD CONSTRAINT "vaults_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vaults"
    ADD CONSTRAINT "vaults_public_slug_key" UNIQUE ("public_slug");



CREATE INDEX "idx_api_key_vaults_vault_id" ON "public"."api_key_vaults" USING "btree" ("vault_id");



CREATE INDEX "idx_api_keys_active" ON "public"."api_keys" USING "btree" ("owner_user_id", "revoked_at", "expires_at");



CREATE INDEX "idx_api_keys_created_by" ON "public"."api_keys" USING "btree" ("created_by");



CREATE INDEX "idx_api_keys_owner_user_id" ON "public"."api_keys" USING "btree" ("owner_user_id");



CREATE INDEX "idx_api_request_audit_logs_api_key_id" ON "public"."api_request_audit_logs" USING "btree" ("api_key_id", "created_at" DESC);



CREATE INDEX "idx_api_request_audit_logs_owner_user_id" ON "public"."api_request_audit_logs" USING "btree" ("owner_user_id", "created_at" DESC);



CREATE INDEX "idx_api_request_audit_logs_vault_id" ON "public"."api_request_audit_logs" USING "btree" ("vault_id", "created_at" DESC);



CREATE INDEX "idx_notifications_read" ON "public"."notifications" USING "btree" ("user_id", "read");



CREATE INDEX "idx_notifications_user_id" ON "public"."notifications" USING "btree" ("user_id");



CREATE INDEX "idx_profiles_username" ON "public"."profiles" USING "btree" ("username");



CREATE INDEX "idx_publication_pdf_assets_user_id" ON "public"."publication_pdf_assets" USING "btree" ("user_id");



CREATE INDEX "idx_publication_pdf_assets_vault_publication_id" ON "public"."publication_pdf_assets" USING "btree" ("vault_publication_id");



CREATE INDEX "idx_publication_relations_publication" ON "public"."publication_relations" USING "btree" ("publication_id");



CREATE INDEX "idx_publication_relations_related" ON "public"."publication_relations" USING "btree" ("related_publication_id");



CREATE INDEX "idx_publication_tags_tag_id" ON "public"."publication_tags" USING "btree" ("tag_id");



CREATE INDEX "idx_publication_tags_vault_publication_id" ON "public"."publication_tags" USING "btree" ("vault_publication_id");



CREATE INDEX "idx_publications_user_id" ON "public"."publications" USING "btree" ("user_id");



CREATE INDEX "idx_tags_parent_id" ON "public"."tags" USING "btree" ("parent_id");



CREATE INDEX "idx_tags_user_id" ON "public"."tags" USING "btree" ("user_id");



CREATE INDEX "idx_tags_vault_id" ON "public"."tags" USING "btree" ("vault_id");



CREATE UNIQUE INDEX "idx_tags_vault_name_unique" ON "public"."tags" USING "btree" ("vault_id", "name") WHERE ("vault_id" IS NOT NULL);



CREATE UNIQUE INDEX "idx_unique_pending_requester_email" ON "public"."vault_access_requests" USING "btree" ("vault_id", "requester_email") WHERE (("status" = 'pending'::"text") AND ("requester_email" IS NOT NULL));



CREATE INDEX "idx_vault_access_requests_requester_id" ON "public"."vault_access_requests" USING "btree" ("requester_id");



CREATE INDEX "idx_vault_access_requests_vault_id" ON "public"."vault_access_requests" USING "btree" ("vault_id");



CREATE INDEX "idx_vault_favorites_user" ON "public"."vault_favorites" USING "btree" ("user_id");



CREATE INDEX "idx_vault_favorites_vault" ON "public"."vault_favorites" USING "btree" ("vault_id");



CREATE INDEX "idx_vault_forks_original" ON "public"."vault_forks" USING "btree" ("original_vault_id");



CREATE INDEX "idx_vault_papers_added_by" ON "public"."vault_papers" USING "btree" ("added_by");



CREATE INDEX "idx_vault_papers_publication_id" ON "public"."vault_papers" USING "btree" ("publication_id");



CREATE INDEX "idx_vault_papers_vault_id" ON "public"."vault_papers" USING "btree" ("vault_id");



CREATE INDEX "idx_vault_publications_created_by" ON "public"."vault_publications" USING "btree" ("created_by");



CREATE INDEX "idx_vault_publications_keyword_topics" ON "public"."vault_publications" USING "gin" ("public"."codex_keyword_topics"("keywords"));



CREATE INDEX "idx_vault_publications_original_id" ON "public"."vault_publications" USING "btree" ("original_publication_id");



CREATE INDEX "idx_vault_publications_updated_by" ON "public"."vault_publications" USING "btree" ("updated_by");



CREATE INDEX "idx_vault_publications_vault_created" ON "public"."vault_publications" USING "btree" ("vault_id", "created_at" DESC, "id" DESC);



CREATE INDEX "idx_vault_publications_vault_id" ON "public"."vault_publications" USING "btree" ("vault_id");



CREATE INDEX "idx_vault_shares_role" ON "public"."vault_shares" USING "btree" ("role");



CREATE INDEX "idx_vault_shares_shared_by" ON "public"."vault_shares" USING "btree" ("shared_by");



CREATE INDEX "idx_vault_shares_user_id" ON "public"."vault_shares" USING "btree" ("shared_with_user_id");



CREATE INDEX "idx_vault_shares_vault_id" ON "public"."vault_shares" USING "btree" ("vault_id");



CREATE INDEX "idx_vaults_public_slug" ON "public"."vaults" USING "btree" ("public_slug") WHERE ("public_slug" IS NOT NULL);



CREATE INDEX "idx_vaults_public_updated" ON "public"."vaults" USING "btree" ("updated_at" DESC, "id" DESC) WHERE ("visibility" = 'public'::"public"."vault_visibility");



CREATE INDEX "idx_vaults_user_id" ON "public"."vaults" USING "btree" ("user_id");



CREATE INDEX "idx_vaults_visibility" ON "public"."vaults" USING "btree" ("visibility");



CREATE INDEX "inbox_items_user_status_idx" ON "public"."inbox_items" USING "btree" ("user_id", "status", "sort_order", "created_at");



CREATE UNIQUE INDEX "publication_pdf_assets_publication_storage_provider_key" ON "public"."publication_pdf_assets" USING "btree" ("publication_id", "storage_provider") WHERE (("publication_id" IS NOT NULL) AND ("vault_publication_id" IS NULL));



CREATE UNIQUE INDEX "publication_tags_publication_id_tag_id_idx" ON "public"."publication_tags" USING "btree" ("publication_id", "tag_id") WHERE ("publication_id" IS NOT NULL);



CREATE UNIQUE INDEX "publication_tags_vault_publication_id_tag_id_idx" ON "public"."publication_tags" USING "btree" ("vault_publication_id", "tag_id") WHERE ("vault_publication_id" IS NOT NULL);



CREATE OR REPLACE TRIGGER "clear_approved_request_for_removed_share" AFTER DELETE ON "public"."vault_shares" FOR EACH ROW EXECUTE FUNCTION "public"."clear_approved_request_for_removed_share"();



CREATE OR REPLACE TRIGGER "enforce_forked_vaults_public" BEFORE UPDATE ON "public"."vaults" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_forked_vaults_public"();



CREATE OR REPLACE TRIGGER "inbox_items_set_updated_at" BEFORE UPDATE ON "public"."inbox_items" FOR EACH ROW EXECUTE FUNCTION "public"."set_inbox_items_updated_at"();



CREATE OR REPLACE TRIGGER "link_vault_share_to_account" BEFORE INSERT OR UPDATE OF "shared_with_email", "shared_with_user_id" ON "public"."vault_shares" FOR EACH ROW EXECUTE FUNCTION "public"."link_vault_share_to_account"();



CREATE OR REPLACE TRIGGER "on_vault_favorited" AFTER INSERT ON "public"."vault_favorites" FOR EACH ROW EXECUTE FUNCTION "public"."notify_vault_favorited"();



CREATE OR REPLACE TRIGGER "on_vault_forked" AFTER INSERT ON "public"."vault_forks" FOR EACH ROW EXECUTE FUNCTION "public"."notify_vault_forked"();



CREATE OR REPLACE TRIGGER "on_vault_shared" AFTER INSERT ON "public"."vault_shares" FOR EACH ROW EXECUTE FUNCTION "public"."notify_vault_shared"();



CREATE OR REPLACE TRIGGER "publication_pdf_assets_updated_at" BEFORE UPDATE ON "public"."publication_pdf_assets" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "publication_relations_broadcast" AFTER INSERT OR DELETE OR UPDATE ON "public"."publication_relations" FOR EACH ROW EXECUTE FUNCTION "public"."broadcast_vault_paper_change"();



CREATE OR REPLACE TRIGGER "publication_relations_keep_created_by" BEFORE UPDATE ON "public"."publication_relations" FOR EACH ROW EXECUTE FUNCTION "public"."keep_relation_created_by"();



CREATE OR REPLACE TRIGGER "publication_tags_broadcast" AFTER INSERT OR DELETE OR UPDATE ON "public"."publication_tags" FOR EACH ROW EXECUTE FUNCTION "public"."broadcast_vault_paper_change"();



CREATE OR REPLACE TRIGGER "trg_notify_vault_access_requested" AFTER INSERT ON "public"."vault_access_requests" FOR EACH ROW EXECUTE FUNCTION "public"."notify_vault_access_requested"();



CREATE OR REPLACE TRIGGER "trg_notify_vault_access_status_changed" AFTER UPDATE OF "status" ON "public"."vault_access_requests" FOR EACH ROW WHEN (("old"."status" IS DISTINCT FROM "new"."status")) EXECUTE FUNCTION "public"."notify_vault_access_status_changed"();



CREATE OR REPLACE TRIGGER "trigger_update_tag_depth" BEFORE INSERT OR UPDATE OF "parent_id" ON "public"."tags" FOR EACH ROW EXECUTE FUNCTION "public"."update_tag_depth"();



CREATE OR REPLACE TRIGGER "update_profiles_updated_at" BEFORE UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_publications_updated_at" BEFORE UPDATE ON "public"."publications" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_vaults_updated_at" BEFORE UPDATE ON "public"."vaults" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "user_google_drive_links_updated_at" BEFORE UPDATE ON "public"."user_google_drive_links" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "user_provider_keys_updated_at" BEFORE UPDATE ON "public"."user_provider_keys" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "validate_username_trigger" BEFORE INSERT OR UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."validate_username"();



CREATE OR REPLACE TRIGGER "vault_archive_immutability" BEFORE UPDATE ON "public"."vaults" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_vault_archive_immutability"();



CREATE OR REPLACE TRIGGER "vault_publications_section_owner_only" BEFORE UPDATE ON "public"."vault_publications" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_vault_section_owner_only"();



CREATE OR REPLACE TRIGGER "vault_publications_set_updated_by" BEFORE UPDATE ON "public"."vault_publications" FOR EACH ROW EXECUTE FUNCTION "public"."set_vault_publication_updated_by"();



CREATE OR REPLACE TRIGGER "vault_sections_set_updated_at" BEFORE UPDATE ON "public"."vault_sections" FOR EACH ROW EXECUTE FUNCTION "public"."set_vault_sections_updated_at"();



ALTER TABLE ONLY "public"."api_key_vaults"
    ADD CONSTRAINT "api_key_vaults_api_key_id_fkey" FOREIGN KEY ("api_key_id") REFERENCES "public"."api_keys"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."api_key_vaults"
    ADD CONSTRAINT "api_key_vaults_vault_id_fkey" FOREIGN KEY ("vault_id") REFERENCES "public"."vaults"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."api_keys"
    ADD CONSTRAINT "api_keys_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."api_keys"
    ADD CONSTRAINT "api_keys_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."api_request_audit_logs"
    ADD CONSTRAINT "api_request_audit_logs_api_key_id_fkey" FOREIGN KEY ("api_key_id") REFERENCES "public"."api_keys"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."api_request_audit_logs"
    ADD CONSTRAINT "api_request_audit_logs_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."api_request_audit_logs"
    ADD CONSTRAINT "api_request_audit_logs_vault_id_fkey" FOREIGN KEY ("vault_id") REFERENCES "public"."vaults"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."inbox_items"
    ADD CONSTRAINT "inbox_items_duplicate_of_publication_id_fkey" FOREIGN KEY ("duplicate_of_publication_id") REFERENCES "public"."publications"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."inbox_items"
    ADD CONSTRAINT "inbox_items_filed_publication_id_fkey" FOREIGN KEY ("filed_publication_id") REFERENCES "public"."publications"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."inbox_items"
    ADD CONSTRAINT "inbox_items_suggested_vault_id_fkey" FOREIGN KEY ("suggested_vault_id") REFERENCES "public"."vaults"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."inbox_items"
    ADD CONSTRAINT "inbox_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."publication_pdf_assets"
    ADD CONSTRAINT "publication_pdf_assets_publication_id_fkey" FOREIGN KEY ("publication_id") REFERENCES "public"."publications"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."publication_pdf_assets"
    ADD CONSTRAINT "publication_pdf_assets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."publication_pdf_assets"
    ADD CONSTRAINT "publication_pdf_assets_vault_publication_id_fkey" FOREIGN KEY ("vault_publication_id") REFERENCES "public"."vault_publications"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."publication_relations"
    ADD CONSTRAINT "publication_relations_publication_id_fkey" FOREIGN KEY ("publication_id") REFERENCES "public"."vault_publications"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."publication_relations"
    ADD CONSTRAINT "publication_relations_related_publication_id_fkey" FOREIGN KEY ("related_publication_id") REFERENCES "public"."vault_publications"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."publication_tags"
    ADD CONSTRAINT "publication_tags_publication_id_fkey" FOREIGN KEY ("publication_id") REFERENCES "public"."publications"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."publication_tags"
    ADD CONSTRAINT "publication_tags_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."publication_tags"
    ADD CONSTRAINT "publication_tags_vault_publication_id_fkey" FOREIGN KEY ("vault_publication_id") REFERENCES "public"."vault_publications"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."publications"
    ADD CONSTRAINT "publications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."smart_collections"
    ADD CONSTRAINT "smart_collections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."tags"
    ADD CONSTRAINT "tags_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "public"."tags"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."tags"
    ADD CONSTRAINT "tags_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."tags"
    ADD CONSTRAINT "tags_vault_id_fkey" FOREIGN KEY ("vault_id") REFERENCES "public"."vaults"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_google_drive_links"
    ADD CONSTRAINT "user_google_drive_links_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_provider_keys"
    ADD CONSTRAINT "user_provider_keys_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vault_access_requests"
    ADD CONSTRAINT "vault_access_requests_requester_id_fkey" FOREIGN KEY ("requester_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vault_access_requests"
    ADD CONSTRAINT "vault_access_requests_vault_id_fkey" FOREIGN KEY ("vault_id") REFERENCES "public"."vaults"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vault_favorites"
    ADD CONSTRAINT "vault_favorites_vault_id_fkey" FOREIGN KEY ("vault_id") REFERENCES "public"."vaults"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vault_forks"
    ADD CONSTRAINT "vault_forks_forked_vault_id_fkey" FOREIGN KEY ("forked_vault_id") REFERENCES "public"."vaults"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vault_forks"
    ADD CONSTRAINT "vault_forks_original_vault_id_fkey" FOREIGN KEY ("original_vault_id") REFERENCES "public"."vaults"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."vault_papers"
    ADD CONSTRAINT "vault_papers_added_by_fkey" FOREIGN KEY ("added_by") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vault_papers"
    ADD CONSTRAINT "vault_papers_publication_id_fkey" FOREIGN KEY ("publication_id") REFERENCES "public"."publications"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vault_papers"
    ADD CONSTRAINT "vault_papers_vault_id_fkey" FOREIGN KEY ("vault_id") REFERENCES "public"."vaults"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vault_publications"
    ADD CONSTRAINT "vault_publications_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."vault_publications"
    ADD CONSTRAINT "vault_publications_original_publication_id_fkey" FOREIGN KEY ("original_publication_id") REFERENCES "public"."publications"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."vault_publications"
    ADD CONSTRAINT "vault_publications_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "public"."vault_sections"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."vault_publications"
    ADD CONSTRAINT "vault_publications_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."vault_publications"
    ADD CONSTRAINT "vault_publications_vault_id_fkey" FOREIGN KEY ("vault_id") REFERENCES "public"."vaults"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vault_sections"
    ADD CONSTRAINT "vault_sections_vault_id_fkey" FOREIGN KEY ("vault_id") REFERENCES "public"."vaults"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vault_shares"
    ADD CONSTRAINT "vault_shares_shared_by_fkey" FOREIGN KEY ("shared_by") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vault_shares"
    ADD CONSTRAINT "vault_shares_shared_with_user_id_fkey" FOREIGN KEY ("shared_with_user_id") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."vault_shares"
    ADD CONSTRAINT "vault_shares_vault_id_fkey" FOREIGN KEY ("vault_id") REFERENCES "public"."vaults"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vault_stats"
    ADD CONSTRAINT "vault_stats_vault_id_fkey" FOREIGN KEY ("vault_id") REFERENCES "public"."vaults"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vaults"
    ADD CONSTRAINT "vaults_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



CREATE POLICY "Anyone can view favorites for public vaults" ON "public"."vault_favorites" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."vaults"
  WHERE (("vaults"."id" = "vault_favorites"."vault_id") AND ("vaults"."visibility" = 'public'::"public"."vault_visibility")))));



CREATE POLICY "Anyone can view forks for public vaults" ON "public"."vault_forks" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."vaults"
  WHERE (("vaults"."id" = "vault_forks"."original_vault_id") AND ("vaults"."visibility" = 'public'::"public"."vault_visibility")))));



CREATE POLICY "Anyone can view stats for public vaults" ON "public"."vault_stats" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."vaults"
  WHERE (("vaults"."id" = "vault_stats"."vault_id") AND ("vaults"."visibility" = 'public'::"public"."vault_visibility")))));



CREATE POLICY "Authenticated users can view profiles" ON "public"."profiles" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "Fork counts on public vaults are viewable by everyone" ON "public"."vault_forks" FOR SELECT TO "authenticated", "anon" USING ((EXISTS ( SELECT 1
   FROM "public"."vaults" "v"
  WHERE (("v"."id" = "vault_forks"."original_vault_id") AND ("v"."visibility" = 'public'::"public"."vault_visibility")))));



CREATE POLICY "Public vault publications are viewable by everyone" ON "public"."vault_publications" FOR SELECT TO "authenticated", "anon" USING ((EXISTS ( SELECT 1
   FROM "public"."vaults" "v"
  WHERE (("v"."id" = "vault_publications"."vault_id") AND ("v"."visibility" = 'public'::"public"."vault_visibility")))));



CREATE POLICY "Public vault tags are viewable by everyone" ON "public"."tags" FOR SELECT TO "authenticated", "anon" USING ((("vault_id" IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM "public"."vaults" "v"
  WHERE (("v"."id" = "tags"."vault_id") AND ("v"."visibility" = 'public'::"public"."vault_visibility"))))));



CREATE POLICY "Public vaults are viewable by everyone" ON "public"."vaults" FOR SELECT TO "authenticated", "anon" USING (("visibility" = 'public'::"public"."vault_visibility"));



CREATE POLICY "Public: profiles of public vault actors are viewable by anon" ON "public"."profiles" FOR SELECT TO "anon" USING (("user_id" IN ( SELECT DISTINCT "vp"."updated_by"
   FROM ("public"."vault_publications" "vp"
     JOIN "public"."vaults" "v" ON (("v"."id" = "vp"."vault_id")))
  WHERE (("v"."visibility" = 'public'::"public"."vault_visibility") AND ("vp"."updated_by" IS NOT NULL))
UNION
 SELECT DISTINCT "vp"."created_by"
   FROM ("public"."vault_publications" "vp"
     JOIN "public"."vaults" "v" ON (("v"."id" = "vp"."vault_id")))
  WHERE (("v"."visibility" = 'public'::"public"."vault_visibility") AND ("vp"."created_by" IS NOT NULL))
UNION
 SELECT "v"."user_id"
   FROM "public"."vaults" "v"
  WHERE ("v"."visibility" = 'public'::"public"."vault_visibility"))));



CREATE POLICY "Users can access publication tags for accessible publications" ON "public"."publication_tags" FOR SELECT TO "authenticated", "anon" USING (((("publication_id" IS NOT NULL) AND "public"."publication_tag_canonical_readable"("publication_id")) OR (("vault_publication_id" IS NOT NULL) AND "public"."publication_tag_vault_paper_readable"("vault_publication_id"))));



CREATE POLICY "Users can add favorites" ON "public"."vault_favorites" FOR INSERT TO "authenticated" WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "Users can add favorites for accessible vaults" ON "public"."vault_favorites" FOR INSERT TO "authenticated" WITH CHECK (((( SELECT "auth"."uid"() AS "uid") = "user_id") AND (EXISTS ( SELECT 1
   FROM "public"."vaults" "v"
  WHERE (("v"."id" = "vault_favorites"."vault_id") AND ("v"."visibility" = ANY (ARRAY['public'::"public"."vault_visibility", 'protected'::"public"."vault_visibility"])))))));



CREATE POLICY "Users can delete own fork records" ON "public"."vault_forks" FOR DELETE TO "authenticated" USING (("forked_by" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can delete own notifications" ON "public"."notifications" FOR DELETE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "Users can delete their own google drive link" ON "public"."user_google_drive_links" FOR DELETE TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can delete their own publication pdf assets" ON "public"."publication_pdf_assets" FOR DELETE TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can fork public vaults" ON "public"."vault_forks" FOR INSERT TO "authenticated" WITH CHECK ((("auth"."uid"() = "forked_by") AND (EXISTS ( SELECT 1
   FROM "public"."vaults" "v"
  WHERE (("v"."id" = "vault_forks"."original_vault_id") AND ("v"."visibility" = 'public'::"public"."vault_visibility") AND ("v"."user_id" <> "auth"."uid"())))) AND (EXISTS ( SELECT 1
   FROM "public"."vaults" "fv"
  WHERE (("fv"."id" = "vault_forks"."forked_vault_id") AND ("fv"."user_id" = "auth"."uid"()))))));



CREATE POLICY "Users can insert their own google drive link" ON "public"."user_google_drive_links" FOR INSERT TO "authenticated" WITH CHECK (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can insert their own publication pdf assets" ON "public"."publication_pdf_assets" FOR INSERT TO "authenticated" WITH CHECK ((("user_id" = "auth"."uid"()) AND (("publication_id" IS NULL) OR (EXISTS ( SELECT 1
   FROM "public"."publications" "pub"
  WHERE (("pub"."id" = "publication_pdf_assets"."publication_id") AND ("pub"."user_id" = "auth"."uid"())))) OR (EXISTS ( SELECT 1
   FROM (("public"."vault_publications" "vp"
     JOIN "public"."vaults" "v" ON (("vp"."vault_id" = "v"."id")))
     LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = "auth"."uid"()))))
  WHERE (("vp"."original_publication_id" = "publication_pdf_assets"."publication_id") AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = "auth"."uid"()) OR (("vs"."shared_with_user_id" IS NOT NULL) AND ("vs"."role" IS NOT NULL) AND ("vs"."role" <> 'viewer'::"public"."vault_permission"))))))) AND (("vault_publication_id" IS NULL) OR (EXISTS ( SELECT 1
   FROM (("public"."vault_publications" "vp"
     JOIN "public"."vaults" "v" ON (("vp"."vault_id" = "v"."id")))
     LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = "auth"."uid"()))))
  WHERE (("vp"."id" = "publication_pdf_assets"."vault_publication_id") AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = "auth"."uid"()) OR (("vs"."shared_with_user_id" IS NOT NULL) AND ("vs"."role" IS NOT NULL) AND ("vs"."role" <> 'viewer'::"public"."vault_permission")))))))));



CREATE POLICY "Users can manage own publications and publications in editable " ON "public"."publications" TO "authenticated" USING ((("auth"."uid"() = "user_id") OR (EXISTS ( SELECT 1
   FROM (("public"."vault_papers" "vp"
     JOIN "public"."vaults" "v" ON (("vp"."vault_id" = "v"."id")))
     LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = "auth"."uid"()))))
  WHERE (("vp"."publication_id" = "publications"."id") AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = "auth"."uid"()) OR (("vs"."shared_with_user_id" IS NOT NULL) AND ("vs"."role" IS NOT NULL) AND ("vs"."role" <> 'viewer'::"public"."vault_permission")))))))) WITH CHECK ((("auth"."uid"() = "user_id") OR (EXISTS ( SELECT 1
   FROM (("public"."vault_papers" "vp"
     JOIN "public"."vaults" "v" ON (("vp"."vault_id" = "v"."id")))
     LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = "auth"."uid"()))))
  WHERE (("vp"."publication_id" = "publications"."id") AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = "auth"."uid"()) OR (("vs"."shared_with_user_id" IS NOT NULL) AND ("vs"."role" IS NOT NULL) AND ("vs"."role" <> 'viewer'::"public"."vault_permission"))))))));



CREATE POLICY "Users can manage own smart collections" ON "public"."smart_collections" TO "authenticated" USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can manage own tags and tags in editable vaults" ON "public"."tags" TO "authenticated" USING ((((( SELECT "auth"."uid"() AS "uid") = "user_id") AND ("vault_id" IS NULL)) OR (("vault_id" IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM ("public"."vaults" "v"
     LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")))))
  WHERE (("v"."id" = "tags"."vault_id") AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (("vs"."shared_with_user_id" IS NOT NULL) AND ("vs"."role" IS NOT NULL) AND ("vs"."role" <> 'viewer'::"public"."vault_permission"))))))))) WITH CHECK ((((( SELECT "auth"."uid"() AS "uid") = "user_id") AND ("vault_id" IS NULL)) OR (("vault_id" IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM ("public"."vaults" "v"
     LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")))))
  WHERE (("v"."id" = "tags"."vault_id") AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (("vs"."shared_with_user_id" IS NOT NULL) AND ("vs"."role" IS NOT NULL) AND ("vs"."role" <> 'viewer'::"public"."vault_permission")))))))));



CREATE POLICY "Users can manage own vaults" ON "public"."vaults" TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "Users can manage publication tags for own publications and acce" ON "public"."publication_tags" TO "authenticated" USING (((("publication_id" IS NOT NULL) AND "public"."publication_tag_canonical_writable"("publication_id")) OR (("vault_publication_id" IS NOT NULL) AND "public"."publication_tag_vault_paper_writable"("vault_publication_id")))) WITH CHECK ((((("publication_id" IS NOT NULL) AND "public"."publication_tag_canonical_writable"("publication_id")) OR (("vault_publication_id" IS NOT NULL) AND "public"."publication_tag_vault_paper_writable"("vault_publication_id"))) AND "public"."publication_tag_tag_allowed"("tag_id", "vault_publication_id", "publication_id")));



CREATE POLICY "Users can manage vault papers" ON "public"."vault_papers" TO "authenticated" USING (((( SELECT "auth"."uid"() AS "uid") = "added_by") OR (EXISTS ( SELECT 1
   FROM "public"."vaults" "v"
  WHERE (("v"."id" = "vault_papers"."vault_id") AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (EXISTS ( SELECT 1
           FROM "public"."vault_shares" "vs"
          WHERE (("vs"."vault_id" = "v"."id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("vs"."role" = ANY (ARRAY['editor'::"public"."vault_permission", 'owner'::"public"."vault_permission"]))))))))))) WITH CHECK (((( SELECT "auth"."uid"() AS "uid") = "added_by") OR (EXISTS ( SELECT 1
   FROM "public"."vaults" "v"
  WHERE (("v"."id" = "vault_papers"."vault_id") AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (EXISTS ( SELECT 1
           FROM "public"."vault_shares" "vs"
          WHERE (("vs"."vault_id" = "v"."id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("vs"."role" = ANY (ARRAY['editor'::"public"."vault_permission", 'owner'::"public"."vault_permission"])))))))))));



CREATE POLICY "Users can manage vault publications in editable vaults" ON "public"."vault_publications" TO "authenticated" USING (("vault_id" = ANY (( SELECT "public"."editable_vault_ids"() AS "editable_vault_ids")::"uuid"[]))) WITH CHECK (("vault_id" = ANY (( SELECT "public"."editable_vault_ids"() AS "editable_vault_ids")::"uuid"[])));



CREATE POLICY "Users can remove own favorites" ON "public"."vault_favorites" FOR DELETE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "Users can request access to vaults" ON "public"."vault_access_requests" FOR INSERT WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "requester_id"));



CREATE POLICY "Users can select their own google drive link" ON "public"."user_google_drive_links" FOR SELECT TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can select their own publication pdf assets" ON "public"."publication_pdf_assets" FOR SELECT TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can update own notifications" ON "public"."notifications" FOR UPDATE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "Users can update own profile" ON "public"."profiles" FOR UPDATE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "Users can update their own google drive link" ON "public"."user_google_drive_links" FOR UPDATE TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can update their own publication pdf assets" ON "public"."publication_pdf_assets" FOR UPDATE TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK ((("user_id" = "auth"."uid"()) AND (("publication_id" IS NULL) OR (EXISTS ( SELECT 1
   FROM "public"."publications" "pub"
  WHERE (("pub"."id" = "publication_pdf_assets"."publication_id") AND ("pub"."user_id" = "auth"."uid"())))) OR (EXISTS ( SELECT 1
   FROM (("public"."vault_publications" "vp"
     JOIN "public"."vaults" "v" ON (("vp"."vault_id" = "v"."id")))
     LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = "auth"."uid"()))))
  WHERE (("vp"."original_publication_id" = "publication_pdf_assets"."publication_id") AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = "auth"."uid"()) OR (("vs"."shared_with_user_id" IS NOT NULL) AND ("vs"."role" IS NOT NULL) AND ("vs"."role" <> 'viewer'::"public"."vault_permission"))))))) AND (("vault_publication_id" IS NULL) OR (EXISTS ( SELECT 1
   FROM (("public"."vault_publications" "vp"
     JOIN "public"."vaults" "v" ON (("vp"."vault_id" = "v"."id")))
     LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = "auth"."uid"()))))
  WHERE (("vp"."id" = "publication_pdf_assets"."vault_publication_id") AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = "auth"."uid"()) OR (("vs"."shared_with_user_id" IS NOT NULL) AND ("vs"."role" IS NOT NULL) AND ("vs"."role" <> 'viewer'::"public"."vault_permission")))))))));



CREATE POLICY "Users can view favorites for accessible vaults" ON "public"."vault_favorites" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."vaults"
  WHERE (("vaults"."id" = "vault_favorites"."vault_id") AND (("vaults"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR "public"."user_can_access_vault"("vaults"."id", 'viewer'::"text"))))));



CREATE POLICY "Users can view fork relationships" ON "public"."vault_forks" FOR SELECT TO "authenticated" USING ((("forked_by" = ( SELECT "auth"."uid"() AS "uid")) OR (EXISTS ( SELECT 1
   FROM "public"."vaults" "v"
  WHERE (("v"."id" = "vault_forks"."original_vault_id") AND (("v"."visibility" = 'public'::"public"."vault_visibility") OR ("v"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))))));



CREATE POLICY "Users can view forks for accessible vaults" ON "public"."vault_forks" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."vaults"
  WHERE (("vaults"."id" = "vault_forks"."original_vault_id") AND (("vaults"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR "public"."user_can_access_vault"("vaults"."id", 'viewer'::"text"))))));



CREATE POLICY "Users can view notifications" ON "public"."notifications" FOR SELECT USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "Users can view own access requests" ON "public"."vault_access_requests" FOR SELECT USING ((( SELECT "auth"."uid"() AS "uid") = "requester_id"));



CREATE POLICY "Users can view own favorites" ON "public"."vault_favorites" FOR SELECT TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "Users can view own fork records" ON "public"."vault_forks" FOR SELECT TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "forked_by"));



CREATE POLICY "Users can view own publications and publications in accessible " ON "public"."publications" FOR SELECT TO "authenticated" USING (((( SELECT "auth"."uid"() AS "uid") = "user_id") OR (EXISTS ( SELECT 1
   FROM (("public"."vault_papers" "vp"
     JOIN "public"."vaults" "v" ON (("vp"."vault_id" = "v"."id")))
     LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")))))
  WHERE (("vp"."publication_id" = "publications"."id") AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (("vs"."shared_with_user_id" IS NOT NULL) AND ("vs"."role" IS NOT NULL)) OR ("v"."visibility" = 'public'::"public"."vault_visibility")))))));



CREATE POLICY "Users can view own smart collections" ON "public"."smart_collections" FOR SELECT TO "authenticated" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can view own tags and tags in accessible vaults" ON "public"."tags" FOR SELECT TO "authenticated" USING (((( SELECT "auth"."uid"() AS "uid") = "user_id") OR (("vault_id" IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM ("public"."vaults" "v"
     LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")))))
  WHERE (("v"."id" = "tags"."vault_id") AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (("vs"."shared_with_user_id" IS NOT NULL) AND ("vs"."role" IS NOT NULL)) OR ("v"."visibility" = 'public'::"public"."vault_visibility"))))))));



CREATE POLICY "Users can view relevant shares" ON "public"."vault_shares" FOR SELECT TO "authenticated" USING (((( SELECT "auth"."uid"() AS "uid") = "shared_by") OR (( SELECT "auth"."uid"() AS "uid") = "shared_with_user_id")));



CREATE POLICY "Users can view shared vaults" ON "public"."vaults" FOR SELECT TO "authenticated" USING (("id" = ANY (( SELECT "public"."shared_vault_ids"() AS "shared_vault_ids")::"uuid"[])));



CREATE POLICY "Users can view stats for accessible vaults" ON "public"."vault_stats" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."vaults"
  WHERE (("vaults"."id" = "vault_stats"."vault_id") AND (("vaults"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR ("vaults"."visibility" = 'public'::"public"."vault_visibility") OR "public"."user_can_access_vault"("vaults"."id", 'viewer'::"text"))))));



CREATE POLICY "Users can view vault papers" ON "public"."vault_papers" FOR SELECT USING (((( SELECT "auth"."uid"() AS "uid") = "added_by") OR (EXISTS ( SELECT 1
   FROM "public"."vaults" "v"
  WHERE (("v"."id" = "vault_papers"."vault_id") AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR ("v"."visibility" = 'public'::"public"."vault_visibility") OR (EXISTS ( SELECT 1
           FROM "public"."vault_shares" "vs"
          WHERE (("vs"."vault_id" = "v"."id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")))))))))));



CREATE POLICY "Users can view vault publications in accessible vaults" ON "public"."vault_publications" FOR SELECT TO "authenticated" USING ((("vault_id" = ANY (( SELECT "public"."member_vault_ids"() AS "member_vault_ids")::"uuid"[])) OR (EXISTS ( SELECT 1
   FROM "public"."vaults" "v"
  WHERE (("v"."id" = "vault_publications"."vault_id") AND ("v"."visibility" = 'public'::"public"."vault_visibility"))))));



CREATE POLICY "Vault owners can manage shares" ON "public"."vault_shares" TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."vaults" "v"
  WHERE (("v"."id" = "vault_shares"."vault_id") AND ("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("v"."archived_at" IS NULL))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."vaults" "v"
  WHERE (("v"."id" = "vault_shares"."vault_id") AND ("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("v"."archived_at" IS NULL)))));



CREATE POLICY "Vault owners can manage their vault's sections" ON "public"."vault_sections" TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."vaults" "v"
  WHERE (("v"."id" = "vault_sections"."vault_id") AND ("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("v"."archived_at" IS NULL))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."vaults" "v"
  WHERE (("v"."id" = "vault_sections"."vault_id") AND ("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("v"."archived_at" IS NULL)))));



CREATE POLICY "Vault owners can update access requests" ON "public"."vault_access_requests" FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM "public"."vaults"
  WHERE (("vaults"."id" = "vault_access_requests"."vault_id") AND ("vaults"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "Vault owners can view access requests" ON "public"."vault_access_requests" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."vaults"
  WHERE (("vaults"."id" = "vault_access_requests"."vault_id") AND ("vaults"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "Vault owners can view forks of their vault" ON "public"."vault_forks" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."vaults" "v"
  WHERE (("v"."id" = "vault_forks"."original_vault_id") AND ("v"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "Vault sections are viewable by anyone who can view the vault" ON "public"."vault_sections" FOR SELECT USING ("public"."user_can_access_vault"("vault_id", 'viewer'::"text"));



ALTER TABLE "public"."api_key_vaults" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."api_keys" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."api_request_audit_logs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."inbox_items" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "inbox_items_owner_delete" ON "public"."inbox_items" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "inbox_items_owner_insert" ON "public"."inbox_items" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "inbox_items_owner_select" ON "public"."inbox_items" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "inbox_items_owner_update" ON "public"."inbox_items" FOR UPDATE USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."notifications" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."openalex_budget_state" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."publication_pdf_assets" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."publication_relations" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "publication_relations_delete" ON "public"."publication_relations" FOR DELETE TO "authenticated" USING ((("created_by" = ( SELECT "auth"."uid"() AS "uid")) OR (EXISTS ( SELECT 1
   FROM (("public"."vault_publications" "vp"
     JOIN "public"."vaults" "v" ON (("v"."id" = "vp"."vault_id")))
     LEFT JOIN "public"."vault_shares" "vs" ON ((("vs"."vault_id" = "v"."id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")))))
  WHERE (("vp"."id" = ANY (ARRAY["publication_relations"."publication_id", "publication_relations"."related_publication_id"])) AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR ("vs"."role" = ANY (ARRAY['editor'::"public"."vault_permission", 'owner'::"public"."vault_permission"]))))))));



CREATE POLICY "publication_relations_insert" ON "public"."publication_relations" FOR INSERT TO "authenticated" WITH CHECK ((("created_by" = ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM (("public"."vault_publications" "vp"
     JOIN "public"."vaults" "v" ON (("vp"."vault_id" = "v"."id")))
     LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")))))
  WHERE (("vp"."id" = "publication_relations"."publication_id") AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (("vs"."shared_with_user_id" IS NOT NULL) AND ("vs"."role" = ANY (ARRAY['editor'::"public"."vault_permission", 'owner'::"public"."vault_permission"])))))))));



CREATE POLICY "publication_relations_select" ON "public"."publication_relations" FOR SELECT TO "authenticated", "anon" USING ((EXISTS ( SELECT 1
   FROM (("public"."vault_publications" "vp"
     JOIN "public"."vaults" "v" ON (("vp"."vault_id" = "v"."id")))
     LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")))))
  WHERE ((("vp"."id" = "publication_relations"."publication_id") OR ("vp"."id" = "publication_relations"."related_publication_id")) AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR ("vs"."shared_with_user_id" IS NOT NULL) OR ("v"."visibility" = 'public'::"public"."vault_visibility"))))));



CREATE POLICY "publication_relations_update" ON "public"."publication_relations" FOR UPDATE TO "authenticated" USING ((("created_by" = ( SELECT "auth"."uid"() AS "uid")) OR (EXISTS ( SELECT 1
   FROM (("public"."vault_publications" "vp"
     JOIN "public"."vaults" "v" ON (("v"."id" = "vp"."vault_id")))
     LEFT JOIN "public"."vault_shares" "vs" ON ((("vs"."vault_id" = "v"."id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")))))
  WHERE (("vp"."id" = "publication_relations"."publication_id") AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR ("vs"."role" = ANY (ARRAY['editor'::"public"."vault_permission", 'owner'::"public"."vault_permission"])))))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM (("public"."vault_publications" "vp"
     JOIN "public"."vaults" "v" ON (("v"."id" = "vp"."vault_id")))
     LEFT JOIN "public"."vault_shares" "vs" ON ((("vs"."vault_id" = "v"."id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")))))
  WHERE (("vp"."id" = "publication_relations"."publication_id") AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR ("vs"."role" = ANY (ARRAY['editor'::"public"."vault_permission", 'owner'::"public"."vault_permission"])))))));



ALTER TABLE "public"."publication_tags" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."publications" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."semantic_scholar_rate_limit_state" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "service_role manages api_key_vaults" ON "public"."api_key_vaults" TO "service_role" USING (true) WITH CHECK (true);



CREATE POLICY "service_role manages api_keys" ON "public"."api_keys" TO "service_role" USING (true) WITH CHECK (true);



CREATE POLICY "service_role manages api_request_audit_logs" ON "public"."api_request_audit_logs" TO "service_role" USING (true) WITH CHECK (true);



ALTER TABLE "public"."smart_collections" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."tags" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."user_google_drive_links" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."user_provider_keys" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."vault_access_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."vault_favorites" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."vault_forks" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."vault_papers" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."vault_publications" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."vault_sections" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."vault_shares" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."vault_stats" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."vaults" ENABLE ROW LEVEL SECURITY;




ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";






ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."inbox_items";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."notifications";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."publication_relations";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."publication_tags";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."publications";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."tags";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."vault_access_requests";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."vault_favorites";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."vault_forks";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."vault_papers";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."vault_publications";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."vault_shares";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."vault_stats";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."vaults";



GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



GRANT ALL ON TYPE "public"."vault_permission" TO "authenticated";



GRANT ALL ON TYPE "public"."vault_visibility" TO "authenticated";






















































































































































REVOKE ALL ON FUNCTION "public"."accept_inbox_item"("p_inbox_item_id" "uuid", "p_target_vault_id" "uuid", "p_tag_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."accept_inbox_item"("p_inbox_item_id" "uuid", "p_target_vault_id" "uuid", "p_tag_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."accept_inbox_item"("p_inbox_item_id" "uuid", "p_target_vault_id" "uuid", "p_tag_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."accept_inbox_item"("p_inbox_item_id" "uuid", "p_target_vault_id" "uuid", "p_tag_ids" "uuid"[], "p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."accept_inbox_item"("p_inbox_item_id" "uuid", "p_target_vault_id" "uuid", "p_tag_ids" "uuid"[], "p_user_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."biblio_last_name"("author" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."biblio_last_name"("author" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."biblio_last_name"("author" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."biblio_last_names"("authors" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."biblio_last_names"("authors" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."biblio_last_names"("authors" "jsonb") TO "service_role";



GRANT ALL ON FUNCTION "public"."biblio_normalize"("value" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."biblio_normalize"("value" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."biblio_normalize"("value" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."biblio_title_words"("title" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."biblio_title_words"("title" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."biblio_title_words"("title" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."broadcast_vault_paper_change"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."broadcast_vault_paper_change"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."can_edit_vault"("p_vault_id" "uuid", "p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_edit_vault"("p_vault_id" "uuid", "p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."clear_approved_request_for_removed_share"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."clear_approved_request_for_removed_share"() TO "service_role";



GRANT ALL ON FUNCTION "public"."codex_keyword_topics"("p_keywords" "text"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."codex_keyword_topics"("p_keywords" "text"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."codex_keyword_topics"("p_keywords" "text"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."codex_public_papers_mentioning"("p_topic" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."codex_public_papers_mentioning"("p_topic" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."codex_public_papers_mentioning"("p_topic" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."codex_public_papers_mentioning"("p_topic" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."codex_topic_matches"("p_topic" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."codex_topic_matches"("p_topic" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."codex_topic_matches"("p_topic" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."copy_publication_to_vault"("pub_id" "uuid", "target_vault_id" "uuid", "user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."copy_publication_to_vault"("pub_id" "uuid", "target_vault_id" "uuid", "user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."copy_publication_to_vault"("pub_id" "uuid", "target_vault_id" "uuid", "user_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."create_user_profile"("p_user_id" "uuid", "p_email" "text", "p_display_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_user_profile"("p_user_id" "uuid", "p_email" "text", "p_display_name" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_vault_publication"("p_vault_id" "uuid", "p_data" "jsonb", "p_tag_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_vault_publication"("p_vault_id" "uuid", "p_data" "jsonb", "p_tag_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_vault_publication"("p_vault_id" "uuid", "p_data" "jsonb", "p_tag_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_vault_publication_as"("p_vault_id" "uuid", "p_data" "jsonb", "p_tag_ids" "uuid"[], "p_actor_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_vault_publication_as"("p_vault_id" "uuid", "p_data" "jsonb", "p_tag_ids" "uuid"[], "p_actor_user_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."delete_user"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_user"() TO "service_role";



GRANT ALL ON FUNCTION "public"."delete_vault"("p_vault_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."delete_vault"("p_vault_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_vault"("p_vault_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."detach_vault_publication"("p_vault_publication_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."detach_vault_publication"("p_vault_publication_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."detach_vault_publication"("p_vault_publication_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."doi_normalize"("doi" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."doi_normalize"("doi" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."doi_normalize"("doi" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."editable_vault_ids"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."editable_vault_ids"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."editable_vault_ids"() TO "service_role";



GRANT ALL ON FUNCTION "public"."enforce_forked_vaults_public"() TO "anon";
GRANT ALL ON FUNCTION "public"."enforce_forked_vaults_public"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_forked_vaults_public"() TO "service_role";



GRANT ALL ON FUNCTION "public"."enforce_vault_archive_immutability"() TO "anon";
GRANT ALL ON FUNCTION "public"."enforce_vault_archive_immutability"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_vault_archive_immutability"() TO "service_role";



GRANT ALL ON FUNCTION "public"."enforce_vault_section_owner_only"() TO "anon";
GRANT ALL ON FUNCTION "public"."enforce_vault_section_owner_only"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_vault_section_owner_only"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fill_display_fields"("base" "jsonb", "others" "jsonb"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fill_display_fields"("base" "jsonb", "others" "jsonb"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."fill_display_fields"("base" "jsonb", "others" "jsonb"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."find_profile_by_email"("p_email" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."find_profile_by_email"("p_email" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."find_profile_by_email"("p_email" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_codex_topic_summary"("p_topic" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."get_codex_topic_summary"("p_topic" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_codex_topic_summary"("p_topic" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_codex_topics"("p_query" "text", "p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_codex_topics"("p_query" "text", "p_limit" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."get_codex_topics"("p_query" "text", "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_codex_topics"("p_query" "text", "p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_codex_vaults"("p_search" "text", "p_category" "text", "p_limit" integer, "p_after_updated_at" timestamp with time zone, "p_after_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_codex_vaults"("p_search" "text", "p_category" "text", "p_limit" integer, "p_after_updated_at" timestamp with time zone, "p_after_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_codex_vaults"("p_search" "text", "p_category" "text", "p_limit" integer, "p_after_updated_at" timestamp with time zone, "p_after_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_codex_vaults"("p_search" "text", "p_category" "text", "p_limit" integer, "p_after_updated_at" timestamp with time zone, "p_after_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_researcher_stats"("p_user_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."get_researcher_stats"("p_user_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_researcher_stats"("p_user_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_researchers"("p_search" "text", "p_sort" "text", "p_limit" integer, "p_offset" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_researchers"("p_search" "text", "p_sort" "text", "p_limit" integer, "p_offset" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_researchers"("p_search" "text", "p_sort" "text", "p_limit" integer, "p_offset" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_vault_meta"("p_vault_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_vault_meta"("p_vault_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_vault_meta"("p_vault_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_vault_meta"("p_vault_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_vault_metadata"("vault_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_vault_metadata"("vault_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_vault_metadata"("vault_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "service_role";



GRANT ALL ON FUNCTION "public"."has_vault_access"("p_user_id" "uuid", "p_vault_id" "uuid", "p_required_role" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."increment_vault_downloads"("vault_uuid" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."increment_vault_downloads"("vault_uuid" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."increment_vault_downloads"("vault_uuid" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."increment_vault_views"("vault_uuid" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."increment_vault_views"("vault_uuid" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."increment_vault_views"("vault_uuid" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."keep_relation_created_by"() TO "anon";
GRANT ALL ON FUNCTION "public"."keep_relation_created_by"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."keep_relation_created_by"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."library_entries"("p_with_paper" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."library_entries"("p_with_paper" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."library_entries"("p_with_paper" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."library_filter_counts"("p_filter_sets" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."library_filter_counts"("p_filter_sets" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."library_filter_counts"("p_filter_sets" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."library_match_candidates"("p_items" "jsonb", "p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."library_match_candidates"("p_items" "jsonb", "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."library_match_candidates"("p_items" "jsonb", "p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."library_paper_ids"("p_query" "text", "p_filters" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."library_paper_ids"("p_query" "text", "p_filters" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."library_paper_ids"("p_query" "text", "p_filters" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."library_tag_counts"("p_filters" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."library_tag_counts"("p_filters" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."library_tag_counts"("p_filters" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."link_vault_share_to_account"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."link_vault_share_to_account"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."link_vault_shares_for_account"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."link_vault_shares_for_account"() TO "service_role";



GRANT ALL ON FUNCTION "public"."list_codex_topic_papers"("p_topic" "text", "p_direct" boolean, "p_query" "text", "p_filters" "jsonb", "p_sort" "text", "p_direction" "text", "p_after" "jsonb", "p_limit" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."list_codex_topic_papers"("p_topic" "text", "p_direct" boolean, "p_query" "text", "p_filters" "jsonb", "p_sort" "text", "p_direction" "text", "p_after" "jsonb", "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_codex_topic_papers"("p_topic" "text", "p_direct" boolean, "p_query" "text", "p_filters" "jsonb", "p_sort" "text", "p_direction" "text", "p_after" "jsonb", "p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_library_papers"("p_query" "text", "p_filters" "jsonb", "p_sort" "text", "p_direction" "text", "p_after" "jsonb", "p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_library_papers"("p_query" "text", "p_filters" "jsonb", "p_sort" "text", "p_direction" "text", "p_after" "jsonb", "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_library_papers"("p_query" "text", "p_filters" "jsonb", "p_sort" "text", "p_direction" "text", "p_after" "jsonb", "p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_vault_papers"("p_vault_id" "uuid", "p_query" "text", "p_filters" "jsonb", "p_sort" "text", "p_direction" "text", "p_after" "jsonb", "p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_vault_papers"("p_vault_id" "uuid", "p_query" "text", "p_filters" "jsonb", "p_sort" "text", "p_direction" "text", "p_after" "jsonb", "p_limit" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."list_vault_papers"("p_vault_id" "uuid", "p_query" "text", "p_filters" "jsonb", "p_sort" "text", "p_direction" "text", "p_after" "jsonb", "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_vault_papers"("p_vault_id" "uuid", "p_query" "text", "p_filters" "jsonb", "p_sort" "text", "p_direction" "text", "p_after" "jsonb", "p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."member_vault_ids"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."member_vault_ids"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."member_vault_ids"() TO "service_role";



GRANT ALL ON FUNCTION "public"."normalize_topic"("value" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."normalize_topic"("value" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."normalize_topic"("value" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_vault_access_requested"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_vault_access_status_changed"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_vault_favorited"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_vault_forked"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_vault_shared"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."paper_edit_syncs"("p_vault_id" "uuid", "p_original_id" "uuid", "p_actor_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."paper_edit_syncs"("p_vault_id" "uuid", "p_original_id" "uuid", "p_actor_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."paper_filter_matches"("paper" "jsonb", "tag_ids" "uuid"[], "vault_ids" "uuid"[], "rule" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."paper_filter_matches"("paper" "jsonb", "tag_ids" "uuid"[], "vault_ids" "uuid"[], "rule" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."paper_filter_matches"("paper" "jsonb", "tag_ids" "uuid"[], "vault_ids" "uuid"[], "rule" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."paper_filter_matches"("paper" "jsonb", "tag_ids" "uuid"[], "vault_ids" "uuid"[], "rule" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."paper_search_matches"("paper" "jsonb", "query" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."paper_search_matches"("paper" "jsonb", "query" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."paper_search_matches"("paper" "jsonb", "query" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."paper_search_matches"("paper" "jsonb", "query" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."publication_tag_canonical_readable"("p_publication_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."publication_tag_canonical_readable"("p_publication_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."publication_tag_canonical_readable"("p_publication_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."publication_tag_canonical_readable"("p_publication_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."publication_tag_canonical_writable"("p_publication_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."publication_tag_canonical_writable"("p_publication_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."publication_tag_canonical_writable"("p_publication_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."publication_tag_tag_allowed"("p_tag_id" "uuid", "p_vault_publication_id" "uuid", "p_publication_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."publication_tag_tag_allowed"("p_tag_id" "uuid", "p_vault_publication_id" "uuid", "p_publication_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."publication_tag_tag_allowed"("p_tag_id" "uuid", "p_vault_publication_id" "uuid", "p_publication_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."publication_tag_vault_paper_readable"("p_vault_publication_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."publication_tag_vault_paper_readable"("p_vault_publication_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."publication_tag_vault_paper_readable"("p_vault_publication_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."publication_tag_vault_paper_readable"("p_vault_publication_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."publication_tag_vault_paper_writable"("p_vault_publication_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."publication_tag_vault_paper_writable"("p_vault_publication_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."publication_tag_vault_paper_writable"("p_vault_publication_id" "uuid") TO "service_role";



GRANT ALL ON TABLE "public"."publication_relations" TO "anon";
GRANT ALL ON TABLE "public"."publication_relations" TO "authenticated";
GRANT ALL ON TABLE "public"."publication_relations" TO "service_role";



REVOKE ALL ON FUNCTION "public"."relations_for_papers"("p_publication_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."relations_for_papers"("p_publication_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."relations_for_papers"("p_publication_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."relations_for_papers"("p_publication_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."rollup_paper_patch"("p_original_id" "uuid", "p_patch" "jsonb", "p_except_copy_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rollup_paper_patch"("p_original_id" "uuid", "p_patch" "jsonb", "p_except_copy_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."set_inbox_items_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."set_inbox_items_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_inbox_items_updated_at"() TO "service_role";



GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "service_role";



GRANT ALL ON FUNCTION "public"."set_vault_publication_updated_by"() TO "service_role";



GRANT ALL ON FUNCTION "public"."set_vault_sections_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."set_vault_sections_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_vault_sections_updated_at"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."shared_vault_ids"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."shared_vault_ids"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."shared_vault_ids"() TO "service_role";



GRANT ALL ON TABLE "public"."publication_tags" TO "anon";
GRANT ALL ON TABLE "public"."publication_tags" TO "authenticated";
GRANT ALL ON TABLE "public"."publication_tags" TO "service_role";



REVOKE ALL ON FUNCTION "public"."tag_links_for_papers"("p_vault_publication_ids" "uuid"[], "p_publication_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."tag_links_for_papers"("p_vault_publication_ids" "uuid"[], "p_publication_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."tag_links_for_papers"("p_vault_publication_ids" "uuid"[], "p_publication_ids" "uuid"[]) TO "service_role";
GRANT ALL ON FUNCTION "public"."tag_links_for_papers"("p_vault_publication_ids" "uuid"[], "p_publication_ids" "uuid"[]) TO "anon";



REVOKE ALL ON FUNCTION "public"."take_openalex_budget"("p_bucket_key" "text", "p_cost_usd" numeric, "p_daily_budget_usd" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."take_openalex_budget"("p_bucket_key" "text", "p_cost_usd" numeric, "p_daily_budget_usd" numeric) TO "anon";
GRANT ALL ON FUNCTION "public"."take_openalex_budget"("p_bucket_key" "text", "p_cost_usd" numeric, "p_daily_budget_usd" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "public"."take_openalex_budget"("p_bucket_key" "text", "p_cost_usd" numeric, "p_daily_budget_usd" numeric) TO "service_role";



REVOKE ALL ON FUNCTION "public"."take_semantic_scholar_rate_limit"("p_bucket_key" "text", "p_max_requests" integer, "p_window_ms" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."take_semantic_scholar_rate_limit"("p_bucket_key" "text", "p_max_requests" integer, "p_window_ms" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."take_semantic_scholar_rate_limit"("p_bucket_key" "text", "p_max_requests" integer, "p_window_ms" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."take_semantic_scholar_rate_limit"("p_bucket_key" "text", "p_max_requests" integer, "p_window_ms" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."update_publication"("p_publication_id" "uuid", "p_patch" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_publication"("p_publication_id" "uuid", "p_patch" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_publication"("p_publication_id" "uuid", "p_patch" "jsonb") TO "service_role";



GRANT ALL ON FUNCTION "public"."update_tag_depth"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_tag_depth"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_tag_depth"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."update_vault_publication"("p_vault_publication_id" "uuid", "p_patch" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_vault_publication"("p_vault_publication_id" "uuid", "p_patch" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_vault_publication"("p_vault_publication_id" "uuid", "p_patch" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."update_vault_publication_with_rollup"("p_vault_publication_id" "uuid", "p_vault_id" "uuid", "p_patch" "jsonb", "p_actor_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_vault_publication_with_rollup"("p_vault_publication_id" "uuid", "p_vault_id" "uuid", "p_patch" "jsonb", "p_actor_user_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."user_can_access_vault"("p_vault_uuid" "uuid", "p_required_permission" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."user_can_access_vault"("p_vault_uuid" "uuid", "p_required_permission" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."validate_username"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."vault_paper_ids"("p_vault_id" "uuid", "p_query" "text", "p_filters" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."vault_paper_ids"("p_vault_id" "uuid", "p_query" "text", "p_filters" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."vault_paper_ids"("p_vault_id" "uuid", "p_query" "text", "p_filters" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vault_paper_ids"("p_vault_id" "uuid", "p_query" "text", "p_filters" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."vault_paper_matches"("p_vault_id" "uuid", "p_query" "text", "p_filters" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."vault_paper_matches"("p_vault_id" "uuid", "p_query" "text", "p_filters" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."vault_paper_matches"("p_vault_id" "uuid", "p_query" "text", "p_filters" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vault_paper_matches"("p_vault_id" "uuid", "p_query" "text", "p_filters" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."vault_publication_sync_source"("p_vault_publication_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."vault_publication_sync_source"("p_vault_publication_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vault_publication_sync_source"("p_vault_publication_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."vault_tag_counts"("p_vault_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."vault_tag_counts"("p_vault_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."vault_tag_counts"("p_vault_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vault_tag_counts"("p_vault_id" "uuid") TO "service_role";


















GRANT ALL ON TABLE "public"."api_key_vaults" TO "anon";
GRANT ALL ON TABLE "public"."api_key_vaults" TO "authenticated";
GRANT ALL ON TABLE "public"."api_key_vaults" TO "service_role";



GRANT ALL ON TABLE "public"."api_keys" TO "anon";
GRANT ALL ON TABLE "public"."api_keys" TO "authenticated";
GRANT ALL ON TABLE "public"."api_keys" TO "service_role";



GRANT ALL ON TABLE "public"."api_request_audit_logs" TO "anon";
GRANT ALL ON TABLE "public"."api_request_audit_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."api_request_audit_logs" TO "service_role";



GRANT ALL ON TABLE "public"."inbox_items" TO "anon";
GRANT ALL ON TABLE "public"."inbox_items" TO "authenticated";
GRANT ALL ON TABLE "public"."inbox_items" TO "service_role";



GRANT ALL ON TABLE "public"."notifications" TO "anon";
GRANT ALL ON TABLE "public"."notifications" TO "authenticated";
GRANT ALL ON TABLE "public"."notifications" TO "service_role";



GRANT ALL ON TABLE "public"."openalex_budget_state" TO "anon";
GRANT ALL ON TABLE "public"."openalex_budget_state" TO "authenticated";
GRANT ALL ON TABLE "public"."openalex_budget_state" TO "service_role";



GRANT INSERT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN,UPDATE ON TABLE "public"."profiles" TO "anon";
GRANT INSERT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN,UPDATE ON TABLE "public"."profiles" TO "authenticated";
GRANT ALL ON TABLE "public"."profiles" TO "service_role";



GRANT SELECT("id") ON TABLE "public"."profiles" TO "anon";
GRANT SELECT("id") ON TABLE "public"."profiles" TO "authenticated";



GRANT SELECT("user_id") ON TABLE "public"."profiles" TO "anon";
GRANT SELECT("user_id") ON TABLE "public"."profiles" TO "authenticated";



GRANT SELECT("display_name") ON TABLE "public"."profiles" TO "anon";
GRANT SELECT("display_name") ON TABLE "public"."profiles" TO "authenticated";



GRANT SELECT("avatar_url") ON TABLE "public"."profiles" TO "anon";
GRANT SELECT("avatar_url") ON TABLE "public"."profiles" TO "authenticated";



GRANT SELECT("username") ON TABLE "public"."profiles" TO "anon";
GRANT SELECT("username") ON TABLE "public"."profiles" TO "authenticated";



GRANT SELECT("bio") ON TABLE "public"."profiles" TO "anon";
GRANT SELECT("bio") ON TABLE "public"."profiles" TO "authenticated";



GRANT SELECT("github_url") ON TABLE "public"."profiles" TO "anon";
GRANT SELECT("github_url") ON TABLE "public"."profiles" TO "authenticated";



GRANT SELECT("linkedin_url") ON TABLE "public"."profiles" TO "anon";
GRANT SELECT("linkedin_url") ON TABLE "public"."profiles" TO "authenticated";



GRANT SELECT("bluesky_url") ON TABLE "public"."profiles" TO "anon";
GRANT SELECT("bluesky_url") ON TABLE "public"."profiles" TO "authenticated";



GRANT SELECT("created_at") ON TABLE "public"."profiles" TO "anon";
GRANT SELECT("created_at") ON TABLE "public"."profiles" TO "authenticated";



GRANT SELECT("updated_at") ON TABLE "public"."profiles" TO "anon";
GRANT SELECT("updated_at") ON TABLE "public"."profiles" TO "authenticated";



GRANT SELECT("is_setup") ON TABLE "public"."profiles" TO "anon";
GRANT SELECT("is_setup") ON TABLE "public"."profiles" TO "authenticated";



GRANT ALL ON TABLE "public"."publication_pdf_assets" TO "anon";
GRANT ALL ON TABLE "public"."publication_pdf_assets" TO "authenticated";
GRANT ALL ON TABLE "public"."publication_pdf_assets" TO "service_role";



GRANT ALL ON TABLE "public"."publications" TO "anon";
GRANT ALL ON TABLE "public"."publications" TO "authenticated";
GRANT ALL ON TABLE "public"."publications" TO "service_role";



GRANT ALL ON TABLE "public"."semantic_scholar_rate_limit_state" TO "anon";
GRANT ALL ON TABLE "public"."semantic_scholar_rate_limit_state" TO "authenticated";
GRANT ALL ON TABLE "public"."semantic_scholar_rate_limit_state" TO "service_role";



GRANT ALL ON TABLE "public"."smart_collections" TO "anon";
GRANT ALL ON TABLE "public"."smart_collections" TO "authenticated";
GRANT ALL ON TABLE "public"."smart_collections" TO "service_role";



GRANT ALL ON TABLE "public"."tags" TO "anon";
GRANT ALL ON TABLE "public"."tags" TO "authenticated";
GRANT ALL ON TABLE "public"."tags" TO "service_role";



GRANT ALL ON TABLE "public"."user_google_drive_links" TO "anon";
GRANT ALL ON TABLE "public"."user_google_drive_links" TO "authenticated";
GRANT ALL ON TABLE "public"."user_google_drive_links" TO "service_role";



GRANT ALL ON TABLE "public"."user_provider_keys" TO "service_role";



GRANT ALL ON TABLE "public"."vault_access_requests" TO "anon";
GRANT ALL ON TABLE "public"."vault_access_requests" TO "authenticated";
GRANT ALL ON TABLE "public"."vault_access_requests" TO "service_role";



GRANT ALL ON TABLE "public"."vault_favorites" TO "anon";
GRANT ALL ON TABLE "public"."vault_favorites" TO "authenticated";
GRANT ALL ON TABLE "public"."vault_favorites" TO "service_role";



GRANT ALL ON TABLE "public"."vault_forks" TO "anon";
GRANT ALL ON TABLE "public"."vault_forks" TO "authenticated";
GRANT ALL ON TABLE "public"."vault_forks" TO "service_role";



GRANT ALL ON TABLE "public"."vault_papers" TO "anon";
GRANT ALL ON TABLE "public"."vault_papers" TO "authenticated";
GRANT ALL ON TABLE "public"."vault_papers" TO "service_role";



GRANT ALL ON TABLE "public"."vault_publications" TO "anon";
GRANT ALL ON TABLE "public"."vault_publications" TO "authenticated";
GRANT ALL ON TABLE "public"."vault_publications" TO "service_role";



GRANT ALL ON TABLE "public"."vault_sections" TO "anon";
GRANT ALL ON TABLE "public"."vault_sections" TO "authenticated";
GRANT ALL ON TABLE "public"."vault_sections" TO "service_role";



GRANT ALL ON TABLE "public"."vault_shares" TO "anon";
GRANT ALL ON TABLE "public"."vault_shares" TO "authenticated";
GRANT ALL ON TABLE "public"."vault_shares" TO "service_role";



GRANT ALL ON TABLE "public"."vault_stats" TO "anon";
GRANT ALL ON TABLE "public"."vault_stats" TO "authenticated";
GRANT ALL ON TABLE "public"."vault_stats" TO "service_role";



GRANT ALL ON TABLE "public"."vaults" TO "anon";
GRANT ALL ON TABLE "public"."vaults" TO "authenticated";
GRANT ALL ON TABLE "public"."vaults" TO "service_role";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";































