ALTER TABLE public.crm_import_batches ADD COLUMN batch_kind text NOT NULL DEFAULT 'customers' CHECK (batch_kind IN ('customers','projects','project_enrichment'));

-- Severa projects kept as customer history. Never a sales case, offer or order; the Severa project number is the locked source key.
CREATE TABLE public.crm_legacy_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_system text NOT NULL DEFAULT 'Severa' CHECK (source_system IN ('Severa')),
  source_project_no text NOT NULL CHECK (source_project_no ~ '^[0-9A-Za-z-]{1,40}$'),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 300),
  unit_id uuid REFERENCES public.crm_org_units(id),
  organization_id uuid REFERENCES public.crm_organizations(id),
  path text NOT NULL CHECK (path IN ('active_or_future','history','open_training','internal')),
  owner_id uuid,
  source_raw jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(source_raw) = 'object'),
  status text CHECK (status IS NULL OR status IN ('active','upcoming','completed','cancelled')),
  started_on date,
  ended_on date,
  contract_value numeric CHECK (contract_value IS NULL OR contract_value >= 0),
  billing_state text CHECK (billing_state IS NULL OR billing_state IN ('not_billed','partly_billed','billed','not_billable')),
  verified jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(verified) = 'object'),
  lead_id uuid REFERENCES public.booking_requests(id),
  contains_person_name boolean NOT NULL DEFAULT false,
  import_batch_id uuid REFERENCES public.crm_import_batches(id),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_system, source_project_no),
  CONSTRAINT crm_legacy_projects_dates CHECK (started_on IS NULL OR ended_on IS NULL OR ended_on >= started_on)
);
CREATE INDEX crm_legacy_projects_unit_idx ON public.crm_legacy_projects (unit_id);
CREATE INDEX crm_legacy_projects_org_idx ON public.crm_legacy_projects (organization_id);
CREATE INDEX crm_legacy_projects_lead_idx ON public.crm_legacy_projects (lead_id);
CREATE INDEX crm_legacy_projects_batch_idx ON public.crm_legacy_projects (import_batch_id);
CREATE INDEX crm_legacy_projects_path_idx ON public.crm_legacy_projects (path);
GRANT SELECT ON public.crm_legacy_projects TO authenticated;
GRANT ALL ON public.crm_legacy_projects TO service_role;
ALTER TABLE public.crm_legacy_projects ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Sales and admins read Severa projects" ON public.crm_legacy_projects FOR SELECT TO authenticated USING ((select public.is_editor_or_admin((select auth.uid()))));

CREATE OR REPLACE FUNCTION public.crm_legacy_projects_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_org uuid; v_lead_org uuid; v_personal boolean;
BEGIN
  NEW.name := btrim(NEW.name);
  IF TG_OP = 'UPDATE' THEN
    IF NEW.source_system IS DISTINCT FROM OLD.source_system OR NEW.source_project_no IS DISTINCT FROM OLD.source_project_no
       OR NEW.import_batch_id IS DISTINCT FROM OLD.import_batch_id OR NEW.created_by IS DISTINCT FROM OLD.created_by OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'LEGACY_PROJECT_SOURCE_LOCKED' USING ERRCODE = '42501';
    END IF;
    NEW.updated_at := now();
  END IF;
  IF NEW.unit_id IS NOT NULL THEN
    SELECT organization_id INTO v_org FROM public.crm_org_units WHERE id = NEW.unit_id;
    IF NEW.organization_id IS NULL THEN
      NEW.organization_id := v_org;
    ELSIF NEW.organization_id IS DISTINCT FROM v_org THEN
      RAISE EXCEPTION 'LEGACY_PROJECT_UNIT_MISMATCH' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF NEW.path IN ('active_or_future','history') AND NEW.unit_id IS NULL THEN
    RAISE EXCEPTION 'LEGACY_PROJECT_CUSTOMER_REQUIRED' USING ERRCODE = '22023';
  END IF;
  IF NEW.owner_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.owner_id IS DISTINCT FROM OLD.owner_id) AND NOT public.staff_has_editor_role(NEW.owner_id) THEN
    RAISE EXCEPTION 'INVALID_ACCOUNT_OWNER' USING ERRCODE = '22023';
  END IF;
  IF NEW.lead_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.lead_id IS DISTINCT FROM OLD.lead_id) THEN
    SELECT organization_id, mt_personal INTO v_lead_org, v_personal FROM public.booking_requests WHERE id = NEW.lead_id;
    IF NOT FOUND OR coalesce(v_personal, false) OR NEW.organization_id IS NULL OR v_lead_org IS DISTINCT FROM NEW.organization_id THEN
      RAISE EXCEPTION 'LEGACY_LEAD_MISMATCH' USING ERRCODE = '22023';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.crm_legacy_projects_guard() FROM public, anon, authenticated;
