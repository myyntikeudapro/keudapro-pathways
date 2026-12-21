CREATE TABLE public.crm_import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_system text NOT NULL CHECK (source_system IN ('Severa')),
  file_name text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 200),
  file_hash text NOT NULL CHECK (file_hash ~ '^[0-9a-f]{64}$'),
  row_count integer NOT NULL CHECK (row_count > 0),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_system, file_hash)
);
GRANT SELECT ON public.crm_import_batches TO authenticated;
GRANT ALL ON public.crm_import_batches TO service_role;
ALTER TABLE public.crm_import_batches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read import batches" ON public.crm_import_batches FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Units of one customer (business ID = one customer). Every Severa customer card is kept as a unit with its original number.
CREATE TABLE public.crm_org_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.crm_organizations(id),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  source_system text CHECK (source_system IS NULL OR source_system IN ('Severa')),
  source_customer_no text CHECK (source_customer_no IS NULL OR source_customer_no ~ '^[0-9A-Za-z-]{1,40}$'),
  owner_id uuid,
  street text CHECK (street IS NULL OR length(street) <= 200),
  postal_code text CHECK (postal_code IS NULL OR length(postal_code) <= 20),
  city text CHECK (city IS NULL OR length(city) <= 100),
  import_batch_id uuid REFERENCES public.crm_import_batches(id),
  archived_at timestamptz,
  archived_by uuid,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crm_org_units_source_pair CHECK ((source_system IS NULL) = (source_customer_no IS NULL))
);
CREATE UNIQUE INDEX crm_org_units_source_key ON public.crm_org_units (source_system, source_customer_no) WHERE source_customer_no IS NOT NULL;
CREATE INDEX crm_org_units_org_idx ON public.crm_org_units (organization_id);
CREATE INDEX crm_org_units_batch_idx ON public.crm_org_units (import_batch_id);
GRANT SELECT ON public.crm_org_units TO authenticated;
GRANT ALL ON public.crm_org_units TO service_role;
ALTER TABLE public.crm_org_units ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read customer units" ON public.crm_org_units FOR SELECT TO authenticated USING (public.is_editor_or_admin(auth.uid()));

CREATE OR REPLACE FUNCTION public.crm_guard_org_unit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.name := btrim(NEW.name);
  IF NEW.owner_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.owner_id IS DISTINCT FROM OLD.owner_id)
     AND NOT public.staff_has_editor_role(NEW.owner_id) THEN
    RAISE EXCEPTION 'INVALID_ACCOUNT_OWNER' USING ERRCODE = '22023';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.import_batch_id IS NOT NULL
     AND (NEW.source_system, NEW.source_customer_no, NEW.import_batch_id, NEW.organization_id)
         IS DISTINCT FROM (OLD.source_system, OLD.source_customer_no, OLD.import_batch_id, OLD.organization_id) THEN
    RAISE EXCEPTION 'UNIT_SOURCE_LOCKED' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_crm_org_unit BEFORE INSERT OR UPDATE ON public.crm_org_units FOR EACH ROW EXECUTE FUNCTION public.crm_guard_org_unit();
CREATE TRIGGER trg_crm_org_units_updated BEFORE UPDATE ON public.crm_org_units FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER audit_org_units AFTER INSERT OR DELETE OR UPDATE ON public.crm_org_units FOR EACH ROW EXECUTE FUNCTION public.crm_audit_row();

