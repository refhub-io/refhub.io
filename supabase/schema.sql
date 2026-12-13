-- refhub: production schema through migration 20261129160000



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


CREATE OR REPLACE FUNCTION "public"."get_codex_topic"("p_topic" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
DECLARE
  topic text := btrim(regexp_replace(replace(lower(COALESCE(p_topic, '')), '-', ' '), '\s+', ' ', 'g'));
  vault_ids uuid[];
  public_ids uuid[];
  topic_tag_ids uuid[];
  candidate_ids uuid[];
  paper_ids uuid[];
  paper_vault_ids uuid[];
  link_tag_ids uuid[];
  result jsonb;
BEGIN
  IF topic = '' THEN
    RETURN jsonb_build_object('vault_publications', '[]'::jsonb, 'vaults', '[]'::jsonb, 'publication_tags', '[]'::jsonb,
      'tags', '[]'::jsonb, 'publication_relations', '[]'::jsonb, 'popularity', '[]'::jsonb, 'owners', '[]'::jsonb);
  END IF;

  vault_ids := ARRAY(SELECT v.id FROM public.vaults AS v WHERE v.visibility = 'public');
  public_ids := ARRAY(SELECT vp.id FROM public.vault_publications AS vp WHERE vp.vault_id = ANY (vault_ids));
  topic_tag_ids := ARRAY(
    SELECT t.id FROM public.tags AS t
    WHERE btrim(regexp_replace(replace(lower(t.name), '-', ' '), '\s+', ' ', 'g')) = topic);

  -- Papers whose keywords or notes mention the topic, or that carry a tag named like it.
  candidate_ids := ARRAY(
    SELECT m.id FROM public.codex_public_papers_mentioning(topic) AS m(id)
    UNION
    SELECT pt.vault_publication_id FROM public.tag_links_for_papers(public_ids, '{}') AS pt
    WHERE pt.tag_id = ANY (topic_tag_ids));

  -- And the public papers related to them, either way round.
  paper_ids := ARRAY(
    SELECT unnest(candidate_ids)
    UNION
    SELECT vp.id
    FROM public.relations_for_papers(candidate_ids) AS r
    JOIN public.vault_publications AS vp
      ON vp.id = CASE WHEN r.publication_id = ANY (candidate_ids) THEN r.related_publication_id ELSE r.publication_id END
    WHERE vp.vault_id = ANY (vault_ids));
  paper_vault_ids := ARRAY(SELECT DISTINCT vp.vault_id FROM public.vault_publications AS vp WHERE vp.id = ANY (paper_ids));

  WITH links AS (
    SELECT pt.id, pt.vault_publication_id, pt.tag_id FROM public.tag_links_for_papers(paper_ids, '{}') AS pt
  )
  SELECT jsonb_build_object(
    -- By id, the order the page used to read the corpus in, so ties sort as before.
    'vault_publications', COALESCE((
      SELECT jsonb_agg(to_jsonb(vp) ORDER BY vp.id)
      FROM public.vault_publications AS vp WHERE vp.id = ANY (paper_ids)), '[]'::jsonb),
    'vaults', COALESCE((
      SELECT jsonb_agg(to_jsonb(v) ORDER BY v.id)
      FROM public.vaults AS v WHERE v.id = ANY (paper_vault_ids)), '[]'::jsonb),
    'publication_tags', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('vault_publication_id', l.vault_publication_id, 'tag_id', l.tag_id) ORDER BY l.id)
      FROM links AS l), '[]'::jsonb),
    'tags', COALESCE((
      SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id)
      FROM public.tags AS t WHERE t.id = ANY (ARRAY(SELECT DISTINCT l.tag_id FROM links AS l))), '[]'::jsonb),
    -- Only relations with a candidate at one end and a returned paper at the other: the page
    -- ignores the rest.
    'publication_relations', COALESCE((
      SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id)
      FROM public.relations_for_papers(candidate_ids) AS r
      WHERE r.publication_id = ANY (paper_ids) AND r.related_publication_id = ANY (paper_ids)), '[]'::jsonb),
    'popularity', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'vault_id', v.id,
        'favorites', (SELECT count(*) FROM public.vault_favorites AS f WHERE f.vault_id = v.id),
        'forks', (SELECT count(*) FROM public.vault_forks AS f WHERE f.original_vault_id = v.id)) ORDER BY v.id)
      FROM public.vaults AS v WHERE v.id = ANY (paper_vault_ids)), '[]'::jsonb),
    'owners', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('user_id', p.user_id, 'display_name', p.display_name, 'username', p.username) ORDER BY p.user_id)
      FROM public.profiles AS p
      WHERE p.user_id = ANY (ARRAY(SELECT DISTINCT v.user_id FROM public.vaults AS v WHERE v.id = ANY (paper_vault_ids)))), '[]'::jsonb)
  ) INTO result;
  RETURN result;
