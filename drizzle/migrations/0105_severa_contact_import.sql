-- 1. A contact may exist without an email address (name and phone are enough); uniqueness per customer stays for those that have one.
ALTER TABLE public.crm_contacts ALTER COLUMN email DROP NOT NULL;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_email_not_blank CHECK (email IS NULL OR btrim(email) <> '');

-- 2. Unit-level links of a person, with their source. crm_contact_affiliations stays one row per person + organisation.
CREATE TABLE public.crm_contact_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL REFERENCES public.crm_contacts(id),
  organization_id uuid NOT NULL REFERENCES public.crm_organizations(id),
  unit_id uuid NOT NULL REFERENCES public.crm_org_units(id),
  source_system text CHECK (source_system IS NULL OR source_system = 'Severa'),
  source_customer_no text CHECK (source_customer_no IS NULL OR source_customer_no ~ '^[0-9A-Za-z-]{1,40}$'),
  source_contact_id text CHECK (source_contact_id IS NULL OR length(source_contact_id) <= 80),
  import_batch_id uuid REFERENCES public.crm_import_batches(id),
  conflict text CHECK (conflict IS NULL OR length(conflict) <= 500),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (contact_id, unit_id)
);
CREATE INDEX crm_contact_units_org_idx ON public.crm_contact_units (organization_id);
CREATE INDEX crm_contact_units_unit_idx ON public.crm_contact_units (unit_id);
CREATE INDEX crm_contact_units_batch_idx ON public.crm_contact_units (import_batch_id);
GRANT SELECT ON public.crm_contact_units TO authenticated;
GRANT ALL ON public.crm_contact_units TO service_role;
ALTER TABLE public.crm_contact_units ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read contact units" ON public.crm_contact_units FOR SELECT TO authenticated USING ((select public.is_editor_or_admin((select auth.uid()))));
CREATE TRIGGER audit_contact_units AFTER INSERT OR DELETE OR UPDATE ON public.crm_contact_units FOR EACH ROW EXECUTE FUNCTION public.crm_audit_row();

-- 3. Import batches and rows: the contact kind.
ALTER TABLE public.crm_import_batches DROP CONSTRAINT IF EXISTS crm_import_batches_batch_kind_check;
ALTER TABLE public.crm_import_batches ADD CONSTRAINT crm_import_batches_batch_kind_check CHECK (batch_kind IN ('customers','projects','project_enrichment','contacts'));
ALTER TABLE public.crm_import_rows ADD COLUMN contact_id uuid REFERENCES public.crm_contacts(id) ON DELETE SET NULL;
CREATE INDEX crm_import_rows_contact_idx ON public.crm_import_rows (contact_id);
ALTER TABLE public.crm_import_rows DROP CONSTRAINT IF EXISTS crm_import_rows_outcome_check;
ALTER TABLE public.crm_import_rows ADD CONSTRAINT crm_import_rows_outcome_check CHECK (outcome IN ('luotu_asiakas','lisatty_yksikko','jo_tuotu','ohitettu','virhe','luotu_projekti','taydennetty','ei_tuoda','luotu_yhteyshenkilo','liitetty_yhteyshenkilo'));

CREATE OR REPLACE FUNCTION public.crm_import_row_kind_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE k text; ok boolean;
BEGIN
  IF NEW.outcome IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT batch_kind INTO k FROM public.crm_import_batches WHERE id = NEW.batch_id;
  IF k = 'customers' THEN
    ok := NEW.outcome IN ('luotu_asiakas','lisatty_yksikko','jo_tuotu','ohitettu','virhe');
  ELSIF k = 'projects' THEN
    ok := NEW.outcome IN ('luotu_projekti','jo_tuotu','ohitettu','ei_tuoda','virhe');
  ELSIF k = 'contacts' THEN
    ok := NEW.outcome IN ('luotu_yhteyshenkilo','liitetty_yhteyshenkilo','taydennetty','jo_tuotu','ohitettu','virhe');
  ELSE
    ok := NEW.outcome IN ('taydennetty','jo_tuotu','ohitettu','virhe');
  END IF;
  IF NOT ok THEN
    RAISE EXCEPTION 'IMPORT_BATCH_KIND' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.crm_import_row_kind_guard() FROM public, anon, authenticated;