CREATE TABLE public.crm_import_rows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.crm_import_batches(id) ON DELETE CASCADE,
  row_no integer NOT NULL CHECK (row_no > 0),
  raw jsonb NOT NULL,
  proposal jsonb NOT NULL DEFAULT '{}'::jsonb,
  decision text CHECK (decision IN ('hyvaksy','muuta','ohita')),
  decided jsonb,
  outcome text CHECK (outcome IN ('luotu_asiakas','lisatty_yksikko','jo_tuotu','ohitettu','virhe')),
  error text,
  organization_id uuid REFERENCES public.crm_organizations(id),
  unit_id uuid REFERENCES public.crm_org_units(id) ON DELETE SET NULL,
  decided_by uuid,
  decided_at timestamptz,
  UNIQUE (batch_id, row_no)
);
CREATE INDEX crm_import_rows_org_idx ON public.crm_import_rows (organization_id);
CREATE INDEX crm_import_rows_unit_idx ON public.crm_import_rows (unit_id);
GRANT SELECT ON public.crm_import_rows TO authenticated;
GRANT ALL ON public.crm_import_rows TO service_role;
ALTER TABLE public.crm_import_rows ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read import rows" ON public.crm_import_rows FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Staff directory for matching Severa account owners by name; admin only.
CREATE OR REPLACE FUNCTION public.crm_import_staff()
RETURNS TABLE(user_id uuid, display_name text, email text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
    SELECT u.id, s.display_name, u.email::text
    FROM auth.users u LEFT JOIN public.staff_profiles s ON s.user_id = u.id
    WHERE public.staff_has_editor_role(u.id)
    ORDER BY u.email;
END $$;
REVOKE ALL ON FUNCTION public.crm_import_staff() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.crm_import_staff() TO authenticated, service_role;

-- Stores the file's rows once; the same file (hash) always returns the same batch.
CREATE OR REPLACE FUNCTION public.crm_import_batch_start(p_file_name text, p_file_hash text, p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); b uuid; n int;
BEGIN
  IF me IS NULL OR NOT public.has_role(me, 'admin') THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE = '42501'; END IF;
  IF coalesce(p_file_hash, '') !~ '^[0-9a-f]{64}$' OR length(btrim(coalesce(p_file_name, ''))) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'IMPORT_FILE_INVALID' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('crm-import-file:' || p_file_hash, 0));
  SELECT id INTO b FROM public.crm_import_batches WHERE source_system = 'Severa' AND file_hash = p_file_hash;
  IF b IS NOT NULL THEN RETURN jsonb_build_object('batch_id', b, 'reused', true); END IF;
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'IMPORT_ROWS_INVALID' USING ERRCODE = '22023'; END IF;
  n := jsonb_array_length(p_rows);
  IF n NOT BETWEEN 1 AND 5000 THEN RAISE EXCEPTION 'IMPORT_ROWS_INVALID' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.crm_import_batches(source_system, file_name, file_hash, row_count, created_by)
  VALUES ('Severa', btrim(p_file_name), p_file_hash, n, me) RETURNING id INTO b;
  INSERT INTO public.crm_import_rows(batch_id, row_no, raw, proposal)
  SELECT b, (e->>'row_no')::int, e->'raw', coalesce(e->'proposal', '{}'::jsonb)
  FROM jsonb_array_elements(p_rows) e
  WHERE jsonb_typeof(e->'raw') = 'object';
  IF (SELECT count(*) FROM public.crm_import_rows WHERE batch_id = b) <> n THEN RAISE EXCEPTION 'IMPORT_ROWS_INVALID' USING ERRCODE = '22023'; END IF;
  RETURN jsonb_build_object('batch_id', b, 'reused', false);