END;
$$;


ALTER FUNCTION "public"."get_codex_topic"("p_topic" "text") OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."get_library"() RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
DECLARE
  me uuid := auth.uid();
  my_email text := auth.email();
  vault_ids uuid[];
  vp_ids uuid[];
  original_ids uuid[];
  pub_ids uuid[];
  paper_ids uuid[];
  result jsonb;
BEGIN
  -- The vaults the caller owns, or that are shared with them by account or by address.
  SELECT COALESCE(array_agg(mine.id), '{}') INTO vault_ids FROM (
    SELECT v.id FROM public.vaults AS v WHERE v.user_id = me
    UNION
    SELECT s.vault_id FROM public.vault_shares AS s WHERE s.shared_with_user_id = me
    UNION
    SELECT s.vault_id FROM public.vault_shares AS s WHERE s.shared_with_email = my_email
  ) AS mine;

  SELECT COALESCE(array_agg(vp.id), '{}'),
         COALESCE(array_agg(DISTINCT vp.original_publication_id) FILTER (WHERE vp.original_publication_id IS NOT NULL), '{}')
    INTO vp_ids, original_ids
    FROM public.vault_publications AS vp
    WHERE vp.vault_id = ANY (vault_ids);

  -- The caller's own papers, and the canonical rows their vault papers point to.
  SELECT COALESCE(array_agg(readable.id), '{}') INTO pub_ids FROM (
    SELECT p.id FROM public.publications AS p WHERE p.user_id = me
    UNION
    SELECT p.id FROM public.publications AS p WHERE p.id = ANY (original_ids)
  ) AS readable;
  paper_ids := vp_ids || pub_ids;

  SELECT jsonb_build_object(
    'publications', COALESCE(
      (SELECT jsonb_agg(to_jsonb(p) ORDER BY p.created_at DESC, p.id)
       FROM public.publications AS p WHERE p.id = ANY (pub_ids)), '[]'::jsonb),
    'vault_publications', COALESCE(
      (SELECT jsonb_agg(to_jsonb(vp) ORDER BY vp.created_at DESC, vp.id)
       FROM public.vault_publications AS vp WHERE vp.id = ANY (vp_ids)), '[]'::jsonb),
    'publication_tags', COALESCE(
      (SELECT jsonb_agg(jsonb_build_object(
         'id', pt.id, 'publication_id', pt.publication_id,
         'vault_publication_id', pt.vault_publication_id, 'tag_id', pt.tag_id) ORDER BY pt.id)
       FROM public.tag_links_for_papers(vp_ids, pub_ids) AS pt), '[]'::jsonb),
    'publication_relations', COALESCE(
      (SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id)
       FROM public.relations_for_papers(paper_ids) AS r), '[]'::jsonb),
    'pdf_assets', COALESCE(
      (SELECT jsonb_agg(jsonb_build_object(
         'publication_id', a.publication_id, 'vault_publication_id', a.vault_publication_id,
         'stored_pdf_url', a.stored_pdf_url) ORDER BY a.id)
       FROM public.publication_pdf_assets AS a
       WHERE a.storage_provider = 'google_drive' AND a.status = 'stored'
         AND (a.vault_publication_id = ANY (vp_ids) OR a.publication_id = ANY (pub_ids))), '[]'::jsonb),
    'tags', COALESCE(
      (SELECT jsonb_agg(to_jsonb(t) ORDER BY t.name, t.id)
       FROM public.tags AS t
       WHERE (t.user_id = me AND t.vault_id IS NULL) OR t.vault_id = ANY (vault_ids)), '[]'::jsonb)
  ) INTO result;
  RETURN result;
