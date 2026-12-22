-- The customer import handles customer batches only: a contact or project file can never be applied as customers.
CREATE OR REPLACE FUNCTION public.crm_import_apply(p_batch_id uuid, p_decisions jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := auth.uid(); d jsonb; r public.crm_import_rows; res jsonb := '[]'::jsonb;
  v_no text; v_bid text; v_org uuid; v_unit uuid; v_created boolean; v_outcome text; v_err text;
  v_owner uuid; v_unit_name text; v_org_name text; n_org int := 0; n_unit int := 0;
BEGIN
  IF me IS NULL OR NOT public.has_role(me, 'admin') THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(p_decisions) IS DISTINCT FROM 'array' OR jsonb_array_length(p_decisions) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'IMPORT_BATCH_SIZE' USING ERRCODE = '22023'; END IF;
  PERFORM 1 FROM public.crm_import_batches WHERE id = p_batch_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'IMPORT_BATCH_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF (SELECT batch_kind FROM public.crm_import_batches WHERE id = p_batch_id) <> 'customers' THEN RAISE EXCEPTION 'IMPORT_BATCH_KIND' USING ERRCODE = '22023'; END IF;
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
END $function$;

CREATE OR REPLACE FUNCTION public.crm_import_batch_start(p_file_name text, p_file_hash text, p_rows jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := auth.uid(); b uuid; n int;
BEGIN
  IF me IS NULL OR NOT public.has_role(me, 'admin') THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE = '42501'; END IF;
  IF coalesce(p_file_hash, '') !~ '^[0-9a-f]{64}$' OR length(btrim(coalesce(p_file_name, ''))) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'IMPORT_FILE_INVALID' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('crm-import-file:' || p_file_hash, 0));
  SELECT id INTO b FROM public.crm_import_batches WHERE source_system = 'Severa' AND file_hash = p_file_hash;
  IF b IS NOT NULL THEN
    IF (SELECT batch_kind FROM public.crm_import_batches WHERE id = b) <> 'customers' THEN RAISE EXCEPTION 'IMPORT_FILE_KIND_MISMATCH' USING ERRCODE = '22023'; END IF;
    RETURN jsonb_build_object('batch_id', b, 'reused', true);
  END IF;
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
END $function$;