CREATE TRIGGER crm_legacy_projects_guard BEFORE INSERT OR UPDATE ON public.crm_legacy_projects FOR EACH ROW EXECUTE FUNCTION public.crm_legacy_projects_guard();
CREATE TRIGGER audit_legacy_projects AFTER INSERT OR DELETE OR UPDATE ON public.crm_legacy_projects FOR EACH ROW EXECUTE FUNCTION public.crm_audit_row();

-- Import rows: project decisions and outcomes, and the project a row produced.
ALTER TABLE public.crm_import_rows ADD COLUMN legacy_project_id uuid REFERENCES public.crm_legacy_projects(id) ON DELETE SET NULL;
CREATE INDEX crm_import_rows_legacy_idx ON public.crm_import_rows (legacy_project_id);
ALTER TABLE public.crm_import_rows DROP CONSTRAINT IF EXISTS crm_import_rows_decision_check;
ALTER TABLE public.crm_import_rows ADD CONSTRAINT crm_import_rows_decision_check CHECK (decision IN ('hyvaksy','muuta','ohita','ei_tuoda'));
ALTER TABLE public.crm_import_rows DROP CONSTRAINT IF EXISTS crm_import_rows_outcome_check;
ALTER TABLE public.crm_import_rows ADD CONSTRAINT crm_import_rows_outcome_check CHECK (outcome IN ('luotu_asiakas','lisatty_yksikko','jo_tuotu','ohitettu','virhe','luotu_projekti','taydennetty','ei_tuoda'));

-- A batch has one kind; a row outcome of another kind is refused, so a customer file can never be applied as projects or the reverse.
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
  ELSE
    ok := NEW.outcome IN ('taydennetty','jo_tuotu','ohitettu','virhe');
  END IF;
  IF NOT ok THEN
    RAISE EXCEPTION 'IMPORT_BATCH_KIND' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.crm_import_row_kind_guard() FROM public, anon, authenticated;
CREATE TRIGGER crm_import_row_kind_guard BEFORE INSERT OR UPDATE ON public.crm_import_rows FOR EACH ROW EXECUTE FUNCTION public.crm_import_row_kind_guard();

