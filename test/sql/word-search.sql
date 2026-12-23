-- Search by words, not one phrase (refhub-io/refhub.io#447 follow-up): paper_search_matches (the vault,
-- library and codex searches) and search_vault_paper_ids (bibbi's search_papers, through the API)
-- (supabase/migrations/20261231000000_word_search.sql), against the local stack with test/seed.sh's
-- users. Run with test/sql/run.sh. Everything rolls back.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p WHERE p.username IN ('alex_chen', 'tom_becker');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 2 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid);
GRANT SELECT ON fx, who TO anon, authenticated;
CREATE FUNCTION pg_temp.uid(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = n $$;
CREATE FUNCTION pg_temp.fx(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM fx WHERE name = n $$;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
CREATE FUNCTION pg_temp.m(p_paper jsonb, p_query text) RETURNS boolean LANGUAGE sql AS $$ SELECT public.paper_search_matches(p_paper, p_query) $$;
-- search_vault_paper_ids as a user: the titles it returns, best first.
CREATE FUNCTION pg_temp.found(p_user text, p_vault text, p_query text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE out text;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', pg_temp.uid(p_user)::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT COALESCE(string_agg(vp.title, ' | ' ORDER BY s.ord), '') INTO out
  FROM public.search_vault_paper_ids(pg_temp.fx(p_vault), p_query) WITH ORDINALITY AS s(id, matched, ord)
  JOIN public.readable_vault_publications AS vp ON vp.id = s.id;
  EXECUTE 'RESET ROLE';
  RETURN out;
END $$;

DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); v uuid; h uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility, public_slug) VALUES ('words V', alex, 'public', 'word-search-v') RETURNING id INTO v;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('words H', alex, 'private') RETURNING id INTO h;
  INSERT INTO public.vault_publications (vault_id, title, authors, year, journal, abstract, keywords, created_by) VALUES
    (v, 'The Role of Uncertainty, Awareness, and Trust in Visual Analytics', '{"Dominik Sacha"}', 2016, 'IEEE TVCG', 'We bridge machine uncertainty and human trust building.', '{"provenance"}', alex),
    (v, 'Trust in Automation', '{"John Lee"}', 2004, 'Human Factors', 'Designing for appropriate reliance.', '{}', alex),
    (v, 'FlashAttention: Fast and Memory-Efficient Exact Attention', '{"Tri Dao"}', 2022, 'NeurIPS', 'IO-aware attention.', '{}', alex),
    (v, 'Uncertainty Visualization', '{"Kristi Potter"}', 2012, 'Springer', 'A survey of uncertainty in visual displays.', '{}', alex),
    (h, 'Private trust uncertainty paper', '{"Hal"}', 2020, 'X', 'trust and uncertainty', '{}', alex);
  INSERT INTO fx VALUES ('V', v), ('H', h);
END $$;

-- paper_search_matches: every word, anywhere.
SELECT pg_temp.expect('words match apart from each other, in any order, in title or abstract',
  pg_temp.m('{"title": "The Role of Uncertainty, Awareness, and Trust"}', 'trust uncertainty')
  AND pg_temp.m('{"title": "Trust", "abstract": "about uncertainty"}', 'uncertainty trust'));
SELECT pg_temp.expect('every word has to be there',
  NOT pg_temp.m('{"title": "Trust in Automation"}', 'trust uncertainty'));
SELECT pg_temp.expect('filler words are ignored, so a sentence works',
  pg_temp.m('{"title": "The Role of Uncertainty, Awareness, and Trust in Visual Analytics"}', 'trust and uncertainty in visual analytics'));
SELECT pg_temp.expect('a part of a word still matches, so the search box works as you type',
  pg_temp.m('{"title": "FlashAttention"}', 'flash') AND pg_temp.m('{"title": "FlashAttention"}', 'FLASHATT'));
SELECT pg_temp.expect('authors, venue, booktitle and keywords count too',
  pg_temp.m('{"title": "x", "authors": ["Dominik Sacha"]}', 'sacha')
  AND pg_temp.m('{"title": "x", "journal": "IEEE TVCG"}', 'tvcg')
  AND pg_temp.m('{"title": "x", "booktitle": "Proc. CHI"}', 'chi')
  AND pg_temp.m('{"title": "x", "keywords": ["provenance"]}', 'provenance'));
SELECT pg_temp.expect('no query matches everything; a query of only filler words is taken as written',
  pg_temp.m('{"title": "x"}', NULL) AND pg_temp.m('{"title": "x"}', '  ')
  AND pg_temp.m('{"title": "The Theory"}', 'the') AND NOT pg_temp.m('{"title": "Graphs"}', 'the'));

-- search_vault_paper_ids: the papers with every word, best first; else the ones with the most words.
SELECT pg_temp.expect('papers with every word come back, and only those when there are some',
  pg_temp.found('alex_chen', 'V', 'trust and uncertainty in visual analytics') = 'The Role of Uncertainty, Awareness, and Trust in Visual Analytics');
SELECT pg_temp.expect('with none having every word, the ones with most words come first (ties by title)',
  pg_temp.found('alex_chen', 'V', 'trust uncertainty automation') = 'The Role of Uncertainty, Awareness, and Trust in Visual Analytics | Trust in Automation | Uncertainty Visualization');
SELECT pg_temp.expect('nothing for words no paper has',
  pg_temp.found('alex_chen', 'V', 'quantum gravity') = '');
SELECT pg_temp.expect('only papers the caller may read: a stranger reads the public vault, never the private one',
  pg_temp.found('tom_becker', 'V', 'flash') = 'FlashAttention: Fast and Memory-Efficient Exact Attention'
  AND pg_temp.found('tom_becker', 'H', 'trust') = ''
  AND pg_temp.found('alex_chen', 'H', 'trust') = 'Private trust uncertainty paper');

ROLLBACK;
