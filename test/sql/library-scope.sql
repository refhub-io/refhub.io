-- "All papers" confined to some vaults: list_library_papers(..., p_vault_ids)
-- (supabase/migrations/20270104000000_library_vault_scope.sql), against the local stack with
-- test/seed.sh's users. Run with test/sql/run.sh. Everything rolls back.
--
-- The API searches everything a key may read through list_library_papers. A key limited to some
-- vaults passes them as p_vault_ids: the list then holds only the copies in those vaults, never a
-- library record (the caller's own paper, with its own notes and tags), and an entry's vaults,
-- copies and tags name nothing outside them. A scope can't widen what the caller may read.
--
-- alex owns vaults V (Alpha, Beta) and W (a second copy of Alpha), and has a library-only paper
-- (Gamma) and a personal tag on Alpha's library record. tom is a stranger.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p
WHERE p.username IN ('alex_chen', 'tom_becker');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 2 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid);
CREATE FUNCTION pg_temp.uid(name text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = name $$;
CREATE FUNCTION pg_temp.fx(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM fx WHERE name = n $$;

DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen');
  v uuid; w uuid; alpha_lib uuid; alpha_v uuid; alpha_w uuid; t_vault uuid; t_personal uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('scope V', alex, 'private') RETURNING id INTO v;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('scope W', alex, 'private') RETURNING id INTO w;
  PERFORM public.create_vault_publication_as(v, '{"title": "scopetest alpha", "authors": ["Zed Zimmer"], "year": 2019}'::jsonb, '{}', alex);
  PERFORM public.create_vault_publication_as(v, '{"title": "scopetest beta graphs", "authors": ["Ann Abel"], "year": 2021}'::jsonb, '{}', alex);
  SELECT id, original_publication_id INTO alpha_v, alpha_lib FROM public.vault_publications WHERE vault_id = v AND title = 'scopetest alpha';
  INSERT INTO public.vault_publications (vault_id, original_publication_id, title, authors, created_by)
    VALUES (w, alpha_lib, 'scopetest alpha', '{}', alex) RETURNING id INTO alpha_w;
  INSERT INTO public.publications (user_id, title, authors, notes) VALUES (alex, 'scopetest gamma', '{}', 'private library note');
  INSERT INTO public.tags (user_id, vault_id, name) VALUES (alex, v, 'scope vault tag') RETURNING id INTO t_vault;
  INSERT INTO public.tags (user_id, vault_id, name) VALUES (alex, NULL, 'scope personal tag') RETURNING id INTO t_personal;
  INSERT INTO public.publication_tags (vault_publication_id, tag_id) VALUES (alpha_v, t_vault);
  INSERT INTO public.publication_tags (publication_id, tag_id) VALUES (alpha_lib, t_personal);
  INSERT INTO fx VALUES ('V', v), ('W', w), ('alpha_lib', alpha_lib), ('alpha_v', alpha_v), ('alpha_w', alpha_w),
    ('t_vault', t_vault), ('t_personal', t_personal);
END $$;
GRANT SELECT ON fx, who TO authenticated, anon;

CREATE FUNCTION pg_temp.as_json(p_user text, p_sql text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE result jsonb;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', pg_temp.uid(p_user)::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  EXECUTE p_sql INTO result;
  EXECUTE 'RESET ROLE';
  RETURN result;
END $$;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
-- A search for "scopetest" as p_user, confined to the named vaults (none: no scope; '{}': an empty one).
CREATE FUNCTION pg_temp.search(p_user text, p_scope text[], p_query text DEFAULT 'scopetest') RETURNS jsonb LANGUAGE sql AS $$
  SELECT pg_temp.as_json(p_user, format(
    'SELECT public.list_library_papers(p_query => %L, p_sort => %L, p_direction => %L, p_vault_ids => %L::uuid[])',
    p_query, 'title', 'asc',
    CASE WHEN p_scope IS NULL THEN NULL ELSE COALESCE((SELECT array_agg(pg_temp.fx(n))::text FROM unnest(p_scope) AS n), '{}') END)) $$;
CREATE FUNCTION pg_temp.titles(page jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(p->>'title', ' | ' ORDER BY ord), '') FROM jsonb_array_elements(page->'papers') WITH ORDINALITY AS t(p, ord) $$;
CREATE FUNCTION pg_temp.entry(page jsonb, p_title text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT p FROM jsonb_array_elements(page->'papers') AS p WHERE p->>'title' = p_title $$;
CREATE FUNCTION pg_temp.ids(j jsonb) RETURNS uuid[] LANGUAGE sql AS $$
  SELECT COALESCE(array_agg(x::uuid ORDER BY x), '{}') FROM jsonb_array_elements_text(COALESCE(j, '[]'::jsonb)) AS x $$;

DO $$
DECLARE r jsonb; alpha jsonb; alpha_id text;
BEGIN
  -- No scope: everything, as before.
  r := pg_temp.search('alex_chen', NULL);
  PERFORM pg_temp.expect('no scope: library-only papers and library records are listed',
    pg_temp.titles(r) = 'scopetest alpha | scopetest beta graphs | scopetest gamma');
  alpha_id := (pg_temp.entry(r, 'scopetest alpha'))->>'id';
  PERFORM pg_temp.expect('no scope: alpha is its library record, in both vaults, with its personal tag',
    alpha_id::uuid = pg_temp.fx('alpha_lib')
    AND pg_temp.ids(r->'vaults'->alpha_id) = (SELECT array_agg(x ORDER BY x) FROM unnest(ARRAY[pg_temp.fx('V'), pg_temp.fx('W')]) AS x)
    AND pg_temp.fx('t_personal') = ANY (pg_temp.ids(r->'tags'->alpha_id)));

  -- Scope V: only V's copies, no library records.
  r := pg_temp.search('alex_chen', ARRAY['V']);
  PERFORM pg_temp.expect('scope V: only the papers in V', pg_temp.titles(r) = 'scopetest alpha | scopetest beta graphs');
  PERFORM pg_temp.expect('scope V: total counts only V', (r->>'total')::int = 2);
  alpha := pg_temp.entry(r, 'scopetest alpha');
  alpha_id := alpha->>'id';
  PERFORM pg_temp.expect('scope V: alpha is its copy in V, not the library record',
    alpha_id::uuid = pg_temp.fx('alpha_v') AND (alpha->>'is_library_record')::boolean = false);
  PERFORM pg_temp.expect('scope V: alpha names only vault V and its copy there',
    pg_temp.ids(r->'vaults'->alpha_id) = ARRAY[pg_temp.fx('V')] AND pg_temp.ids(r->'copies'->alpha_id) = ARRAY[pg_temp.fx('alpha_v')]);
  PERFORM pg_temp.expect('scope V: the vault tag shows, the personal tag does not',
    pg_temp.ids(r->'tags'->alpha_id) = ARRAY[pg_temp.fx('t_vault')]);
  PERFORM pg_temp.expect('scope V: the library record''s notes do not show', alpha->>'notes' IS DISTINCT FROM 'private library note');

  -- Scope W: alpha's copy there stands in.
  r := pg_temp.search('alex_chen', ARRAY['W']);
  PERFORM pg_temp.expect('scope W: only alpha, as its copy in W',
    pg_temp.titles(r) = 'scopetest alpha' AND ((pg_temp.entry(r, 'scopetest alpha'))->>'id')::uuid = pg_temp.fx('alpha_w'));

  -- Words still apply inside the scope.
  r := pg_temp.search('alex_chen', ARRAY['V', 'W'], 'scopetest graphs');
  PERFORM pg_temp.expect('scope V and W: words narrow the list', pg_temp.titles(r) = 'scopetest beta graphs');

  -- An empty scope is nothing, not everything.
  r := pg_temp.search('alex_chen', ARRAY[]::text[]);
  PERFORM pg_temp.expect('empty scope: nothing', pg_temp.titles(r) = '' AND (r->>'total')::int = 0);

  -- A scope can't widen access: tom can't read V.
  r := pg_temp.search('tom_becker', ARRAY['V']);
  PERFORM pg_temp.expect('a vault the caller can''t read: nothing', pg_temp.titles(r) = '' AND (r->>'total')::int = 0);
END $$;

ROLLBACK;