-- Stores the file's rows once per file hash; the same file always returns the same batch and can serve only one kind.
CREATE OR REPLACE FUNCTION public.crm_project_import_stage(p_file_name text, p_file_hash text, p_batch_kind text, p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); b uuid; k text; n int;
BEGIN
  IF me IS NULL OR NOT public.has_role(me, 'admin') THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE = '42501'; END IF;
  IF coalesce(p_batch_kind, '') NOT IN ('projects', 'project_enrichment') THEN RAISE EXCEPTION 'IMPORT_BATCH_KIND' USING ERRCODE = '22023'; END IF;
  IF coalesce(p_file_hash, '') !~ '^[0-9a-f]{64}$' OR length(btrim(coalesce(p_file_name, ''))) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'IMPORT_FILE_INVALID' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('crm-import-file:' || p_file_hash, 0));
  SELECT id, batch_kind INTO b, k FROM public.crm_import_batches WHERE source_system = 'Severa' AND file_hash = p_file_hash;
  IF b IS NOT NULL THEN
    IF k <> p_batch_kind THEN RAISE EXCEPTION 'IMPORT_FILE_KIND_MISMATCH' USING ERRCODE = '22023'; END IF;
    RETURN jsonb_build_object('batch_id', b, 'reused', true);
  END IF;
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'IMPORT_ROWS_INVALID' USING ERRCODE = '22023'; END IF;
  n := jsonb_array_length(p_rows);
  IF n NOT BETWEEN 1 AND 5000 THEN RAISE EXCEPTION 'IMPORT_ROWS_INVALID' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.crm_import_batches(source_system, file_name, file_hash, row_count, created_by, batch_kind)
  VALUES ('Severa', btrim(p_file_name), p_file_hash, n, me, p_batch_kind) RETURNING id INTO b;
  INSERT INTO public.crm_import_rows(batch_id, row_no, raw, proposal)
  SELECT b, (e->>'row_no')::int, e->'raw', coalesce(e->'proposal', '{}'::jsonb)
  FROM jsonb_array_elements(p_rows) e
  WHERE jsonb_typeof(e->'raw') = 'object' AND jsonb_typeof(e->'raw'->'project_no') = 'string';
  IF (SELECT count(*) FROM public.crm_import_rows WHERE batch_id = b) <> n THEN RAISE EXCEPTION 'IMPORT_ROWS_INVALID' USING ERRCODE = '22023'; END IF;
  RETURN jsonb_build_object('batch_id', b, 'reused', false);
