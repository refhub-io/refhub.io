-- Tells a shared vault's members when someone adds papers to it or removes them (#188).
--
-- Triggers rather than app code, so papers changed through the web app, the API, the CLI or the
-- extension all count. They run once per statement, and later changes of the same kind by the same
-- person in the same vault join the notification while it's unread and under an hour old: a bulk
-- import, which may insert its papers one by one, is one notification and not one per paper.
--
-- Deleting a vault tells no one its papers were removed: by the time they go, the vault has gone.

-- The name a notification shows for someone. Never their email: it's read by other users.
CREATE OR REPLACE FUNCTION public.notification_name(p_user_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT COALESCE(
    (SELECT COALESCE(NULLIF(p.display_name, ''), NULLIF(p.username, '')) FROM public.profiles AS p WHERE p.user_id = p_user_id),
    'Someone');
$$;

REVOKE ALL ON FUNCTION public.notification_name(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.notify_vault_papers_changed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  n_type text := CASE TG_OP WHEN 'INSERT' THEN 'vault_publication_added' ELSE 'vault_publication_removed' END;
  change record;
  recipient uuid;
  actor_name text;
  open_id uuid;
  total integer;
  summary text;
BEGIN
  FOR change IN
    SELECT v.id AS vault_id, v.name AS vault_name, v.user_id AS owner_id, c.actor_id, count(*)::integer AS papers, min(c.title) AS title
    FROM (
      SELECT ch.vault_id, ch.title,
        -- A row the service role adds still names its creator. A deleted row doesn't say who deleted it.
        COALESCE(auth.uid(), CASE TG_OP WHEN 'INSERT' THEN ch.created_by END) AS actor_id
      FROM changed AS ch) AS c
    JOIN public.vaults AS v ON v.id = c.vault_id
    WHERE c.actor_id IS NOT NULL
    GROUP BY v.id, c.actor_id
  LOOP
    actor_name := public.notification_name(change.actor_id);

    FOR recipient IN
      SELECT change.owner_id WHERE change.owner_id <> change.actor_id
      UNION
      SELECT s.shared_with_user_id FROM public.vault_shares AS s
      WHERE s.vault_id = change.vault_id AND s.shared_with_user_id <> change.actor_id
    LOOP
      BEGIN
        SELECT n.id, (n.data->>'count')::integer INTO open_id, total
        FROM public.notifications AS n
        WHERE n.user_id = recipient AND NOT n.read AND n.type = n_type
          AND n.created_at > now() - interval '1 hour'
          AND n.data->>'vault_id' = change.vault_id::text
          AND n.data->>'from_user_id' = change.actor_id::text
        ORDER BY n.created_at DESC
        LIMIT 1
        FOR UPDATE;

        total := COALESCE(total, 0) + change.papers;
        summary := format('%s %s %s %s "%s"',
          actor_name,
          CASE TG_OP WHEN 'INSERT' THEN 'added' ELSE 'removed' END,
          CASE total WHEN 1 THEN '"' || change.title || '"' ELSE total || ' papers' END,
          CASE TG_OP WHEN 'INSERT' THEN 'to' ELSE 'from' END,
          change.vault_name);

        IF open_id IS NOT NULL THEN
          UPDATE public.notifications SET message = summary, data = data || jsonb_build_object('count', total) WHERE id = open_id;
        ELSE
          INSERT INTO public.notifications (user_id, type, title, message, data)
          VALUES (recipient, n_type,
            CASE TG_OP WHEN 'INSERT' THEN 'Papers added' ELSE 'Papers removed' END,
            summary,
            jsonb_build_object('vault_id', change.vault_id, 'from_user_id', change.actor_id, 'count', total));
        END IF;
      EXCEPTION WHEN OTHERS THEN
        -- Never worth losing the papers over. And only this recipient misses out: they can edit their
        -- own notifications, so a count that isn't a number must not silence the other members'.
        RAISE WARNING 'notifying % about vault papers failed: %', recipient, SQLERRM;
      END;
    END LOOP;
  END LOOP;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_vault_papers_changed() FROM PUBLIC, anon, authenticated;

-- Two triggers: one can't have both a NEW and an OLD transition table for different events.
DROP TRIGGER IF EXISTS notify_vault_papers_added ON public.vault_publications;
CREATE TRIGGER notify_vault_papers_added
  AFTER INSERT ON public.vault_publications
  REFERENCING NEW TABLE AS changed
  FOR EACH STATEMENT EXECUTE FUNCTION public.notify_vault_papers_changed();

DROP TRIGGER IF EXISTS notify_vault_papers_removed ON public.vault_publications;
CREATE TRIGGER notify_vault_papers_removed
  AFTER DELETE ON public.vault_publications
  REFERENCING OLD TABLE AS changed
  FOR EACH STATEMENT EXECUTE FUNCTION public.notify_vault_papers_changed();