END;
$$;


ALTER FUNCTION "public"."get_library"() OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."get_vault_content"("p_vault_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
DECLARE
  me uuid := auth.uid();
  vp_ids uuid[];
  original_ids uuid[];
  paper_ids uuid[];
  result jsonb;
BEGIN
  SELECT COALESCE(array_agg(vp.id), '{}'),
         COALESCE(array_agg(DISTINCT vp.original_publication_id) FILTER (WHERE vp.original_publication_id IS NOT NULL), '{}')
    INTO vp_ids, original_ids
    FROM public.vault_publications AS vp
    WHERE vp.vault_id = p_vault_id;
  paper_ids := vp_ids || original_ids;

  SELECT jsonb_build_object(
    'vault', (SELECT to_jsonb(v) FROM public.vaults AS v WHERE v.id = p_vault_id),
    'vault_publications', COALESCE(
      (SELECT jsonb_agg(to_jsonb(vp) ORDER BY vp.created_at DESC, vp.id)
       FROM public.vault_publications AS vp WHERE vp.id = ANY (vp_ids)), '[]'::jsonb),
    -- The vault's tags first, then the caller's personal ones, each by name.
    'tags', COALESCE(
      (SELECT jsonb_agg(to_jsonb(t) ORDER BY t.vault_id IS NULL, t.name, t.id)
       FROM public.tags AS t
       WHERE t.vault_id = p_vault_id OR (t.user_id = me AND t.vault_id IS NULL)), '[]'::jsonb),
    'vault_shares', COALESCE(
      (SELECT jsonb_agg(to_jsonb(s) ORDER BY s.created_at, s.id)
       FROM public.vault_shares AS s WHERE s.vault_id = p_vault_id), '[]'::jsonb),
    'publication_tags', COALESCE(
      (SELECT jsonb_agg(to_jsonb(pt) ORDER BY pt.id)
       FROM public.tag_links_for_papers(vp_ids, original_ids) AS pt), '[]'::jsonb),
    'publication_relations', COALESCE(
      (SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id)
       FROM public.relations_for_papers(paper_ids) AS r), '[]'::jsonb),
    -- Stored PDFs: each vault copy's own, and its canonical paper's as the fallback.
    'pdf_assets', COALESCE(
      (SELECT jsonb_agg(jsonb_build_object(
         'publication_id', a.publication_id, 'vault_publication_id', a.vault_publication_id,
         'stored_pdf_url', a.stored_pdf_url) ORDER BY a.id)
       FROM public.publication_pdf_assets AS a
       WHERE a.storage_provider = 'google_drive' AND a.status = 'stored'
         AND (a.vault_publication_id = ANY (vp_ids)
              OR (a.vault_publication_id IS NULL AND a.publication_id = ANY (original_ids)))), '[]'::jsonb)
  ) INTO result;
  RETURN result;
END;
$$;


ALTER FUNCTION "public"."get_vault_content"("p_vault_id" "uuid") OWNER TO "postgres";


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
    CONSTRAINT "api_keys_scopes_check" CHECK (("cardinality"("scopes") > 0))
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
    "authors" "text"[],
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
    CONSTRAINT "vault_publications_reading_state_check" CHECK (("reading_state" = ANY (ARRAY['unread'::"text", 'skimmed'::"text", 'read'::"text"])))
);

ALTER TABLE ONLY "public"."vault_publications" REPLICA IDENTITY FULL;


ALTER TABLE "public"."vault_publications" OWNER TO "postgres";


COMMENT ON COLUMN "public"."vault_publications"."updated_by" IS 'The user who last updated this vault publication';



COMMENT ON COLUMN "public"."vault_publications"."reading_state" IS 'Personal reading-progress tracker: unread, skimmed, or read. Independent per vault copy, never synced across sibling copies or the canonical row.';



COMMENT ON COLUMN "public"."vault_publications"."important" IS 'User-starred importance flag, orthogonal to reading_state.';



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



CREATE OR REPLACE TRIGGER "enforce_forked_vaults_public" BEFORE UPDATE ON "public"."vaults" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_forked_vaults_public"();



