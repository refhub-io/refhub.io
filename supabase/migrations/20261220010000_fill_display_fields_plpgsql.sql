-- fill_display_fields() in PL/pgSQL (#295 follow-up). It fills a paper's empty display fields from
-- its copies, for every entry of a library list: 2,000 times per page on the scale data. The SQL
-- version ran one subquery per field, about 80 microseconds a call even with no copies to fill
-- from; this one returns at once when there are none and otherwise loops over the fields. Building
-- the scale data's library went from 270 to 213 ms in this step. Same results: compared on every
-- paper and copy group of the scale data, and test/sql/library-paging.sql checks the filling.

CREATE OR REPLACE FUNCTION public.fill_display_fields(base jsonb, others jsonb[])
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
AS $function$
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
$function$;