END $$;
REVOKE ALL ON FUNCTION public.crm_import_batch_start(text, text, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.crm_import_batch_start(text, text, jsonb) TO authenticated, service_role;

-- Applies the admin's row decisions. An existing customer is never changed; a unit is identified by its Severa number,
-- a customer by its business ID, so repeating a row or a file creates nothing twice.
CREATE OR REPLACE FUNCTION public.crm_import_apply(p_batch_id uuid, p_decisions jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); d jsonb; r public.crm_import_rows; res jsonb := '[]'::jsonb;
  v_no text; v_bid text; v_org uuid; v_unit uuid; v_created boolean; v_outcome text; v_err text;
  v_owner uuid; v_unit_name text; v_org_name text; n_org int := 0; n_unit int := 0;
BEGIN
  IF me IS NULL OR NOT public.has_role(me, 'admin') THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(p_decisions) IS DISTINCT FROM 'array' OR jsonb_array_length(p_decisions) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'IMPORT_BATCH_SIZE' USING ERRCODE = '22023'; END IF;
  PERFORM 1 FROM public.crm_import_batches WHERE id = p_batch_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'IMPORT_BATCH_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  FOR d IN SELECT * FROM jsonb_array_elements(p_decisions) LOOP
    IF coalesce(d->>'decision', '') NOT IN ('hyvaksy', 'muuta', 'ohita') OR coalesce(d->>'row_no', '') !~ '^[0-9]{1,6}$' THEN RAISE EXCEPTION 'IMPORT_DECISION_INVALID' USING ERRCODE = '22023'; END IF;
    SELECT * INTO r FROM public.crm_import_rows WHERE batch_id = p_batch_id AND row_no = (d->>'row_no')::int FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'IMPORT_ROW_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
    IF r.outcome IN ('luotu_asiakas', 'lisatty_yksikko', 'jo_tuotu') THEN
      res := res || jsonb_build_object('row_no', r.row_no, 'outcome', 'jo_tuotu', 'organization_id', r.organization_id, 'unit_id', r.unit_id);
      CONTINUE;
    END IF;
    v_outcome := NULL; v_err := NULL; v_org := NULL; v_unit := NULL; v_created := false;
    IF d->>'decision' = 'ohita' THEN
      v_outcome := 'ohitettu';
    ELSE
      BEGIN
        v_no := nullif(btrim(coalesce(r.raw->>'customer_no', '')), '');
        IF v_no IS NULL OR v_no !~ '^[0-9A-Za-z-]{1,40}$' THEN RAISE EXCEPTION 'IMPORT_CUSTOMER_NO_REQUIRED'; END IF;
        v_unit_name := btrim(coalesce(d->>'unit_name', ''));
        IF v_unit_name = '' OR length(v_unit_name) > 200 THEN RAISE EXCEPTION 'IMPORT_UNIT_NAME_REQUIRED'; END IF;
        PERFORM pg_advisory_xact_lock(hashtextextended('crm-unit-source:Severa:' || v_no, 0));
        SELECT id, organization_id INTO v_unit, v_org FROM public.crm_org_units WHERE source_system = 'Severa' AND source_customer_no = v_no;
        IF v_unit IS NOT NULL THEN
          v_outcome := 'jo_tuotu';
        ELSE
          v_owner := nullif(d->>'owner_id', '')::uuid;
          IF v_owner IS NOT NULL AND NOT public.staff_has_editor_role(v_owner) THEN RAISE EXCEPTION 'INVALID_ACCOUNT_OWNER'; END IF;
          IF nullif(d->>'organization_id', '') IS NOT NULL THEN
            SELECT id INTO v_org FROM public.crm_organizations WHERE id = (d->>'organization_id')::uuid;
            IF v_org IS NULL THEN RAISE EXCEPTION 'ORGANIZATION_NOT_FOUND'; END IF;
          ELSE
            v_bid := public.crm_normalize_business_id(d->>'business_id');
            IF v_bid IS NULL THEN RAISE EXCEPTION 'INVALID_BUSINESS_ID'; END IF;
            PERFORM pg_advisory_xact_lock(hashtextextended('crm-business-id:' || v_bid, 0));
            SELECT id INTO v_org FROM public.crm_organizations WHERE business_id = v_bid;
            IF v_org IS NULL THEN
              v_org_name := btrim(coalesce(d->>'org_name', ''));
              IF v_org_name = '' OR length(v_org_name) > 200 THEN RAISE EXCEPTION 'ORGANIZATION_NAME_REQUIRED'; END IF;
              INSERT INTO public.crm_organizations(name, business_id, owner_id)
              VALUES (v_org_name, v_bid, nullif(d->>'org_owner_id', '')::uuid) RETURNING id INTO v_org;
              v_created := true;
            END IF;
          END IF;
          INSERT INTO public.crm_org_units(organization_id, name, source_system, source_customer_no, owner_id, street, postal_code, city, import_batch_id, created_by)
          VALUES (v_org, v_unit_name, 'Severa', v_no, v_owner,
            CASE WHEN coalesce((d->>'with_address')::boolean, false) THEN nullif(left(btrim(coalesce(r.raw->>'street', '')), 200), '') END,
            CASE WHEN coalesce((d->>'with_address')::boolean, false) THEN nullif(left(btrim(coalesce(r.raw->>'postal_code', '')), 20), '') END,
            CASE WHEN coalesce((d->>'with_address')::boolean, false) THEN nullif(left(btrim(coalesce(r.raw->>'city', '')), 100), '') END,
            p_batch_id, me) RETURNING id INTO v_unit;
          v_outcome := CASE WHEN v_created THEN 'luotu_asiakas' ELSE 'lisatty_yksikko' END;
        END IF;
      EXCEPTION WHEN OTHERS THEN
        v_outcome := 'virhe'; v_err := left(SQLERRM, 300); v_org := NULL; v_unit := NULL;
      END;
    END IF;
    IF v_outcome = 'luotu_asiakas' THEN n_org := n_org + 1; END IF;
    IF v_outcome IN ('luotu_asiakas', 'lisatty_yksikko') THEN n_unit := n_unit + 1; END IF;
    UPDATE public.crm_import_rows SET decision = d->>'decision', decided = d, outcome = v_outcome, error = v_err,
      organization_id = v_org, unit_id = v_unit, decided_by = me, decided_at = now() WHERE id = r.id;
    res := res || jsonb_build_object('row_no', r.row_no, 'outcome', v_outcome, 'error', v_err, 'organization_id', v_org, 'unit_id', v_unit);
  END LOOP;
  RETURN jsonb_build_object('results', res, 'created_organizations', n_org, 'created_units', n_unit);
END $$;
REVOKE ALL ON FUNCTION public.crm_import_apply(uuid, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.crm_import_apply(uuid, jsonb) TO authenticated, service_role;

-- Units on the customer card: staff add and edit; the Severa number of an imported unit stays fixed.
CREATE OR REPLACE FUNCTION public.crm_unit_save(p_id uuid, p_organization_id uuid, p_expected_updated_at timestamptz, p jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); u public.crm_org_units; v_name text := btrim(coalesce(p->>'name', ''));
  v_no text := nullif(btrim(coalesce(p->>'customer_no', '')), ''); v_owner uuid := nullif(p->>'owner_id', '')::uuid;
  v_street text := nullif(btrim(coalesce(p->>'street', '')), ''); v_postal text := nullif(btrim(coalesce(p->>'postal_code', '')), ''); v_city text := nullif(btrim(coalesce(p->>'city', '')), '');
  new_id uuid;
BEGIN
  IF me IS NULL OR NOT public.is_editor_or_admin(me) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE = '42501'; END IF;
  IF v_name = '' OR length(v_name) > 200 THEN RAISE EXCEPTION 'UNIT_NAME_REQUIRED' USING ERRCODE = '22023'; END IF;
  IF length(coalesce(v_street, '')) > 200 OR length(coalesce(v_postal, '')) > 20 OR length(coalesce(v_city, '')) > 100 THEN RAISE EXCEPTION 'FIELD_TOO_LONG' USING ERRCODE = '22023'; END IF;
  IF v_no IS NOT NULL AND v_no !~ '^[0-9A-Za-z-]{1,40}$' THEN RAISE EXCEPTION 'UNIT_SOURCE_INVALID' USING ERRCODE = '22023'; END IF;
  IF v_owner IS NOT NULL AND NOT public.staff_has_editor_role(v_owner) THEN RAISE EXCEPTION 'INVALID_ACCOUNT_OWNER' USING ERRCODE = '22023'; END IF;
  IF v_no IS NOT NULL THEN PERFORM pg_advisory_xact_lock(hashtextextended('crm-unit-source:Severa:' || v_no, 0)); END IF;
  IF p_id IS NULL THEN
    PERFORM 1 FROM public.crm_organizations WHERE id = p_organization_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'ORGANIZATION_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
    IF v_no IS NOT NULL AND EXISTS (SELECT 1 FROM public.crm_org_units WHERE source_system = 'Severa' AND source_customer_no = v_no) THEN RAISE EXCEPTION 'UNIT_SOURCE_TAKEN' USING ERRCODE = '23505'; END IF;
    INSERT INTO public.crm_org_units(organization_id, name, source_system, source_customer_no, owner_id, street, postal_code, city, created_by)
    VALUES (p_organization_id, v_name, CASE WHEN v_no IS NOT NULL THEN 'Severa' END, v_no, v_owner, v_street, v_postal, v_city, me) RETURNING id INTO new_id;
    RETURN new_id;
  END IF;
  SELECT * INTO u FROM public.crm_org_units WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'UNIT_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF p_expected_updated_at IS NULL OR u.updated_at <> p_expected_updated_at THEN RAISE EXCEPTION 'UNIT_CHANGED'; END IF;
  IF u.import_batch_id IS NOT NULL AND v_no IS DISTINCT FROM u.source_customer_no THEN RAISE EXCEPTION 'UNIT_SOURCE_LOCKED' USING ERRCODE = '42501'; END IF;
  IF v_no IS NOT NULL AND EXISTS (SELECT 1 FROM public.crm_org_units WHERE source_system = 'Severa' AND source_customer_no = v_no AND id <> u.id) THEN RAISE EXCEPTION 'UNIT_SOURCE_TAKEN' USING ERRCODE = '23505'; END IF;
  UPDATE public.crm_org_units SET name = v_name, source_system = CASE WHEN v_no IS NOT NULL THEN 'Severa' END, source_customer_no = v_no,
    owner_id = v_owner, street = v_street, postal_code = v_postal, city = v_city WHERE id = u.id;
  RETURN u.id;
END $$;
REVOKE ALL ON FUNCTION public.crm_unit_save(uuid, uuid, timestamptz, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.crm_unit_save(uuid, uuid, timestamptz, jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.crm_unit_archive(p_id uuid, p_archive boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid();
BEGIN
  IF me IS NULL OR NOT public.is_editor_or_admin(me) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE = '42501'; END IF;
  UPDATE public.crm_org_units SET archived_at = CASE WHEN coalesce(p_archive, true) THEN coalesce(archived_at, now()) END,
    archived_by = CASE WHEN coalesce(p_archive, true) THEN coalesce(archived_by, me) END WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'UNIT_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.crm_unit_archive(uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.crm_unit_archive(uuid, boolean) TO authenticated, service_role;

-- Only a hand-added unit without a source number can be removed; anything a later project import may refer to is archived.
CREATE OR REPLACE FUNCTION public.crm_unit_delete(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); u public.crm_org_units;
BEGIN
  IF me IS NULL OR NOT public.is_editor_or_admin(me) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE = '42501'; END IF;
  SELECT * INTO u FROM public.crm_org_units WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'UNIT_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF u.source_customer_no IS NOT NULL OR u.import_batch_id IS NOT NULL
     OR EXISTS (SELECT 1 FROM public.crm_import_rows WHERE unit_id = u.id) THEN
    RAISE EXCEPTION 'UNIT_ARCHIVE_ONLY' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.crm_org_units WHERE id = u.id;
END $$;
REVOKE ALL ON FUNCTION public.crm_unit_delete(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.crm_unit_delete(uuid) TO authenticated, service_role;

-- Customer search also finds a customer by a unit's name or Severa number.
CREATE OR REPLACE FUNCTION public.crm_find_organization_candidates(p_query text)
RETURNS TABLE(id uuid, name text, business_id text, match text)
LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE q text := trim(coalesce(p_query,'')); bid text := public.crm_normalize_business_id(p_query);
  pat text := '%' || replace(replace(replace(trim(coalesce(p_query,'')),'\','\\'),'%','\%'),'_','\_') || '%';
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE = '42501'; END IF;
  IF length(q) < 2 THEN RETURN; END IF;
  RETURN QUERY
    SELECT o.id, o.name, o.business_id, CASE WHEN bid IS NOT NULL AND o.business_id = bid THEN 'business_id' ELSE 'name' END
    FROM public.crm_organizations o
    WHERE (bid IS NOT NULL AND o.business_id = bid)
       OR o.name ILIKE pat
       OR EXISTS (SELECT 1 FROM public.crm_org_units u WHERE u.organization_id = o.id AND (u.name ILIKE pat OR u.source_customer_no = q))
    ORDER BY (bid IS NOT NULL AND o.business_id = bid) DESC, o.name
    LIMIT 20;
END $$;