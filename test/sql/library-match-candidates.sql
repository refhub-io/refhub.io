-- Candidates for matching incoming papers against the library (#295): library_match_candidates()
-- and its text helpers (supabase/migrations/20261214000000_library_match_candidates.sql, ranking
-- from 20261215000000_library_match_ranking.sql), against
-- the local stack with test/seed.sh's users. Run with test/sql/run.sh. Everything rolls back.
--
-- alex owns vault M with four papers; tom is a stranger. The helpers must normalize as the
-- browser's dupeDetection does, and a candidate must share a DOI, a title word or an author.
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
DECLARE alex uuid := pg_temp.uid('alex_chen'); m uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('match M', alex, 'private') RETURNING id INTO m;
  PERFORM public.create_vault_publication_as(m, '{"title": "Zylophonic Stress Majorization", "authors": ["Quentin Quorrel"], "year": 2011, "doi": "10.1/ZYLO"}'::jsonb, '{}', alex);
  PERFORM public.create_vault_publication_as(m, '{"title": "Café Xenograph Layouts", "authors": ["Bérénice Xavras"], "year": 2015}'::jsonb, '{}', alex);
  PERFORM public.create_vault_publication_as(m, '{"title": "An Unrelated Treatise", "authors": ["Wilhelmina Wexford-Jones"], "year": 2001}'::jsonb, '{}', alex);
  PERFORM public.create_vault_publication_as(m, '{"title": "Something Else Entirely", "authors": ["Quentin Quorrel"], "year": 2019}'::jsonb, '{}', alex);
  -- Papers sharing all their distinctive words: only the identical title or its short words tell them apart.
  PERFORM public.create_vault_publication_as(m, format('{"title": "Quixotic Ledger Paper %s"}', n)::jsonb, '{}', alex) FROM generate_series(1, 12) AS n;
  INSERT INTO fx SELECT 'M', m;
  INSERT INTO fx SELECT 'zylo', original_publication_id FROM public.vault_publications WHERE vault_id = m AND title LIKE 'Zylophonic%';
  INSERT INTO fx SELECT 'cafe', original_publication_id FROM public.vault_publications WHERE vault_id = m AND title LIKE 'Café%';
  INSERT INTO fx SELECT 'else', original_publication_id FROM public.vault_publications WHERE vault_id = m AND title LIKE 'Something%';
  INSERT INTO fx SELECT 'ledger2', original_publication_id FROM public.vault_publications WHERE vault_id = m AND title = 'Quixotic Ledger Paper 2';
  INSERT INTO fx SELECT 'ledger12', original_publication_id FROM public.vault_publications WHERE vault_id = m AND title = 'Quixotic Ledger Paper 12';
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
-- The candidate ids for one item, as alex (or another user).
CREATE FUNCTION pg_temp.candidates(item jsonb, p_user text DEFAULT 'alex_chen', p_limit int DEFAULT 100) RETURNS jsonb LANGUAGE sql AS $$
  SELECT COALESCE(pg_temp.as_json(p_user, format('SELECT public.library_match_candidates(%L::jsonb, %s)',
    jsonb_build_array(item || '{"key": "k"}'::jsonb)::text, p_limit))->'candidates'->'k', '[]'::jsonb) $$;
CREATE FUNCTION pg_temp.has(list jsonb, n text) RETURNS boolean LANGUAGE sql AS $$ SELECT list ? pg_temp.fx(n)::text $$;

-- The helpers normalize as the browser does.
SELECT pg_temp.expect('biblio_normalize drops LaTeX, accents and punctuation',
  public.biblio_normalize('Fast {\"U}ber-Layouts: \textit{of} Café!') = 'fast uber layouts of cafe');
SELECT pg_temp.expect('biblio_last_name takes the family name, either way round, without Jr',
  public.biblio_last_name('van Beethoven, Ludwig') = 'beethoven' AND public.biblio_last_name('Ludwig van Beethoven Jr') = 'beethoven'
  AND public.biblio_last_name('') = '' AND public.biblio_last_name(NULL) = '');
SELECT pg_temp.expect('doi_normalize strips doi.org and doi: and lowercases',
  public.doi_normalize('https://dx.doi.org/10.1/ABC') = '10.1/abc' AND public.doi_normalize('doi: 10.1/ABC') = '10.1/abc');
SELECT pg_temp.expect('biblio_title_words keeps distinctive words of four letters or more',
  public.biblio_title_words('Using Graph Layouts with a Study') = ARRAY['graph', 'layouts', 'study']);

-- What makes a candidate.
SELECT pg_temp.expect('the same DOI, written differently, finds the paper and ranks it first',
  (SELECT c->>0 = pg_temp.fx('zylo')::text FROM (SELECT pg_temp.candidates('{"title": "Nothing in common", "doi": "https://doi.org/10.1/zylo"}') AS c) AS t));
SELECT pg_temp.expect('a title word finds it, accents aside',
  pg_temp.has(pg_temp.candidates('{"title": "Xenograph Layouts Revisited"}'), 'cafe')
  AND pg_temp.has(pg_temp.candidates('{"title": "Cafe culture"}'), 'cafe'));
SELECT pg_temp.expect('an author''s last name finds every paper of theirs',
  (SELECT pg_temp.has(c, 'zylo') AND pg_temp.has(c, 'else') FROM (SELECT pg_temp.candidates('{"title": "Q", "authors": ["Quorrel, Q."]}') AS c) AS t));
SELECT pg_temp.expect('the paper sharing more ranks above the one sharing less',
  (SELECT c->>0 = pg_temp.fx('zylo')::text FROM (SELECT pg_temp.candidates('{"title": "Zylophonic Majorization", "authors": ["Quentin Quorrel"]}') AS c) AS t));
SELECT pg_temp.expect('among papers sharing every distinctive word, the identical title ranks first, within any limit',
  (SELECT c->>0 = pg_temp.fx('ledger2')::text FROM (SELECT pg_temp.candidates('{"title": "Quixotic ledger paper 2"}', 'alex_chen', 1) AS c) AS t));
SELECT pg_temp.expect('a typo''d title ranks the paper sharing its number and length first',
  (SELECT c->>0 = pg_temp.fx('ledger12')::text FROM (SELECT pg_temp.candidates('{"title": "Quixotic Ledgr Paper 12"}', 'alex_chen', 1) AS c) AS t));
SELECT pg_temp.expect('short and filler words alone find nothing of these',
  NOT pg_temp.has(pg_temp.candidates('{"title": "An of with using"}'), 'zylo')
  AND NOT pg_temp.has(pg_temp.candidates('{"title": "An of with using"}'), 'cafe'));
SELECT pg_temp.expect('the limit caps each item''s candidates',
  jsonb_array_length(pg_temp.candidates('{"title": "Q", "authors": ["Quorrel"]}', 'alex_chen', 1)) = 1);
SELECT pg_temp.expect('each candidate comes with its row, vaults and tags',
  (SELECT jsonb_path_exists(r, '$.papers[*] ? (@.title == "Café Xenograph Layouts" && @.is_library_record == true)')
     AND r->'vaults'->(pg_temp.fx('cafe')::text) = jsonb_build_array(pg_temp.fx('M'))
   FROM (SELECT pg_temp.as_json('alex_chen', 'SELECT public.library_match_candidates(''[{"key": "k", "title": "Xenograph"}]''::jsonb)') AS r) AS t));

-- Access.
SELECT pg_temp.expect('a stranger gets none of alex''s papers',
  pg_temp.candidates('{"title": "Zylophonic", "doi": "10.1/zylo"}', 'tom_becker') = '[]'::jsonb);
DO $$
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role": "anon"}', true);
  EXECUTE 'SET LOCAL ROLE anon';
  BEGIN
    PERFORM public.library_match_candidates('[]'::jsonb);
    EXECUTE 'RESET ROLE';
    PERFORM pg_temp.expect('a signed-out visitor can''t look up candidates', false);
  EXCEPTION WHEN insufficient_privilege THEN
    EXECUTE 'RESET ROLE';
    PERFORM pg_temp.expect('a signed-out visitor can''t look up candidates', true);
  END;
END $$;

ROLLBACK;
