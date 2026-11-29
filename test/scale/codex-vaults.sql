-- Scale data for #275, part 2 of 3: 100 small public vaults, so the Codex grid has several pages.
-- 3 papers each, a category, and a keyword.
\set ON_ERROR_STOP 1
DO $$
DECLARE owners uuid[]; cats text[] := ARRAY['Mathematics', 'Computer and Information Sciences', 'Physical Sciences', 'Biological Sciences']; v uuid; i int;
BEGIN
  owners := ARRAY(SELECT user_id FROM public.profiles WHERE username IN ('priya_raman', 'marcus_webb', 'lin_zhou', 'sara_kessler', 'tom_becker') ORDER BY username);
  FOR i IN 1..100 LOOP
    INSERT INTO public.vaults (name, user_id, visibility, public_slug, category, description, updated_at)
    VALUES (format('small collection %s', i), owners[1 + i % 5], 'public', format('small-collection-%s', i), cats[1 + i % 4],
            format('A small public vault, number %s', i), now() - make_interval(hours => i))
    RETURNING id INTO v;
    INSERT INTO public.vault_publications (vault_id, title, authors, created_by, keywords)
    SELECT v, format('Small paper %s-%s', i, g), ARRAY['Small Author'], owners[1 + i % 5], ARRAY[format('small topic %s', i % 7)]
    FROM generate_series(1, 3) AS g;
  END LOOP;
END $$;
ANALYZE public.vaults;
SELECT count(*) || ' public vaults' FROM public.vaults WHERE visibility = 'public';
