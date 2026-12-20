-- Notifications never show anyone's email, and an approved access request sends one, not two (#438).
--
-- The triggers for favorites, forks, shares and access requests used the person's email when their
-- profile had no display name, which put it in front of another user. They use notification_name()
-- now: the display name, the username, or "Someone". An access request still shows the address the
-- requester chose to send with it, as the vault's settings do.
--
-- Approving a request adds a share, then marks the request approved, and each sent its own
-- notification. The approval now takes over the share's.

CREATE OR REPLACE FUNCTION public.notify_vault_favorited() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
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
  favoriter_name := public.notification_name(NEW.user_id);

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

CREATE OR REPLACE FUNCTION public.notify_vault_forked() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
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
  forker_name := public.notification_name(NEW.forked_by);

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

CREATE OR REPLACE FUNCTION public.notify_vault_shared() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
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
  sharer_name := public.notification_name(NEW.shared_by);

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

CREATE OR REPLACE FUNCTION public.notify_vault_access_requested() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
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
  ELSE
    requester_display := public.notification_name(NEW.requester_id);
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

CREATE OR REPLACE FUNCTION public.notify_vault_access_status_changed() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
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
    -- The share that came with the approval, just now, told them already: say it was their request.
    UPDATE public.notifications
    SET type = 'vault_access_approved',
        title = 'Access request approved',
        message = 'Your request to access "' || vault_name || '" was approved',
        data = data || jsonb_build_object('request_id', NEW.id)
    WHERE id = (
      SELECT n.id FROM public.notifications AS n
      WHERE n.user_id = requester_user_id AND n.type = 'vault_shared' AND NOT n.read
        AND n.data->>'vault_id' = NEW.vault_id::text
        AND n.created_at > now() - interval '1 minute'
      ORDER BY n.created_at DESC
      LIMIT 1
    );
    IF FOUND THEN
      RETURN NEW;
    END IF;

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
