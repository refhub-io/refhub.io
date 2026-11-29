-- Scale data for #275, part 3 of 3: 1,500 researchers, past PostgREST's 1,000-row cap. Every tenth
-- hasn't finished their profile, so the directory leaves them out. Names mix accents, case, and
-- missing or empty display names; every fifth researcher has vaults and papers for the stats sorts.
\set ON_ERROR_STOP 1
DO $$
DECLARE i int; uid uuid; v uuid; k int; first_names text[] := ARRAY['Émile', 'zoë', 'Alex', 'alex', 'Ōmura', 'Bob', 'bob'];
BEGIN
  FOR i IN 1..1500 LOOP
    uid := gen_random_uuid();
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    VALUES ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', format('researcher%s@scale.test', i), '', now(), '{}', '{}', now(), now());
    UPDATE public.profiles SET
      is_setup = (i % 10 <> 0),
      username = format('researcher_%s', i),
      display_name = CASE i % 9 WHEN 0 THEN NULL WHEN 1 THEN '' ELSE format('%s Researcher %s', first_names[1 + i % 7], i) END,
      bio = CASE WHEN i % 3 = 0 THEN format('Works on graph topic %s', i % 11) END,
      created_at = now() - make_interval(mins => i)
    WHERE user_id = uid;
    IF i % 5 = 0 THEN
      FOR k IN 1..(1 + i % 4) LOOP
        INSERT INTO public.vaults (name, user_id, visibility) VALUES (format('r%s vault %s', i, k), uid, CASE WHEN k = 1 THEN 'public' ELSE 'private' END::vault_visibility) RETURNING id INTO v;
        INSERT INTO public.vault_publications (vault_id, title, authors, created_by)
        SELECT v, format('r%s paper %s-%s', i, k, g), ARRAY['R Author'], uid FROM generate_series(1, i % 6) AS g;
      END LOOP;
    END IF;
  END LOOP;
END $$;
ANALYZE public.profiles; ANALYZE public.vaults;
SELECT count(*) FILTER (WHERE is_setup) || ' completed profiles of ' || count(*) FROM public.profiles;
