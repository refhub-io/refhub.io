-- Scale data for #275, part 1 of 3, loaded by test/seed-scale.sh on top of test/seed.sh.
-- About 10,000 public papers: one 2,500-paper public vault each for priya, marcus, lin and sara,
-- with keywords, 15 vault tags, two tag links per paper and a relation for every other paper.
-- And 2,000 papers of the demo user's own, in 8 private vaults of 250. Every paper has a canonical row.
\set ON_ERROR_STOP 1
DO $$
DECLARE o record; v uuid; tag_ids uuid[]; n_vaults int; per_vault int; i int;
BEGIN
  FOR o IN SELECT user_id, username FROM public.profiles WHERE username IN ('priya_raman', 'marcus_webb', 'lin_zhou', 'sara_kessler', 'alex_chen') ORDER BY username LOOP
    n_vaults := CASE WHEN o.username = 'alex_chen' THEN 8 ELSE 1 END;
    per_vault := CASE WHEN o.username = 'alex_chen' THEN 250 ELSE 2500 END;
    FOR i IN 1..n_vaults LOOP
      IF o.username = 'alex_chen' THEN
        INSERT INTO public.vaults (name, user_id, visibility) VALUES (format('library %s', i), o.user_id, 'private') RETURNING id INTO v;
      ELSE
        INSERT INTO public.vaults (name, user_id, visibility, public_slug, description)
        VALUES (format('corpus %s', o.username), o.user_id, 'public', format('corpus-%s', replace(o.username, '_', '-')), 'A large public vault for scale tests')
        RETURNING id INTO v;
      END IF;
      WITH ins AS (
        INSERT INTO public.tags (name, user_id, vault_id)
        SELECT format('topic %s', g), o.user_id, v FROM generate_series(1, 15) AS g RETURNING id
      ) SELECT array_agg(id) INTO tag_ids FROM ins;
      WITH pubs AS (
        INSERT INTO public.publications (user_id, title, authors, year, keywords)
        SELECT o.user_id, format('%s paper %s-%s', CASE WHEN o.username = 'alex_chen' THEN 'Library' ELSE 'Corpus' END, o.username, i * 10000 + g),
               ARRAY['Scale Author'], 1990 + (g % 35), ARRAY[format('keyword %s', g % 60), format('keyword %s', (g * 7) % 60)]
        FROM generate_series(1, per_vault) AS g
        RETURNING id, title, keywords
      ), vps AS (
        INSERT INTO public.vault_publications (vault_id, original_publication_id, title, authors, created_by, keywords)
        SELECT v, p.id, p.title, ARRAY['Scale Author'], o.user_id, p.keywords FROM pubs AS p
        RETURNING id
      )
      INSERT INTO public.publication_tags (vault_publication_id, tag_id)
      SELECT vp.id, tag_ids[1 + (abs(hashtext(vp.id::text)) % 15)] FROM vps AS vp
      UNION ALL
      SELECT vp.id, tag_ids[1 + (abs(hashtext(vp.id::text || 'b')) % 15)] FROM vps AS vp
      ON CONFLICT DO NOTHING;
      INSERT INTO public.publication_relations (publication_id, related_publication_id, relation_type, created_by)
      SELECT a.id, b.id, 'cites', o.user_id
      FROM (SELECT id, row_number() OVER (ORDER BY id) AS n FROM public.vault_publications WHERE vault_id = v) AS a
      JOIN (SELECT id, row_number() OVER (ORDER BY id) AS n FROM public.vault_publications WHERE vault_id = v) AS b ON b.n = a.n + 1
      WHERE a.n % 2 = 0;
    END LOOP;
  END LOOP;
END $$;
ANALYZE;
SELECT 'public vault papers ' || (SELECT count(*) FROM public.vault_publications vp JOIN public.vaults v ON v.id = vp.vault_id WHERE v.visibility = 'public')
    || ', demo user''s papers ' || (SELECT count(*) FROM public.vault_publications vp JOIN public.vaults v ON v.id = vp.vault_id JOIN public.profiles p ON p.user_id = v.user_id WHERE p.username = 'alex_chen')
    || ', tag links ' || (SELECT count(*) FROM public.publication_tags)
    || ', relations ' || (SELECT count(*) FROM public.publication_relations) AS scale;