END $$;
REVOKE ALL ON FUNCTION public.crm_project_import_stage(text, text, text, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.crm_project_import_stage(text, text, text, jsonb) TO authenticated, service_role;

-- Applies the admin's row decisions for a project batch or an enrichment batch. A project is identified only by its Severa
-- project number and its customer only by the unit's Severa customer number. Writes nothing but crm_legacy_projects and the batch rows.
CREATE OR REPLACE FUNCTION public.crm_project_import_apply(p_batch_id uuid, p_decisions jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); b record; d jsonb; r record; res jsonb := '[]'::jsonb;
  pr record; v_no text; v_cno text; v_path text; v_name text; v_unit uuid; v_org uuid; v_id uuid; v_new_path text;
  v_outcome text; v_err text; v_vals jsonb; v_apply jsonb; v_ver jsonb; v_fields text[]; v_over text[]; f text; n_new int := 0; n_upd int := 0;
BEGIN
  IF me IS NULL OR NOT public.has_role(me, 'admin') THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(p_decisions) IS DISTINCT FROM 'array' OR jsonb_array_length(p_decisions) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'IMPORT_BATCH_SIZE' USING ERRCODE = '22023'; END IF;
  SELECT * INTO b FROM public.crm_import_batches WHERE id = p_batch_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'IMPORT_BATCH_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF b.batch_kind NOT IN ('projects', 'project_enrichment') THEN RAISE EXCEPTION 'IMPORT_BATCH_KIND' USING ERRCODE = '22023'; END IF;
  FOR d IN SELECT * FROM jsonb_array_elements(p_decisions) LOOP
    IF coalesce(d->>'decision', '') NOT IN ('hyvaksy', 'muuta', 'ohita', 'ei_tuoda') OR coalesce(d->>'row_no', '') !~ '^[0-9]{1,6}$'
       OR (d->>'decision' = 'ei_tuoda' AND b.batch_kind <> 'projects') THEN RAISE EXCEPTION 'IMPORT_DECISION_INVALID' USING ERRCODE = '22023'; END IF;
    SELECT * INTO r FROM public.crm_import_rows WHERE batch_id = p_batch_id AND row_no = (d->>'row_no')::int FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'IMPORT_ROW_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
    IF r.outcome IN ('luotu_projekti', 'taydennetty', 'jo_tuotu') THEN
      res := res || jsonb_build_object('row_no', r.row_no, 'outcome', 'jo_tuotu', 'organization_id', r.organization_id, 'legacy_project_id', r.legacy_project_id);
      CONTINUE;
    END IF;
    v_outcome := NULL; v_err := NULL; v_org := NULL; v_unit := NULL; v_id := NULL;
    IF d->>'decision' = 'ohita' THEN
      v_outcome := 'ohitettu';
    ELSIF d->>'decision' = 'ei_tuoda' THEN
      v_outcome := 'ei_tuoda';
    ELSE
      BEGIN
        v_no := nullif(btrim(coalesce(r.raw->>'project_no', '')), '');
        IF v_no IS NULL OR v_no !~ '^[0-9A-Za-z-]{1,40}$' THEN RAISE EXCEPTION 'IMPORT_PROJECT_NO_REQUIRED'; END IF;
        v_cno := nullif(btrim(coalesce(r.raw->>'customer_no', '')), '');
        PERFORM pg_advisory_xact_lock(hashtextextended('crm-legacy-project:Severa:' || v_no, 0));
        SELECT * INTO pr FROM public.crm_legacy_projects WHERE source_system = 'Severa' AND source_project_no = v_no FOR UPDATE;
        IF b.batch_kind = 'projects' THEN
          IF pr.id IS NOT NULL THEN
            v_outcome := 'jo_tuotu'; v_id := pr.id; v_org := pr.organization_id; v_unit := pr.unit_id;
          ELSE
            v_path := coalesce(d->>'path', '');
            IF v_path NOT IN ('active_or_future', 'history', 'open_training', 'internal') THEN RAISE EXCEPTION 'IMPORT_PROJECT_PATH_INVALID'; END IF;
            v_name := btrim(regexp_replace(coalesce(r.raw->>'name', ''), '\s+', ' ', 'g'));
            IF v_name = '' OR length(v_name) > 300 THEN RAISE EXCEPTION 'IMPORT_PROJECT_NAME_REQUIRED'; END IF;
            IF v_path IN ('active_or_future', 'history') THEN
              IF v_cno IS NOT NULL THEN
                SELECT id, organization_id INTO v_unit, v_org FROM public.crm_org_units WHERE source_system = 'Severa' AND source_customer_no = v_cno;
              END IF;
              IF v_unit IS NULL THEN RAISE EXCEPTION 'IMPORT_PROJECT_CUSTOMER_MISSING'; END IF;
            END IF;
            INSERT INTO public.crm_legacy_projects(source_system, source_project_no, name, unit_id, organization_id, path, owner_id, source_raw, lead_id, contains_person_name, import_batch_id, created_by)
            VALUES ('Severa', v_no, v_name, v_unit, v_org, v_path, nullif(d->>'owner_id', '')::uuid,
              jsonb_build_object('deadline', r.raw->>'deadline', 'kehitys', r.raw->>'development', 'project_manager', r.raw->>'project_manager', 'customer_name', r.raw->>'customer_name', 'customer_no', r.raw->>'customer_no'),
              nullif(d->>'lead_id', '')::uuid, coalesce((d->>'contains_person_name')::boolean, false), p_batch_id, me)
            RETURNING id INTO v_id;
            v_outcome := 'luotu_projekti';
          END IF;
        ELSE
          IF pr.id IS NULL THEN RAISE EXCEPTION 'IMPORT_PROJECT_UNKNOWN'; END IF;
          IF v_cno IS NOT NULL AND v_cno IS DISTINCT FROM nullif(btrim(coalesce(pr.source_raw->>'customer_no', '')), '') THEN RAISE EXCEPTION 'IMPORT_PROJECT_CUSTOMER_CHANGED'; END IF;
          v_vals := coalesce(r.proposal->'values', '{}'::jsonb);
          v_fields := ARRAY(SELECT jsonb_array_elements_text(coalesce(d->'fields', '[]'::jsonb)));
          v_over := ARRAY(SELECT jsonb_array_elements_text(coalesce(d->'overwrite', '[]'::jsonb)));
          IF coalesce(array_length(v_fields, 1), 0) = 0 THEN RAISE EXCEPTION 'IMPORT_NO_FIELDS'; END IF;
          v_ver := pr.verified;
          v_apply := '{}'::jsonb;
          FOREACH f IN ARRAY v_fields LOOP
            IF f NOT IN ('status', 'started_on', 'ended_on', 'contract_value', 'billing_state') THEN RAISE EXCEPTION 'IMPORT_FIELD_INVALID'; END IF;
            IF nullif(v_vals->>f, '') IS NULL THEN RAISE EXCEPTION 'IMPORT_FIELD_EMPTY'; END IF;
            IF v_ver->f->>'source' = 'manual' AND NOT (f = ANY(v_over)) THEN RAISE EXCEPTION 'IMPORT_VERIFIED_PROTECTED'; END IF;
            v_ver := v_ver || jsonb_build_object(f, jsonb_build_object('source', 'severa_export', 'by', me, 'at', now(), 'batch', p_batch_id, 'file', b.file_name));
            v_apply := v_apply || jsonb_build_object(f, v_vals->f);
          END LOOP;
          v_vals := v_apply;
          v_new_path := pr.path;
          IF 'status' = ANY(v_fields) AND pr.path IN ('active_or_future', 'history') THEN
            IF v_vals->>'status' IN ('active', 'upcoming') THEN
              v_new_path := 'active_or_future';
            ELSE
              v_new_path := 'history';
            END IF;
          END IF;
          UPDATE public.crm_legacy_projects SET
            status = coalesce(v_vals->>'status', status),
            started_on = coalesce((v_vals->>'started_on')::date, started_on),
            ended_on = coalesce((v_vals->>'ended_on')::date, ended_on),
            contract_value = coalesce((v_vals->>'contract_value')::numeric, contract_value),
            billing_state = coalesce(v_vals->>'billing_state', billing_state),
            path = v_new_path, verified = v_ver
          WHERE id = pr.id;
          v_outcome := 'taydennetty'; v_id := pr.id; v_org := pr.organization_id; v_unit := pr.unit_id;
        END IF;
      EXCEPTION WHEN OTHERS THEN
        v_outcome := 'virhe'; v_err := left(SQLERRM, 300); v_org := NULL; v_unit := NULL; v_id := NULL;
      END;
    END IF;
    IF v_outcome = 'luotu_projekti' THEN n_new := n_new + 1; END IF;
    IF v_outcome = 'taydennetty' THEN n_upd := n_upd + 1; END IF;
    UPDATE public.crm_import_rows SET decision = d->>'decision', decided = d, outcome = v_outcome, error = v_err,
      organization_id = v_org, unit_id = v_unit, legacy_project_id = v_id, decided_by = me, decided_at = now() WHERE id = r.id;
    res := res || jsonb_build_object('row_no', r.row_no, 'outcome', v_outcome, 'error', v_err, 'organization_id', v_org, 'legacy_project_id', v_id);
  END LOOP;
  RETURN jsonb_build_object('results', res, 'created_projects', n_new, 'updated_projects', n_upd);
END $$;
REVOKE ALL ON FUNCTION public.crm_project_import_apply(uuid, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.crm_project_import_apply(uuid, jsonb) TO authenticated, service_role;

-- Manual confirmation of the facts Severa's export did not carry. Each changed field records who confirmed it and when.
CREATE OR REPLACE FUNCTION public.crm_legacy_project_verify(p_project_id uuid, p_status text, p_started_on date, p_ended_on date, p_contract_value numeric, p_billing_state text, p_path text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); p record; v jsonb; mark jsonb; v_status text := nullif(btrim(coalesce(p_status, '')), '');
  v_bill text := nullif(btrim(coalesce(p_billing_state, '')), ''); v_path text := nullif(btrim(coalesce(p_path, '')), '');
BEGIN
  IF me IS NULL OR NOT public.is_editor_or_admin(me) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM public.crm_legacy_projects WHERE id = p_project_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LEGACY_PROJECT_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF (v_status IS NOT NULL AND v_status NOT IN ('active', 'upcoming', 'completed', 'cancelled'))
     OR (v_bill IS NOT NULL AND v_bill NOT IN ('not_billed', 'partly_billed', 'billed', 'not_billable'))
     OR (p_contract_value IS NOT NULL AND p_contract_value < 0) THEN RAISE EXCEPTION 'LEGACY_PROJECT_FIELD_INVALID' USING ERRCODE = '22023'; END IF;
  IF p_started_on IS NOT NULL AND p_ended_on IS NOT NULL AND p_ended_on < p_started_on THEN RAISE EXCEPTION 'LEGACY_PROJECT_DATES' USING ERRCODE = '22023'; END IF;
  IF v_path IS NULL THEN
    v_path := p.path;
    IF p.path IN ('active_or_future', 'history') AND v_status IS NOT NULL AND v_status IS DISTINCT FROM p.status THEN
      IF v_status IN ('active', 'upcoming') THEN
        v_path := 'active_or_future';
      ELSE
        v_path := 'history';
      END IF;
    END IF;
  END IF;
  IF v_path NOT IN ('active_or_future', 'history', 'open_training', 'internal') THEN RAISE EXCEPTION 'LEGACY_PROJECT_PATH_INVALID' USING ERRCODE = '22023'; END IF;
  v := p.verified; mark := jsonb_build_object('source', 'manual', 'by', me, 'at', now());
  IF v_status IS NULL THEN v := v - 'status'; ELSIF v_status IS DISTINCT FROM p.status THEN v := v || jsonb_build_object('status', mark); END IF;
  IF p_started_on IS NULL THEN v := v - 'started_on'; ELSIF p_started_on IS DISTINCT FROM p.started_on THEN v := v || jsonb_build_object('started_on', mark); END IF;
  IF p_ended_on IS NULL THEN v := v - 'ended_on'; ELSIF p_ended_on IS DISTINCT FROM p.ended_on THEN v := v || jsonb_build_object('ended_on', mark); END IF;
  IF p_contract_value IS NULL THEN v := v - 'contract_value'; ELSIF p_contract_value IS DISTINCT FROM p.contract_value THEN v := v || jsonb_build_object('contract_value', mark); END IF;
  IF v_bill IS NULL THEN v := v - 'billing_state'; ELSIF v_bill IS DISTINCT FROM p.billing_state THEN v := v || jsonb_build_object('billing_state', mark); END IF;
  IF v_path IS DISTINCT FROM p.path THEN v := v || jsonb_build_object('path', mark); END IF;
  UPDATE public.crm_legacy_projects SET status = v_status, started_on = p_started_on, ended_on = p_ended_on, contract_value = p_contract_value,
    billing_state = v_bill, path = v_path, verified = v WHERE id = p.id;
END $$;
REVOKE ALL ON FUNCTION public.crm_legacy_project_verify(uuid, text, date, date, numeric, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.crm_legacy_project_verify(uuid, text, date, date, numeric, text, text) TO authenticated, service_role;

-- Optional link from a Severa project to a workspace project of the same customer. The sales case itself is never changed.
CREATE OR REPLACE FUNCTION public.crm_legacy_project_link_lead(p_project_id uuid, p_lead_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); v jsonb;
BEGIN
  IF me IS NULL OR NOT public.is_editor_or_admin(me) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE = '42501'; END IF;
  SELECT verified INTO v FROM public.crm_legacy_projects WHERE id = p_project_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LEGACY_PROJECT_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF p_lead_id IS NULL THEN
    v := v - 'lead_id';
  ELSE
    v := v || jsonb_build_object('lead_id', jsonb_build_object('source', 'manual', 'by', me, 'at', now()));
  END IF;
  UPDATE public.crm_legacy_projects SET lead_id = p_lead_id, verified = v WHERE id = p_project_id;
END $$;
REVOKE ALL ON FUNCTION public.crm_legacy_project_link_lead(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.crm_legacy_project_link_lead(uuid, uuid) TO authenticated, service_role;