-- 4. An offer or an order still needs a contact with an email address.
CREATE OR REPLACE FUNCTION public.crm_contact_email_required()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.contact_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.contact_id IS DISTINCT FROM OLD.contact_id)
     AND EXISTS (SELECT 1 FROM public.crm_contacts WHERE id = NEW.contact_id AND email IS NULL) THEN
    RAISE EXCEPTION 'CONTACT_EMAIL_REQUIRED' USING ERRCODE = '23514', HINT = 'Tarjouksen ja tilauksen yhteyshenkilöllä on oltava sähköpostiosoite.';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.crm_contact_email_required() FROM public, anon, authenticated;
CREATE TRIGGER crm_offer_version_contact_email BEFORE INSERT OR UPDATE OF contact_id ON public.crm_offer_versions FOR EACH ROW EXECUTE FUNCTION public.crm_contact_email_required();
CREATE TRIGGER crm_order_contact_email BEFORE INSERT OR UPDATE OF contact_id ON public.crm_orders FOR EACH ROW EXECUTE FUNCTION public.crm_contact_email_required();

CREATE OR REPLACE FUNCTION public.crm_guard_contact_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE op text := coalesce(current_setting('keuda.contact_op', true), '');
BEGIN
  IF NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
    RAISE EXCEPTION 'Yhteyshenkilön organisaatiota ei voi vaihtaa' USING ERRCODE = '42501'; END IF;
  IF (NEW.name IS DISTINCT FROM OLD.name OR lower(NEW.email) IS DISTINCT FROM lower(OLD.email))
     AND (EXISTS (SELECT 1 FROM public.crm_orders WHERE contact_id = OLD.id)
          OR EXISTS (SELECT 1 FROM public.crm_offer_versions WHERE contact_id = OLD.id AND approved_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'Henkilö on hyväksytyn tarjouksen tai tilauksen yhteyshenkilö, joten nimeä ja sähköpostia ei voi muuttaa. Puhelin, nimike, roolit ja kiinnostukset voi päivittää.' USING ERRCODE = '42501'; END IF;
  IF NEW.email IS NULL AND OLD.email IS NOT NULL
     AND (EXISTS (SELECT 1 FROM public.crm_orders WHERE contact_id = OLD.id) OR EXISTS (SELECT 1 FROM public.crm_offer_versions WHERE contact_id = OLD.id)) THEN
    RAISE EXCEPTION 'Henkilö on tarjouksen tai tilauksen yhteyshenkilö, joten sähköpostia ei voi poistaa.' USING ERRCODE = '42501'; END IF;
  IF (NEW.edited_at IS DISTINCT FROM OLD.edited_at OR NEW.edited_by IS DISTINCT FROM OLD.edited_by) AND op <> 'edit' THEN
    RAISE EXCEPTION 'Muokkausmerkinnän voi asettaa vain henkilökortin tallennus' USING ERRCODE = '42501'; END IF;
  IF (NEW.contact_verified_at IS DISTINCT FROM OLD.contact_verified_at OR NEW.contact_verified_by IS DISTINCT FROM OLD.contact_verified_by) AND op <> 'verify' THEN
    RAISE EXCEPTION 'Tarkistusmerkinnän voi asettaa vain tarkistuksen vahvistus' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $function$;

-- 5. Existing contact writes: the email is optional, a given one must be valid.
CREATE OR REPLACE FUNCTION public.crm_insert_contact_core(p_org uuid, p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE v_name text := btrim(coalesce(p->>'name',''));
  v_email text := lower(btrim(coalesce(p->>'email','')));
  v_phone text := nullif(btrim(coalesce(p->>'phone','')),'');
  v_title text := nullif(btrim(coalesce(p->>'job_title','')),'');
  v_roles text[]; existing uuid; new_id uuid;
BEGIN
  IF v_name = '' THEN RAISE EXCEPTION 'CONTACT_NAME_REQUIRED' USING ERRCODE='22023'; END IF;
  IF length(v_name) > 160 OR length(v_email) > 254 OR length(coalesce(v_phone,'')) > 40 OR length(coalesce(v_title,'')) > 160 THEN RAISE EXCEPTION 'FIELD_TOO_LONG' USING ERRCODE='22023'; END IF;
  IF v_email <> '' AND v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'CONTACT_EMAIL_REQUIRED' USING ERRCODE='22023'; END IF;
  SELECT coalesce(array_agg(DISTINCT x ORDER BY x), '{}') INTO v_roles FROM jsonb_array_elements_text(coalesce(p->'roles','[]'::jsonb)) x;
  IF v_email <> '' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('crm-contact:' || p_org || ':' || v_email, 0));
    SELECT id INTO existing FROM public.crm_contacts WHERE organization_id = p_org AND lower(email) = v_email;
    IF existing IS NOT NULL THEN RAISE EXCEPTION 'CONTACT_EXISTS' USING DETAIL = existing::text, ERRCODE='23505'; END IF;
  END IF;
  INSERT INTO public.crm_contacts(organization_id, name, email, phone) VALUES (p_org, v_name, nullif(v_email, ''), v_phone) RETURNING id INTO new_id;
  INSERT INTO public.crm_contact_affiliations(contact_id, organization_id, job_title, roles, is_key_person)
  VALUES (new_id, p_org, v_title, v_roles, coalesce((p->>'is_key_person')::boolean, false));
  RETURN new_id;
END $function$;

CREATE OR REPLACE FUNCTION public.crm_update_contact(p_contact_id uuid, p_expected_updated_at timestamp with time zone, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := auth.uid(); c public.crm_contacts; v_name text; v_email text; v_phone text; v_title text; v_roles text[]; v_interests text[];
BEGIN
  IF me IS NULL OR NOT public.is_editor_or_admin(me) THEN RAISE EXCEPTION 'Ei oikeutta muokata yhteyshenkilöitä' USING ERRCODE = '42501'; END IF;
  SELECT * INTO c FROM public.crm_contacts WHERE id = p_contact_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Yhteyshenkilöä ei löydy' USING ERRCODE = 'P0002'; END IF;
  IF p_expected_updated_at IS NULL OR c.updated_at <> p_expected_updated_at THEN
    RAISE EXCEPTION 'Tietoja on muutettu toisaalla. Lataa henkilö uudelleen ennen tallennusta.' USING ERRCODE = 'P0001'; END IF;
  v_name := btrim(coalesce(p->>'name', ''));
  v_email := nullif(lower(btrim(coalesce(p->>'email', ''))), '');
  v_phone := nullif(btrim(coalesce(p->>'phone', '')), '');
  v_title := nullif(btrim(coalesce(p->>'job_title', '')), '');
  IF v_name = '' OR length(v_name) > 160 THEN RAISE EXCEPTION 'Nimi puuttuu tai on liian pitkä' USING ERRCODE = '22023'; END IF;
  IF v_email IS NOT NULL AND (v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR length(v_email) > 254) THEN RAISE EXCEPTION 'Sähköpostiosoite ei kelpaa' USING ERRCODE = '22023'; END IF;
  IF v_phone IS NOT NULL AND length(v_phone) > 40 THEN RAISE EXCEPTION 'Puhelinnumero on liian pitkä' USING ERRCODE = '22023'; END IF;
  SELECT coalesce(array_agg(DISTINCT x ORDER BY x), '{}') INTO v_roles FROM jsonb_array_elements_text(coalesce(p->'roles', '[]')) x;
  SELECT coalesce(array_agg(DISTINCT x ORDER BY x), '{}') INTO v_interests FROM jsonb_array_elements_text(coalesce(p->'interests', '[]')) x;
  IF v_email IS NOT NULL AND EXISTS (SELECT 1 FROM public.crm_contacts WHERE organization_id = c.organization_id AND lower(email) = v_email AND id <> c.id) THEN
    RAISE EXCEPTION 'Organisaatiossa on jo yhteyshenkilö tällä sähköpostiosoitteella' USING ERRCODE = '23505'; END IF;
  PERFORM set_config('keuda.contact_op', 'edit', true);
  UPDATE public.crm_contacts SET name = v_name, email = v_email, phone = v_phone, interests = v_interests, edited_at = now(), edited_by = me WHERE id = c.id;
  INSERT INTO public.crm_contact_affiliations(contact_id, organization_id, job_title, roles, is_key_person)
  VALUES (c.id, c.organization_id, v_title, v_roles, coalesce((p->>'is_key_person')::boolean, false))
  ON CONFLICT (contact_id, organization_id) DO UPDATE SET job_title = EXCLUDED.job_title, roles = EXCLUDED.roles, is_key_person = EXCLUDED.is_key_person;
  RETURN jsonb_build_object('id', c.id, 'updated_at', (SELECT updated_at FROM public.crm_contacts WHERE id = c.id));
END $function$;

-- 6. Contact import: the file's rows are stored once per file hash.
CREATE OR REPLACE FUNCTION public.crm_contact_import_stage(p_file_name text, p_file_hash text, p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); b uuid; k text; n int;
BEGIN
  IF me IS NULL OR NOT public.has_role(me, 'admin') THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE = '42501'; END IF;
  IF coalesce(p_file_hash, '') !~ '^[0-9a-f]{64}$' OR length(btrim(coalesce(p_file_name, ''))) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'IMPORT_FILE_INVALID' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('crm-import-file:' || p_file_hash, 0));
  SELECT id, batch_kind INTO b, k FROM public.crm_import_batches WHERE source_system = 'Severa' AND file_hash = p_file_hash;
  IF b IS NOT NULL THEN
    IF k <> 'contacts' THEN RAISE EXCEPTION 'IMPORT_FILE_KIND_MISMATCH' USING ERRCODE = '22023'; END IF;
    RETURN jsonb_build_object('batch_id', b, 'reused', true);
  END IF;
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'IMPORT_ROWS_INVALID' USING ERRCODE = '22023'; END IF;
  n := jsonb_array_length(p_rows);
  IF n NOT BETWEEN 1 AND 5000 THEN RAISE EXCEPTION 'IMPORT_ROWS_INVALID' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.crm_import_batches(source_system, file_name, file_hash, row_count, created_by, batch_kind)
  VALUES ('Severa', btrim(p_file_name), p_file_hash, n, me, 'contacts') RETURNING id INTO b;
  INSERT INTO public.crm_import_rows(batch_id, row_no, raw, proposal)
  SELECT b, (e->>'row_no')::int, e->'raw', coalesce(e->'proposal', '{}'::jsonb)
  FROM jsonb_array_elements(p_rows) e
  WHERE jsonb_typeof(e->'raw') = 'object' AND jsonb_typeof(e->'raw'->'customer_no') = 'string' AND jsonb_typeof(e->'raw'->'last_name') = 'string';
  IF (SELECT count(*) FROM public.crm_import_rows WHERE batch_id = b) <> n THEN RAISE EXCEPTION 'IMPORT_ROWS_INVALID' USING ERRCODE = '22023'; END IF;
  RETURN jsonb_build_object('batch_id', b, 'reused', false);
END $$;
REVOKE ALL ON FUNCTION public.crm_contact_import_stage(text, text, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.crm_contact_import_stage(text, text, jsonb) TO authenticated, service_role;

-- Applies the admin's row decisions. The customer comes only from the unit's Severa customer number; one person is one crm_contacts row
-- linked to every customer (crm_contact_affiliations) and unit (crm_contact_units). Writes nothing else.
CREATE OR REPLACE FUNCTION public.crm_contact_import_apply(p_batch_id uuid, p_decisions jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); b record; d jsonb; r record; res jsonb := '[]'::jsonb; c public.crm_contacts;
  v_cno text; v_unit uuid; v_org uuid; v_obid text; v_fbid text; v_name text; v_email text; v_phone text; v_title text; v_sid text; v_id uuid;
  v_outcome text; v_err text; v_conflict text; v_created boolean; v_linked boolean; v_filled boolean; v_n int; v_hits int;
  n_new int := 0; n_link int := 0; n_fill int := 0;
BEGIN
  IF me IS NULL OR NOT public.has_role(me, 'admin') THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(p_decisions) IS DISTINCT FROM 'array' OR jsonb_array_length(p_decisions) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'IMPORT_BATCH_SIZE' USING ERRCODE = '22023'; END IF;
  SELECT * INTO b FROM public.crm_import_batches WHERE id = p_batch_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'IMPORT_BATCH_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF b.batch_kind <> 'contacts' THEN RAISE EXCEPTION 'IMPORT_BATCH_KIND' USING ERRCODE = '22023'; END IF;
  FOR d IN SELECT * FROM jsonb_array_elements(p_decisions) LOOP
    IF coalesce(d->>'decision', '') NOT IN ('hyvaksy', 'muuta', 'ohita') OR coalesce(d->>'row_no', '') !~ '^[0-9]{1,6}$' THEN RAISE EXCEPTION 'IMPORT_DECISION_INVALID' USING ERRCODE = '22023'; END IF;
    SELECT * INTO r FROM public.crm_import_rows WHERE batch_id = p_batch_id AND row_no = (d->>'row_no')::int FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'IMPORT_ROW_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
    IF r.outcome IN ('luotu_yhteyshenkilo', 'liitetty_yhteyshenkilo', 'taydennetty', 'jo_tuotu') THEN
      res := res || jsonb_build_object('row_no', r.row_no, 'outcome', 'jo_tuotu', 'organization_id', r.organization_id, 'contact_id', r.contact_id);
      CONTINUE;
    END IF;
    v_outcome := NULL; v_err := NULL; v_org := NULL; v_unit := NULL; v_id := NULL; v_conflict := NULL;
    v_created := false; v_linked := false; v_filled := false; c := NULL;
    IF d->>'decision' = 'ohita' THEN
      v_outcome := 'ohitettu';
    ELSE
      BEGIN
        v_cno := nullif(btrim(coalesce(r.raw->>'customer_no', '')), '');
        IF v_cno IS NOT NULL THEN
          SELECT u.id, u.organization_id INTO v_unit, v_org FROM public.crm_org_units u WHERE u.source_system = 'Severa' AND u.source_customer_no = v_cno;
        END IF;
        IF v_unit IS NULL THEN RAISE EXCEPTION 'IMPORT_CONTACT_CUSTOMER_MISSING'; END IF;
        SELECT regexp_replace(coalesce(o.business_id, ''), '\D', '', 'g') INTO v_obid FROM public.crm_organizations o WHERE o.id = v_org;
        v_fbid := regexp_replace(coalesce(r.raw->>'business_id', ''), '\D', '', 'g');
        IF v_fbid <> '' AND v_obid <> '' AND lpad(v_fbid, 8, '0') <> lpad(v_obid, 8, '0') THEN
          IF NOT coalesce((d->>'confirm_customer')::boolean, false) THEN RAISE EXCEPTION 'IMPORT_CONTACT_BUSINESS_ID_MISMATCH'; END IF;
          v_conflict := concat_ws('; ', v_conflict, 'Y-tunnus Severassa ' || left(btrim(r.raw->>'business_id'), 20) || ', hyväksytty asiakasnumerolla');
        END IF;
        v_name := btrim(regexp_replace(coalesce(r.raw->>'first_name', '') || ' ' || coalesce(r.raw->>'last_name', ''), '\s+', ' ', 'g'));
        IF v_name = '' OR length(v_name) > 160 THEN RAISE EXCEPTION 'IMPORT_CONTACT_NAME_REQUIRED'; END IF;
        v_email := lower(btrim(CASE WHEN d ? 'email' THEN coalesce(d->>'email', '') ELSE coalesce(r.raw->>'email', '') END));
        IF v_email <> '' AND (v_email !~ '^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$' OR length(v_email) > 254) THEN RAISE EXCEPTION 'IMPORT_CONTACT_EMAIL_INVALID'; END IF;
        v_phone := nullif(left(btrim(coalesce(nullif(btrim(coalesce(r.raw->>'mobile', '')), ''), nullif(btrim(coalesce(r.raw->>'phone', '')), ''),
          split_part(regexp_replace(coalesce(r.raw->>'phones_all', ''), '[;/\n]', ',', 'g'), ',', 1))), 40), '');
        v_title := nullif(left(btrim(coalesce(r.raw->>'job_title', '')), 160), '');
        v_sid := nullif(left(btrim(coalesce(r.raw->>'source_contact_id', '')), 80), '');
        PERFORM pg_advisory_xact_lock(hashtextextended('crm-contact-import:' || CASE WHEN v_email <> '' THEN v_email ELSE v_org::text || ':' || lower(v_name) END, 0));

        IF v_email <> '' THEN
          SELECT x.* INTO c FROM public.crm_contacts x WHERE lower(x.email) = v_email
            AND (x.organization_id = v_org OR EXISTS (SELECT 1 FROM public.crm_contact_affiliations a WHERE a.contact_id = x.id AND a.organization_id = v_org))
            ORDER BY (x.organization_id = v_org) DESC, x.created_at, x.id LIMIT 1;
          IF c.id IS NULL THEN
            SELECT count(*) INTO v_hits FROM public.crm_contacts x WHERE lower(x.email) = v_email;
            IF v_hits > 1 THEN RAISE EXCEPTION 'IMPORT_CONTACT_AMBIGUOUS'; END IF;
            IF v_hits = 1 THEN SELECT x.* INTO c FROM public.crm_contacts x WHERE lower(x.email) = v_email; END IF;
          END IF;
          IF c.id IS NOT NULL AND lower(btrim(c.name)) <> lower(v_name) THEN
            IF NOT coalesce((d->>'same_person')::boolean, false) THEN RAISE EXCEPTION 'IMPORT_CONTACT_NAME_CONFLICT'; END IF;
            v_conflict := concat_ws('; ', v_conflict, 'Severassa nimellä ' || left(v_name, 160));
          END IF;
        ELSIF nullif(d->>'contact_id', '') IS NOT NULL THEN
          SELECT x.* INTO c FROM public.crm_contacts x WHERE x.id = (d->>'contact_id')::uuid AND lower(btrim(x.name)) = lower(v_name)
            AND (x.organization_id = v_org OR EXISTS (SELECT 1 FROM public.crm_contact_affiliations a WHERE a.contact_id = x.id AND a.organization_id = v_org));
          IF c.id IS NULL THEN RAISE EXCEPTION 'IMPORT_CONTACT_LINK_INVALID'; END IF;
        END IF;
        -- A new person with the name of someone already on this customer is created only by an explicit "different person" decision.
        IF c.id IS NULL AND NOT coalesce((d->>'distinct')::boolean, false) AND EXISTS (
          SELECT 1 FROM public.crm_contacts x WHERE lower(btrim(x.name)) = lower(v_name)
            AND (x.organization_id = v_org OR EXISTS (SELECT 1 FROM public.crm_contact_affiliations a WHERE a.contact_id = x.id AND a.organization_id = v_org))) THEN
          RAISE EXCEPTION 'IMPORT_CONTACT_NAME_EXISTS';
        END IF;

        IF c.id IS NULL THEN
          INSERT INTO public.crm_contacts(organization_id, name, email, phone) VALUES (v_org, v_name, nullif(v_email, ''), v_phone) RETURNING id INTO v_id;
          INSERT INTO public.crm_contact_affiliations(contact_id, organization_id, job_title) VALUES (v_id, v_org, v_title);
          v_created := true;
        ELSE
          v_id := c.id;
          IF c.organization_id <> v_org AND NOT EXISTS (SELECT 1 FROM public.crm_contact_affiliations a WHERE a.contact_id = c.id AND a.organization_id = v_org) THEN
            INSERT INTO public.crm_contact_affiliations(contact_id, organization_id, job_title) VALUES (c.id, v_org, v_title);
            v_linked := true;
          END IF;
          IF c.phone IS NULL AND v_phone IS NOT NULL AND coalesce((d->>'fill_phone')::boolean, true) THEN
            UPDATE public.crm_contacts SET phone = v_phone WHERE id = c.id AND phone IS NULL;
            v_filled := true;
          END IF;
        END IF;
        INSERT INTO public.crm_contact_units(contact_id, organization_id, unit_id, source_system, source_customer_no, source_contact_id, import_batch_id, conflict, created_by)
        VALUES (v_id, v_org, v_unit, 'Severa', v_cno, v_sid, p_batch_id, v_conflict, me) ON CONFLICT (contact_id, unit_id) DO NOTHING;
        GET DIAGNOSTICS v_n = ROW_COUNT;
        IF v_n > 0 AND NOT v_created THEN v_linked := true; END IF;
        v_outcome := CASE WHEN v_created THEN 'luotu_yhteyshenkilo' WHEN v_filled THEN 'taydennetty' WHEN v_linked THEN 'liitetty_yhteyshenkilo' ELSE 'jo_tuotu' END;
      EXCEPTION WHEN OTHERS THEN
        v_outcome := 'virhe'; v_err := left(SQLERRM, 300); v_org := NULL; v_unit := NULL; v_id := NULL;
      END;
    END IF;
    IF v_outcome = 'luotu_yhteyshenkilo' THEN n_new := n_new + 1; END IF;
    IF v_outcome = 'liitetty_yhteyshenkilo' THEN n_link := n_link + 1; END IF;
    IF v_outcome = 'taydennetty' THEN n_fill := n_fill + 1; END IF;
    UPDATE public.crm_import_rows SET decision = d->>'decision', decided = d, outcome = v_outcome, error = v_err,
      organization_id = v_org, unit_id = v_unit, contact_id = v_id, decided_by = me, decided_at = now() WHERE id = r.id;
    res := res || jsonb_build_object('row_no', r.row_no, 'outcome', v_outcome, 'error', v_err, 'organization_id', v_org, 'contact_id', v_id);
  END LOOP;
  RETURN jsonb_build_object('results', res, 'created_contacts', n_new, 'linked_contacts', n_link, 'filled_contacts', n_fill);
END $$;
REVOKE ALL ON FUNCTION public.crm_contact_import_apply(uuid, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.crm_contact_import_apply(uuid, jsonb) TO authenticated, service_role;