CREATE OR REPLACE TRIGGER "inbox_items_set_updated_at" BEFORE UPDATE ON "public"."inbox_items" FOR EACH ROW EXECUTE FUNCTION "public"."set_inbox_items_updated_at"();



CREATE OR REPLACE TRIGGER "link_vault_share_to_account" BEFORE INSERT OR UPDATE OF "shared_with_email", "shared_with_user_id" ON "public"."vault_shares" FOR EACH ROW EXECUTE FUNCTION "public"."link_vault_share_to_account"();



CREATE OR REPLACE TRIGGER "on_vault_favorited" AFTER INSERT ON "public"."vault_favorites" FOR EACH ROW EXECUTE FUNCTION "public"."notify_vault_favorited"();



CREATE OR REPLACE TRIGGER "on_vault_forked" AFTER INSERT ON "public"."vault_forks" FOR EACH ROW EXECUTE FUNCTION "public"."notify_vault_forked"();



CREATE OR REPLACE TRIGGER "on_vault_shared" AFTER INSERT ON "public"."vault_shares" FOR EACH ROW EXECUTE FUNCTION "public"."notify_vault_shared"();



CREATE OR REPLACE TRIGGER "publication_pdf_assets_updated_at" BEFORE UPDATE ON "public"."publication_pdf_assets" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "publication_relations_broadcast" AFTER INSERT OR DELETE OR UPDATE ON "public"."publication_relations" FOR EACH ROW EXECUTE FUNCTION "public"."broadcast_vault_paper_change"();



CREATE OR REPLACE TRIGGER "publication_tags_broadcast" AFTER INSERT OR DELETE OR UPDATE ON "public"."publication_tags" FOR EACH ROW EXECUTE FUNCTION "public"."broadcast_vault_paper_change"();



CREATE OR REPLACE TRIGGER "trg_notify_vault_access_requested" AFTER INSERT ON "public"."vault_access_requests" FOR EACH ROW EXECUTE FUNCTION "public"."notify_vault_access_requested"();



CREATE OR REPLACE TRIGGER "trg_notify_vault_access_status_changed" AFTER UPDATE OF "status" ON "public"."vault_access_requests" FOR EACH ROW WHEN (("old"."status" IS DISTINCT FROM "new"."status")) EXECUTE FUNCTION "public"."notify_vault_access_status_changed"();



CREATE OR REPLACE TRIGGER "trigger_update_tag_depth" BEFORE INSERT OR UPDATE OF "parent_id" ON "public"."tags" FOR EACH ROW EXECUTE FUNCTION "public"."update_tag_depth"();



CREATE OR REPLACE TRIGGER "update_profiles_updated_at" BEFORE UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_publications_updated_at" BEFORE UPDATE ON "public"."publications" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_vaults_updated_at" BEFORE UPDATE ON "public"."vaults" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "user_google_drive_links_updated_at" BEFORE UPDATE ON "public"."user_google_drive_links" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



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



CREATE POLICY "Users can access publication tags for accessible publications" ON "public"."publication_tags" FOR SELECT TO "authenticated", "anon" USING (((("publication_id" IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM "public"."publications" "p"
  WHERE (("p"."id" = "publication_tags"."publication_id") AND ("p"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))) OR (("publication_id" IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM ((("public"."publications" "p"
     LEFT JOIN "public"."vault_papers" "vp" ON (("p"."id" = "vp"."publication_id")))
     LEFT JOIN "public"."vaults" "v" ON (("vp"."vault_id" = "v"."id")))
     LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")))))
  WHERE (("p"."id" = "publication_tags"."publication_id") AND (("p"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (("v"."id" IS NOT NULL) AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (("vs"."shared_with_user_id" IS NOT NULL) AND ("vs"."role" IS NOT NULL)) OR ("v"."visibility" = 'public'::"public"."vault_visibility")))))))) OR (("vault_publication_id" IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM (("public"."vault_publications" "vp"
     LEFT JOIN "public"."vaults" "v" ON (("vp"."vault_id" = "v"."id")))
     LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")))))
  WHERE (("vp"."id" = "publication_tags"."vault_publication_id") AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (("vs"."shared_with_user_id" IS NOT NULL) AND ("vs"."role" IS NOT NULL)) OR ("v"."visibility" = 'public'::"public"."vault_visibility"))))))));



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



