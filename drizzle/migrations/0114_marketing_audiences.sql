CREATE TABLE public.mkt_audiences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE CHECK (key ~ '^[a-z0-9-]{2,60}$'),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  description text,
  sort integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.mkt_audiences TO authenticated;
GRANT ALL ON public.mkt_audiences TO service_role;
ALTER TABLE public.mkt_audiences ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read audiences" ON public.mkt_audiences FOR SELECT TO authenticated
  USING ((select public.is_editor_or_admin((select auth.uid()))));

CREATE TABLE public.mkt_audience_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(email) AND char_length(email) <= 254 AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  first_name text CHECK (char_length(first_name) <= 100),
  last_name text CHECK (char_length(last_name) <= 100),
  phone text CHECK (char_length(phone) <= 40),
  organization text CHECK (char_length(organization) <= 200),
  marketing_status text NOT NULL DEFAULT 'unverified' CHECK (marketing_status IN ('unverified','confirmed','opted_out')),
  status_note text CHECK (char_length(status_note) <= 500),
  status_changed_at timestamptz,
  status_changed_by uuid,
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('import','manual')),
  import_batch text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX mkt_audience_contacts_name_idx ON public.mkt_audience_contacts (last_name, first_name);
CREATE INDEX mkt_audience_contacts_status_idx ON public.mkt_audience_contacts (marketing_status);
GRANT SELECT ON public.mkt_audience_contacts TO authenticated;
GRANT ALL ON public.mkt_audience_contacts TO service_role;
ALTER TABLE public.mkt_audience_contacts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read audience contacts" ON public.mkt_audience_contacts FOR SELECT TO authenticated
  USING ((select public.is_editor_or_admin((select auth.uid()))));