CREATE POLICY "Users can manage publication tags for own publications and acce" ON "public"."publication_tags" TO "authenticated" USING (((("publication_id" IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM "public"."publications" "p"
  WHERE (("p"."id" = "publication_tags"."publication_id") AND ("p"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))) OR (("publication_id" IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM ((("public"."publications" "p"
     LEFT JOIN "public"."vault_papers" "vp" ON (("p"."id" = "vp"."publication_id")))
     LEFT JOIN "public"."vaults" "v" ON (("vp"."vault_id" = "v"."id")))
     LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")))))
  WHERE (("p"."id" = "publication_tags"."publication_id") AND (("p"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (("v"."id" IS NOT NULL) AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (("vs"."shared_with_user_id" IS NOT NULL) AND ("vs"."role" IS NOT NULL) AND ("vs"."role" <> 'viewer'::"public"."vault_permission"))))))))) OR (("vault_publication_id" IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM (("public"."vault_publications" "vp"
     LEFT JOIN "public"."vaults" "v" ON (("vp"."vault_id" = "v"."id")))
     LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")))))
  WHERE (("vp"."id" = "publication_tags"."vault_publication_id") AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (("vs"."shared_with_user_id" IS NOT NULL) AND ("vs"."role" IS NOT NULL) AND ("vs"."role" <> 'viewer'::"public"."vault_permission"))))))))) WITH CHECK ((((("publication_id" IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM "public"."publications" "p"
  WHERE (("p"."id" = "publication_tags"."publication_id") AND ("p"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))) OR (("publication_id" IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM ((("public"."publications" "p"
     LEFT JOIN "public"."vault_papers" "vp" ON (("p"."id" = "vp"."publication_id")))
     LEFT JOIN "public"."vaults" "v" ON (("vp"."vault_id" = "v"."id")))
     LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")))))
  WHERE (("p"."id" = "publication_tags"."publication_id") AND (("p"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (("v"."id" IS NOT NULL) AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (("vs"."shared_with_user_id" IS NOT NULL) AND ("vs"."role" IS NOT NULL) AND ("vs"."role" <> 'viewer'::"public"."vault_permission"))))))))) OR (("vault_publication_id" IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM (("public"."vault_publications" "vp"
     LEFT JOIN "public"."vaults" "v" ON (("vp"."vault_id" = "v"."id")))
     LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")))))
  WHERE (("vp"."id" = "publication_tags"."vault_publication_id") AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (("vs"."shared_with_user_id" IS NOT NULL) AND ("vs"."role" IS NOT NULL) AND ("vs"."role" <> 'viewer'::"public"."vault_permission")))))))) AND ((("vault_publication_id" IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM ("public"."tags" "t"
     JOIN "public"."vault_publications" "vp" ON (("vp"."id" = "publication_tags"."vault_publication_id")))
  WHERE (("t"."id" = "publication_tags"."tag_id") AND (("t"."vault_id" = "vp"."vault_id") OR (("t"."vault_id" IS NULL) AND ("t"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))))) OR (("vault_publication_id" IS NULL) AND ("publication_id" IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM "public"."tags" "t"
  WHERE (("t"."id" = "publication_tags"."tag_id") AND (("t"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (EXISTS ( SELECT 1
           FROM ("public"."vaults" "v"
             LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")))))
          WHERE (("v"."id" = "t"."vault_id") AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (("vs"."shared_with_user_id" IS NOT NULL) AND ("vs"."role" IS NOT NULL) AND ("vs"."role" <> 'viewer'::"public"."vault_permission"))))))))))))));



CREATE POLICY "Users can manage vault papers" ON "public"."vault_papers" TO "authenticated" USING (((( SELECT "auth"."uid"() AS "uid") = "added_by") OR (EXISTS ( SELECT 1
   FROM "public"."vaults" "v"
  WHERE (("v"."id" = "vault_papers"."vault_id") AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (EXISTS ( SELECT 1
           FROM "public"."vault_shares" "vs"
          WHERE (("vs"."vault_id" = "v"."id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("vs"."role" = ANY (ARRAY['editor'::"public"."vault_permission", 'owner'::"public"."vault_permission"]))))))))))) WITH CHECK (((( SELECT "auth"."uid"() AS "uid") = "added_by") OR (EXISTS ( SELECT 1
   FROM "public"."vaults" "v"
  WHERE (("v"."id" = "vault_papers"."vault_id") AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (EXISTS ( SELECT 1
           FROM "public"."vault_shares" "vs"
          WHERE (("vs"."vault_id" = "v"."id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("vs"."role" = ANY (ARRAY['editor'::"public"."vault_permission", 'owner'::"public"."vault_permission"])))))))))));



CREATE POLICY "Users can manage vault publications in editable vaults" ON "public"."vault_publications" TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM ("public"."vaults" "v"
     LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = "auth"."uid"()))))
  WHERE (("v"."id" = "vault_publications"."vault_id") AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = "auth"."uid"()) OR (("vs"."shared_with_user_id" IS NOT NULL) AND ("vs"."role" IS NOT NULL) AND ("vs"."role" <> 'viewer'::"public"."vault_permission"))))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM ("public"."vaults" "v"
     LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = "auth"."uid"()))))
  WHERE (("v"."id" = "vault_publications"."vault_id") AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = "auth"."uid"()) OR (("vs"."shared_with_user_id" IS NOT NULL) AND ("vs"."role" IS NOT NULL) AND ("vs"."role" <> 'viewer'::"public"."vault_permission")))))));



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



CREATE POLICY "Users can view shared vaults" ON "public"."vaults" FOR SELECT TO "authenticated" USING ("public"."user_can_access_vault"("id", 'viewer'::"text"));



CREATE POLICY "Users can view stats for accessible vaults" ON "public"."vault_stats" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."vaults"
  WHERE (("vaults"."id" = "vault_stats"."vault_id") AND (("vaults"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR ("vaults"."visibility" = 'public'::"public"."vault_visibility") OR "public"."user_can_access_vault"("vaults"."id", 'viewer'::"text"))))));



CREATE POLICY "Users can view vault papers" ON "public"."vault_papers" FOR SELECT USING (((( SELECT "auth"."uid"() AS "uid") = "added_by") OR (EXISTS ( SELECT 1
   FROM "public"."vaults" "v"
  WHERE (("v"."id" = "vault_papers"."vault_id") AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR ("v"."visibility" = 'public'::"public"."vault_visibility") OR (EXISTS ( SELECT 1
           FROM "public"."vault_shares" "vs"
          WHERE (("vs"."vault_id" = "v"."id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")))))))))));



CREATE POLICY "Users can view vault publications in accessible vaults" ON "public"."vault_publications" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM ("public"."vaults" "v"
     LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = ( SELECT "auth"."uid"() AS "uid")))))
  WHERE (("v"."id" = "vault_publications"."vault_id") AND (("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (("vs"."shared_with_user_id" IS NOT NULL) AND ("vs"."role" IS NOT NULL)) OR ("v"."visibility" = 'public'::"public"."vault_visibility"))))));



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
   FROM ("public"."vault_publications" "vp"
     JOIN "public"."vaults" "v" ON (("vp"."vault_id" = "v"."id")))
  WHERE ((("vp"."id" = "publication_relations"."publication_id") OR ("vp"."id" = "publication_relations"."related_publication_id")) AND ("v"."user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("v"."archived_at" IS NULL))))));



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



CREATE POLICY "publication_relations_update" ON "public"."publication_relations" FOR UPDATE TO "authenticated" USING (("created_by" = ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK ((("created_by" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM (("public"."vault_publications" "vp"
     JOIN "public"."vaults" "v" ON (("vp"."vault_id" = "v"."id")))
     LEFT JOIN "public"."vault_shares" "vs" ON ((("v"."id" = "vs"."vault_id") AND ("vs"."shared_with_user_id" = "auth"."uid"()))))
  WHERE (("vp"."id" = "publication_relations"."publication_id") AND ("v"."archived_at" IS NULL) AND (("v"."user_id" = "auth"."uid"()) OR (("vs"."shared_with_user_id" IS NOT NULL) AND ("vs"."role" = ANY (ARRAY['editor'::"public"."vault_permission", 'owner'::"public"."vault_permission"])))))))));



ALTER TABLE "public"."publication_tags" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."publications" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."semantic_scholar_rate_limit_state" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "service_role manages api_key_vaults" ON "public"."api_key_vaults" TO "service_role" USING (true) WITH CHECK (true);



CREATE POLICY "service_role manages api_keys" ON "public"."api_keys" TO "service_role" USING (true) WITH CHECK (true);



CREATE POLICY "service_role manages api_request_audit_logs" ON "public"."api_request_audit_logs" TO "service_role" USING (true) WITH CHECK (true);



ALTER TABLE "public"."smart_collections" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."tags" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."user_google_drive_links" ENABLE ROW LEVEL SECURITY;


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



REVOKE ALL ON FUNCTION "public"."broadcast_vault_paper_change"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."broadcast_vault_paper_change"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."can_edit_vault"("p_vault_id" "uuid", "p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_edit_vault"("p_vault_id" "uuid", "p_user_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."codex_keyword_topics"("p_keywords" "text"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."codex_keyword_topics"("p_keywords" "text"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."codex_keyword_topics"("p_keywords" "text"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."codex_public_papers_mentioning"("p_topic" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."codex_public_papers_mentioning"("p_topic" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."codex_public_papers_mentioning"("p_topic" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."codex_public_papers_mentioning"("p_topic" "text") TO "service_role";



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



GRANT ALL ON FUNCTION "public"."enforce_forked_vaults_public"() TO "anon";
GRANT ALL ON FUNCTION "public"."enforce_forked_vaults_public"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_forked_vaults_public"() TO "service_role";



GRANT ALL ON FUNCTION "public"."enforce_vault_archive_immutability"() TO "anon";
GRANT ALL ON FUNCTION "public"."enforce_vault_archive_immutability"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_vault_archive_immutability"() TO "service_role";



GRANT ALL ON FUNCTION "public"."enforce_vault_section_owner_only"() TO "anon";
GRANT ALL ON FUNCTION "public"."enforce_vault_section_owner_only"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_vault_section_owner_only"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."find_profile_by_email"("p_email" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."find_profile_by_email"("p_email" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."find_profile_by_email"("p_email" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_codex_topic"("p_topic" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_codex_topic"("p_topic" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."get_codex_topic"("p_topic" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_codex_topic"("p_topic" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_codex_topics"("p_query" "text", "p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_codex_topics"("p_query" "text", "p_limit" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."get_codex_topics"("p_query" "text", "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_codex_topics"("p_query" "text", "p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_codex_vaults"("p_search" "text", "p_category" "text", "p_limit" integer, "p_after_updated_at" timestamp with time zone, "p_after_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_codex_vaults"("p_search" "text", "p_category" "text", "p_limit" integer, "p_after_updated_at" timestamp with time zone, "p_after_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_codex_vaults"("p_search" "text", "p_category" "text", "p_limit" integer, "p_after_updated_at" timestamp with time zone, "p_after_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_codex_vaults"("p_search" "text", "p_category" "text", "p_limit" integer, "p_after_updated_at" timestamp with time zone, "p_after_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_library"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_library"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_library"() TO "service_role";



GRANT ALL ON FUNCTION "public"."get_researcher_stats"("p_user_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."get_researcher_stats"("p_user_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_researcher_stats"("p_user_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_researchers"("p_search" "text", "p_sort" "text", "p_limit" integer, "p_offset" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_researchers"("p_search" "text", "p_sort" "text", "p_limit" integer, "p_offset" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_researchers"("p_search" "text", "p_sort" "text", "p_limit" integer, "p_offset" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_vault_content"("p_vault_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_vault_content"("p_vault_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_vault_content"("p_vault_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."get_vault_content"("p_vault_id" "uuid") TO "anon";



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



REVOKE ALL ON FUNCTION "public"."link_vault_share_to_account"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."link_vault_share_to_account"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."link_vault_shares_for_account"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."link_vault_shares_for_account"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_vault_access_requested"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_vault_access_status_changed"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_vault_favorited"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_vault_forked"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_vault_shared"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."paper_edit_syncs"("p_vault_id" "uuid", "p_original_id" "uuid", "p_actor_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."paper_edit_syncs"("p_vault_id" "uuid", "p_original_id" "uuid", "p_actor_user_id" "uuid") TO "service_role";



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