CREATE TABLE public.mkt_audience_members (
  audience_id uuid NOT NULL REFERENCES public.mkt_audiences(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.mkt_audience_contacts(id) ON DELETE CASCADE,
  source_lists text[] NOT NULL DEFAULT '{}',
  import_batch text,
  added_by uuid,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (audience_id, contact_id)
);
CREATE INDEX mkt_audience_members_contact_idx ON public.mkt_audience_members (contact_id);
GRANT SELECT ON public.mkt_audience_members TO authenticated;
GRANT ALL ON public.mkt_audience_members TO service_role;
ALTER TABLE public.mkt_audience_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read audience members" ON public.mkt_audience_members FOR SELECT TO authenticated
  USING ((select public.is_editor_or_admin((select auth.uid()))));

-- Import staging: no grants and no policies on purpose, app users never reach it.
CREATE TABLE public.mkt_audience_import_staging (
  email text NOT NULL,
  first_name text,
  last_name text,
  phone text,
  audience_key text NOT NULL,
  source_list text NOT NULL
);
ALTER TABLE public.mkt_audience_import_staging ENABLE ROW LEVEL SECURITY;

INSERT INTO public.mkt_audiences (key, name, description, sort) VALUES
  ('tyoelaman-kumppanuusverkosto', 'Työelämän kumppanuusverkosto', 'Kumppanuusverkoston jäsenlista.', 1),
  ('paattajat', 'Päättäjät', 'Päättäjien lista.', 2),
  ('uutiskirjeen-tilaajat', 'Uutiskirjeen tilaajat', 'Uutiskirjeen tilaajalista.', 3),
  ('hakijapalveluiden-foorumi', 'Hakijapalveluiden foorumi', 'Hakijapalveluiden foorumin lista.', 4),
  ('muut-koulutus', 'Muut koulutuksen kohderyhmät (sekalainen)', 'Muut koulutusten listat; alkuperäinen lista näkyy osoitteen tiedoissa.', 5),
  ('turvallisuuskoulutukset', 'Turvallisuuskoulutukset', 'Entinen TurPa 56 -lista ja turvallisuuspäällikköohjelmiin osallistuneet.', 6);

CREATE FUNCTION public.mkt_audience_summary()
RETURNS TABLE(audience_id uuid, key text, name text, description text, sort integer, total bigint, unverified bigint, confirmed bigint, opted_out bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT a.id, a.key, a.name, a.description, a.sort,
    count(c.id), count(c.id) FILTER (WHERE c.marketing_status = 'unverified'),
    count(c.id) FILTER (WHERE c.marketing_status = 'confirmed'), count(c.id) FILTER (WHERE c.marketing_status = 'opted_out')
  FROM public.mkt_audiences a
  LEFT JOIN public.mkt_audience_members m ON m.audience_id = a.id
  LEFT JOIN public.mkt_audience_contacts c ON c.id = m.contact_id
  GROUP BY a.id ORDER BY a.sort;
$$;
REVOKE ALL ON FUNCTION public.mkt_audience_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_audience_summary() TO authenticated, service_role;

CREATE FUNCTION public.mkt_audience_contact_save(p_id uuid, p_email text, p_first_name text, p_last_name text, p_phone text, p_organization text, p_audiences uuid[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_user uuid := auth.uid(); v_id uuid; v_email text := lower(btrim(coalesce(p_email, '')));
BEGIN
  IF v_user IS NULL OR NOT public.is_editor_or_admin(v_user) THEN RAISE EXCEPTION 'MKT_AUDIENCE_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR char_length(v_email) > 254 THEN RAISE EXCEPTION 'MKT_AUDIENCE_EMAIL_INVALID'; END IF;
  IF coalesce(array_length(p_audiences, 1), 0) = 0 THEN RAISE EXCEPTION 'MKT_AUDIENCE_GROUP_REQUIRED'; END IF;
  IF (SELECT count(*) FROM public.mkt_audiences WHERE id = ANY(p_audiences)) <> (SELECT count(DISTINCT x) FROM unnest(p_audiences) x) THEN RAISE EXCEPTION 'MKT_AUDIENCE_GROUP_UNKNOWN'; END IF;
  IF EXISTS (SELECT 1 FROM public.mkt_audience_contacts WHERE email = v_email AND id IS DISTINCT FROM p_id) THEN RAISE EXCEPTION 'MKT_AUDIENCE_EMAIL_EXISTS'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO public.mkt_audience_contacts (email, first_name, last_name, phone, organization, source, created_by)
    VALUES (v_email, nullif(btrim(p_first_name), ''), nullif(btrim(p_last_name), ''), nullif(btrim(p_phone), ''), nullif(btrim(p_organization), ''), 'manual', v_user)
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.mkt_audience_contacts SET email = v_email, first_name = nullif(btrim(p_first_name), ''), last_name = nullif(btrim(p_last_name), ''),
      phone = nullif(btrim(p_phone), ''), organization = nullif(btrim(p_organization), ''), updated_at = now()
    WHERE id = p_id RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'MKT_AUDIENCE_CONTACT_NOT_FOUND'; END IF;
  END IF;
  DELETE FROM public.mkt_audience_members WHERE contact_id = v_id AND NOT (audience_id = ANY(p_audiences));
  INSERT INTO public.mkt_audience_members (audience_id, contact_id, added_by)
  SELECT DISTINCT x, v_id, v_user FROM unnest(p_audiences) x ON CONFLICT DO NOTHING;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.mkt_audience_contact_save(uuid, text, text, text, text, text, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_audience_contact_save(uuid, text, text, text, text, text, uuid[]) TO authenticated;

CREATE FUNCTION public.mkt_audience_contact_status(p_id uuid, p_status text, p_note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_user uuid := auth.uid(); v_note text := nullif(btrim(coalesce(p_note, '')), '');
BEGIN
  IF v_user IS NULL OR NOT public.is_editor_or_admin(v_user) THEN RAISE EXCEPTION 'MKT_AUDIENCE_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  IF p_status NOT IN ('unverified','confirmed','opted_out') THEN RAISE EXCEPTION 'MKT_AUDIENCE_STATUS_INVALID'; END IF;
  IF p_status = 'confirmed' AND v_note IS NULL THEN RAISE EXCEPTION 'MKT_AUDIENCE_BASIS_REQUIRED'; END IF;
  UPDATE public.mkt_audience_contacts SET marketing_status = p_status, status_note = left(v_note, 500), status_changed_at = now(), status_changed_by = v_user, updated_at = now()
  WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'MKT_AUDIENCE_CONTACT_NOT_FOUND'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.mkt_audience_contact_status(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_audience_contact_status(uuid, text, text) TO authenticated;

-- Repeat-safe import from the staging table. Never changes marketing status, never fills over existing names.
CREATE FUNCTION public.mkt_audience_import(p_actor uuid, p_batch text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_new integer; v_members integer; v_rows integer; v_bad integer;
BEGIN
  IF p_actor IS NULL OR NOT public.staff_user_has_role(p_actor, 'admin'::public.app_role) THEN RAISE EXCEPTION 'MKT_AUDIENCE_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  IF coalesce(btrim(p_batch), '') = '' THEN RAISE EXCEPTION 'MKT_AUDIENCE_BATCH_REQUIRED'; END IF;
  SELECT count(*) INTO v_rows FROM public.mkt_audience_import_staging;
  SELECT count(*) INTO v_bad FROM public.mkt_audience_import_staging s
   WHERE lower(btrim(s.email)) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR NOT EXISTS (SELECT 1 FROM public.mkt_audiences a WHERE a.key = s.audience_key);
  IF v_bad > 0 THEN RAISE EXCEPTION 'MKT_AUDIENCE_IMPORT_INVALID_ROWS: %', v_bad; END IF;
  WITH src AS (
    SELECT lower(btrim(email)) AS email, max(nullif(btrim(first_name), '')) AS first_name, max(nullif(btrim(last_name), '')) AS last_name, max(nullif(btrim(phone), '')) AS phone
    FROM public.mkt_audience_import_staging GROUP BY 1
  ), ins AS (
    INSERT INTO public.mkt_audience_contacts (email, first_name, last_name, phone, source, import_batch, created_by)
    SELECT email, first_name, last_name, phone, 'import', p_batch, p_actor FROM src
    ON CONFLICT (email) DO UPDATE SET first_name = coalesce(mkt_audience_contacts.first_name, EXCLUDED.first_name),
      last_name = coalesce(mkt_audience_contacts.last_name, EXCLUDED.last_name), phone = coalesce(mkt_audience_contacts.phone, EXCLUDED.phone), updated_at = now()
    RETURNING (xmax = 0) AS created
  ) SELECT count(*) FILTER (WHERE created) INTO v_new FROM ins;
  WITH src AS (
    SELECT a.id AS audience_id, c.id AS contact_id, array_agg(DISTINCT s.source_list ORDER BY s.source_list) AS lists
    FROM public.mkt_audience_import_staging s
    JOIN public.mkt_audiences a ON a.key = s.audience_key
    JOIN public.mkt_audience_contacts c ON c.email = lower(btrim(s.email))
    GROUP BY 1, 2
  ), ins AS (
    INSERT INTO public.mkt_audience_members (audience_id, contact_id, source_lists, import_batch, added_by)
    SELECT audience_id, contact_id, lists, p_batch, p_actor FROM src
    ON CONFLICT (audience_id, contact_id) DO UPDATE SET source_lists = ARRAY(SELECT DISTINCT x FROM unnest(mkt_audience_members.source_lists || EXCLUDED.source_lists) x ORDER BY x)
    RETURNING (xmax = 0) AS created
  ) SELECT count(*) FILTER (WHERE created) INTO v_members FROM ins;
  DELETE FROM public.mkt_audience_import_staging WHERE email IS NOT NULL;
  RETURN jsonb_build_object('rows', v_rows, 'new_contacts', v_new, 'new_memberships', v_members);
END $$;
REVOKE ALL ON FUNCTION public.mkt_audience_import(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_audience_import(uuid, text) TO service_role;

COMMENT ON TABLE public.mkt_audience_contacts IS 'Marketing contact pool, separate from the customer register. List membership is not marketing consent: marketing_status stays unverified until staff record a basis. Written only by mkt_audience_contact_save / mkt_audience_contact_status / mkt_audience_import.';
COMMENT ON TABLE public.mkt_audience_import_staging IS 'Import staging for mkt_audience_import; emptied by the import. No app access.';