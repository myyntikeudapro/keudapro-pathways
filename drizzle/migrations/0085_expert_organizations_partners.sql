-- Organisations: country and foreign registration id, so a foreign organisation needs no Finnish business ID.
ALTER TABLE public.crm_organizations ADD COLUMN country_code text NOT NULL DEFAULT 'FI';
ALTER TABLE public.crm_organizations ADD COLUMN foreign_registration_id text;
ALTER TABLE public.crm_organizations ADD CONSTRAINT crm_organizations_country_check CHECK (country_code ~ '^[A-Z]{2}$');
ALTER TABLE public.crm_organizations ADD CONSTRAINT crm_organizations_foreign_check CHECK (foreign_registration_id IS NULL OR (country_code <> 'FI' AND business_id IS NULL AND length(btrim(foreign_registration_id)) BETWEEN 2 AND 60));
ALTER TABLE public.crm_organizations ADD CONSTRAINT crm_organizations_fi_business_id_check CHECK (business_id IS NULL OR country_code = 'FI');
CREATE UNIQUE INDEX crm_organizations_foreign_idx ON public.crm_organizations (country_code, lower(foreign_registration_id)) WHERE foreign_registration_id IS NOT NULL;
COMMENT ON COLUMN public.crm_organizations.foreign_registration_id IS 'Registration number of a non-Finnish organisation in its own country; never a Finnish business ID.';

CREATE TABLE public.exp_org_partners (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id uuid NOT NULL UNIQUE REFERENCES public.crm_organizations(id),
 relations text[] NOT NULL DEFAULT '{}' CHECK (relations <@ ARRAY['kumppani','alihankkija']),
 own_entity boolean NOT NULL DEFAULT false,
 state text NOT NULL DEFAULT 'ehdolla' CHECK (state IN ('ehdolla','aktiivinen','tauolla','päättynyt')),
 valid_from date, valid_to date,
 service_areas text[] NOT NULL DEFAULT '{}',
 note text CHECK (note IS NULL OR length(note) <= 2000),
 created_by uuid, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (valid_to IS NULL OR valid_from IS NULL OR valid_to >= valid_from)
);
COMMENT ON TABLE public.exp_org_partners IS 'Partner profile of an organisation in the shared register (crm_organizations). Customer status is derived from orders and a procurement role belongs to one procurement, so neither is stored here.';

CREATE TABLE public.exp_org_agreements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id uuid NOT NULL REFERENCES public.crm_organizations(id),
 kind text NOT NULL CHECK (kind IN ('puitesopimus','alihankintasopimus','yhteistyösopimus','salassapitosopimus','muu')),
 title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
 contract_ref text, own_entity_id uuid REFERENCES public.crm_organizations(id),
 valid_from date, valid_to date, note text,
 created_by uuid, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (valid_to IS NULL OR valid_from IS NULL OR valid_to >= valid_from)
);
CREATE INDEX exp_org_agreements_org_idx ON public.exp_org_agreements (organization_id);
CREATE INDEX exp_org_agreements_own_idx ON public.exp_org_agreements (own_entity_id);

CREATE TABLE public.exp_org_references (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id uuid NOT NULL REFERENCES public.crm_organizations(id),
 title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
 customer_name text, started_on date, ended_on date, description text, proof text,
 state text NOT NULL DEFAULT 'ilmoitettu' CHECK (state IN ('ilmoitettu','varmennettu','hylätty')),
 verified_by uuid, verified_at timestamptz, verify_note text,
 created_by uuid, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (ended_on IS NULL OR started_on IS NULL OR ended_on >= started_on),
 CHECK (state = 'ilmoitettu' OR (verified_by IS NOT NULL AND verify_note IS NOT NULL))
);
CREATE INDEX exp_org_references_org_idx ON public.exp_org_references (organization_id);

CREATE TABLE public.exp_org_commercial_terms (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id uuid NOT NULL REFERENCES public.crm_organizations(id),
 day_rate numeric CHECK (day_rate IS NULL OR day_rate >= 0), hour_rate numeric CHECK (hour_rate IS NULL OR hour_rate >= 0),
 contract_ref text, valid_from date, valid_to date, note text CHECK (note IS NULL OR length(note) <= 2000),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX exp_org_commercial_org_idx ON public.exp_org_commercial_terms (organization_id);

CREATE TABLE public.exp_expert_affiliations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 expert_id uuid NOT NULL REFERENCES public.exp_experts(id) ON DELETE CASCADE,
 organization_id uuid NOT NULL REFERENCES public.crm_organizations(id),
 kind text NOT NULL CHECK (kind IN ('työsuhde','yrittäjä','alihankinta','muu')),
 title text, valid_from date, valid_to date,
 invoices boolean NOT NULL DEFAULT false,
 authority text NOT NULL DEFAULT 'ei' CHECK (authority IN ('ei','tiedot','sitoumukset')),
 confirmed_at timestamptz, confirmed_by uuid, confirm_note text,
 note text CHECK (note IS NULL OR length(note) <= 1000),
 created_by uuid, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (valid_to IS NULL OR valid_from IS NULL OR valid_to >= valid_from),
 CHECK ((confirmed_at IS NULL) = (confirmed_by IS NULL) AND (confirmed_at IS NULL OR confirm_note IS NOT NULL)),
 CHECK (authority = 'ei' OR confirmed_at IS NOT NULL)
);
CREATE INDEX exp_expert_affiliations_expert_idx ON public.exp_expert_affiliations (expert_id);
CREATE INDEX exp_expert_affiliations_org_idx ON public.exp_expert_affiliations (organization_id);
COMMENT ON TABLE public.exp_expert_affiliations IS 'Time-limited relationship between a person in the expert register and an organisation. Entered and confirmed by staff only; never inferred from an email address. authority records a confirmed mandate and grants no access by itself.';

ALTER TABLE public.exp_assignments ADD COLUMN performing_org_id uuid REFERENCES public.crm_organizations(id);
ALTER TABLE public.exp_assignments ADD COLUMN billing_org_id uuid REFERENCES public.crm_organizations(id);
CREATE INDEX exp_assignments_performing_org_idx ON public.exp_assignments (performing_org_id);
CREATE INDEX exp_assignments_billing_org_idx ON public.exp_assignments (billing_org_id);

REVOKE ALL ON public.exp_org_partners, public.exp_org_agreements, public.exp_org_references, public.exp_org_commercial_terms, public.exp_expert_affiliations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.exp_org_partners, public.exp_org_agreements, public.exp_org_references, public.exp_expert_affiliations TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.exp_org_commercial_terms TO authenticated;
GRANT ALL ON public.exp_org_partners, public.exp_org_agreements, public.exp_org_references, public.exp_org_commercial_terms, public.exp_expert_affiliations TO service_role;
ALTER TABLE public.exp_org_partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exp_org_agreements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exp_org_references ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exp_org_commercial_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exp_expert_affiliations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff read org partners" ON public.exp_org_partners FOR SELECT TO authenticated USING ((select public.is_editor_or_admin((select auth.uid()))));
CREATE POLICY "staff read org agreements" ON public.exp_org_agreements FOR SELECT TO authenticated USING ((select public.is_editor_or_admin((select auth.uid()))));
CREATE POLICY "staff read org references" ON public.exp_org_references FOR SELECT TO authenticated USING ((select public.is_editor_or_admin((select auth.uid()))));
CREATE POLICY "staff read expert affiliations" ON public.exp_expert_affiliations FOR SELECT TO authenticated USING ((select public.is_editor_or_admin((select auth.uid()))));
CREATE POLICY "admin org commercial terms" ON public.exp_org_commercial_terms FOR ALL TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE TRIGGER audit_exp_org_partners AFTER INSERT OR UPDATE OR DELETE ON public.exp_org_partners FOR EACH ROW EXECUTE FUNCTION public.crm_audit_row();
CREATE TRIGGER audit_exp_org_agreements AFTER INSERT OR UPDATE OR DELETE ON public.exp_org_agreements FOR EACH ROW EXECUTE FUNCTION public.crm_audit_row();
CREATE TRIGGER audit_exp_org_references AFTER INSERT OR UPDATE OR DELETE ON public.exp_org_references FOR EACH ROW EXECUTE FUNCTION public.crm_audit_row();
CREATE TRIGGER audit_exp_org_commercial AFTER INSERT OR UPDATE OR DELETE ON public.exp_org_commercial_terms FOR EACH ROW EXECUTE FUNCTION public.crm_audit_row();
CREATE TRIGGER audit_exp_expert_affiliations AFTER INSERT OR UPDATE OR DELETE ON public.exp_expert_affiliations FOR EACH ROW EXECUTE FUNCTION public.crm_audit_row();

CREATE FUNCTION public.exp_day(p jsonb, k text) RETURNS date LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE v text := nullif(trim(coalesce(p->>k,'')),'');
BEGIN IF v IS NULL THEN RETURN NULL; END IF; IF v !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'EXP_INVALID'; END IF; RETURN v::date; END $$;

-- Partner profile; with no organization_id it first finds or creates the organisation in the shared register.
CREATE FUNCTION public.exp_org_partner_save(p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE org uuid := nullif(p->>'organization_id','')::uuid; existing boolean := true; nm text; bid text; cc text; fid text; rel text[]; areas text[]; own boolean; cur public.exp_org_partners; st text; d1 date; d2 date;
BEGIN
 PERFORM public.exp_staff_only();
 IF org IS NULL THEN
  nm := public.exp_text(p,'name',200); cc := upper(coalesce(public.exp_text(p,'country_code',2),'FI'));
  IF nm IS NULL OR cc !~ '^[A-Z]{2}$' THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
  IF cc = 'FI' THEN
   bid := public.crm_normalize_business_id(p->>'business_id');
   IF bid IS NULL THEN RAISE EXCEPTION 'INVALID_BUSINESS_ID' USING ERRCODE = '22023'; END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended('crm-business-id:' || bid, 0));
   SELECT id INTO org FROM public.crm_organizations WHERE business_id = bid;
   IF org IS NULL THEN existing := false; INSERT INTO public.crm_organizations(name, business_id) VALUES (nm, bid) RETURNING id INTO org; END IF;
  ELSE
   fid := public.exp_text(p,'foreign_registration_id',60);
   PERFORM pg_advisory_xact_lock(hashtextextended('crm-foreign-org:' || cc, 0));
   SELECT id INTO org FROM public.crm_organizations WHERE country_code = cc AND ((fid IS NOT NULL AND lower(foreign_registration_id) = lower(fid)) OR (fid IS NULL AND foreign_registration_id IS NULL AND lower(name) = lower(nm))) LIMIT 1;
   IF org IS NULL THEN existing := false; INSERT INTO public.crm_organizations(name, country_code, foreign_registration_id) VALUES (nm, cc, fid) RETURNING id INTO org; END IF;
  END IF;
 ELSIF NOT EXISTS(SELECT 1 FROM public.crm_organizations WHERE id = org) THEN RAISE EXCEPTION 'EXP_NOT_FOUND';
 END IF;
 SELECT * INTO cur FROM public.exp_org_partners WHERE organization_id = org FOR UPDATE;
 rel := CASE WHEN p ? 'relations' THEN ARRAY(SELECT DISTINCT jsonb_array_elements_text(p->'relations')) ELSE coalesce(cur.relations, '{}') END;
 areas := CASE WHEN p ? 'service_areas' THEN ARRAY(SELECT DISTINCT btrim(x) FROM jsonb_array_elements_text(p->'service_areas') x WHERE btrim(x) <> '') ELSE coalesce(cur.service_areas, '{}') END;
 own := coalesce((p->>'own_entity')::boolean, cur.own_entity, false);
 st := coalesce(public.exp_text(p,'state',20), cur.state, 'ehdolla'); d1 := CASE WHEN p ? 'valid_from' THEN public.exp_day(p,'valid_from') ELSE cur.valid_from END; d2 := CASE WHEN p ? 'valid_to' THEN public.exp_day(p,'valid_to') ELSE cur.valid_to END;
 IF NOT rel <@ ARRAY['kumppani','alihankkija'] OR st NOT IN ('ehdolla','aktiivinen','tauolla','päättynyt') OR coalesce(array_length(areas,1),0) > 30 OR EXISTS(SELECT 1 FROM unnest(areas) a WHERE length(a) > 80) OR (d1 IS NOT NULL AND d2 IS NOT NULL AND d2 < d1) THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF own IS DISTINCT FROM coalesce(cur.own_entity, false) AND NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'EXP_ADMIN_ONLY' USING ERRCODE = '42501'; END IF;
 IF cur.id IS NULL THEN
  INSERT INTO public.exp_org_partners(organization_id, relations, own_entity, state, valid_from, valid_to, service_areas, note, created_by) VALUES (org, rel, own, st, d1, d2, areas, public.exp_text(p,'note',2000), auth.uid());
 ELSE
  UPDATE public.exp_org_partners SET relations = rel, own_entity = own, state = st, valid_from = d1, valid_to = d2, service_areas = areas, note = CASE WHEN p ? 'note' THEN public.exp_text(p,'note',2000) ELSE note END, updated_at = now() WHERE id = cur.id;
 END IF;
 RETURN jsonb_build_object('id', org, 'existing', existing);
END $$;

CREATE FUNCTION public.exp_org_agreement_save(p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE rid uuid := nullif(p->>'id','')::uuid; org uuid := nullif(p->>'organization_id','')::uuid; own uuid := nullif(p->>'own_entity_id','')::uuid; kd text := public.exp_text(p,'kind',40); tt text := public.exp_text(p,'title',200); d1 date := public.exp_day(p,'valid_from'); d2 date := public.exp_day(p,'valid_to');
BEGIN
 PERFORM public.exp_staff_only();
 IF tt IS NULL OR kd IS NULL OR kd NOT IN ('puitesopimus','alihankintasopimus','yhteistyösopimus','salassapitosopimus','muu') OR (d1 IS NOT NULL AND d2 IS NOT NULL AND d2 < d1) THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF own IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.exp_org_partners WHERE organization_id = own AND own_entity) THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF rid IS NULL THEN
  IF NOT EXISTS(SELECT 1 FROM public.exp_org_partners WHERE organization_id = org) THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
  INSERT INTO public.exp_org_agreements(organization_id, kind, title, contract_ref, own_entity_id, valid_from, valid_to, note, created_by) VALUES (org, kd, tt, public.exp_text(p,'contract_ref',200), own, d1, d2, public.exp_text(p,'note',2000), auth.uid()) RETURNING id INTO rid;
 ELSE
  UPDATE public.exp_org_agreements SET kind = kd, title = tt, contract_ref = public.exp_text(p,'contract_ref',200), own_entity_id = own, valid_from = d1, valid_to = d2, note = public.exp_text(p,'note',2000), updated_at = now() WHERE id = rid;
  IF NOT FOUND THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
 END IF;
 RETURN rid;
END $$;
CREATE FUNCTION public.exp_org_agreement_remove(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public.exp_staff_only(); DELETE FROM public.exp_org_agreements WHERE id = p_id; IF NOT FOUND THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF; END $$;

-- A reference starts as reported; any edit returns it to reported, and only staff verification with a note changes that.
CREATE FUNCTION public.exp_org_reference_save(p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE rid uuid := nullif(p->>'id','')::uuid; org uuid := nullif(p->>'organization_id','')::uuid; tt text := public.exp_text(p,'title',200); d1 date := public.exp_day(p,'started_on'); d2 date := public.exp_day(p,'ended_on');
BEGIN
 PERFORM public.exp_staff_only();
 IF tt IS NULL OR (d1 IS NOT NULL AND d2 IS NOT NULL AND d2 < d1) THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF rid IS NULL THEN
  IF NOT EXISTS(SELECT 1 FROM public.exp_org_partners WHERE organization_id = org) THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
  INSERT INTO public.exp_org_references(organization_id, title, customer_name, started_on, ended_on, description, proof, created_by) VALUES (org, tt, public.exp_text(p,'customer_name',200), d1, d2, public.exp_text(p,'description',2000), public.exp_text(p,'proof',1000), auth.uid()) RETURNING id INTO rid;
 ELSE
  UPDATE public.exp_org_references SET title = tt, customer_name = public.exp_text(p,'customer_name',200), started_on = d1, ended_on = d2, description = public.exp_text(p,'description',2000), proof = public.exp_text(p,'proof',1000), state = 'ilmoitettu', verified_by = NULL, verified_at = NULL, verify_note = NULL, updated_at = now() WHERE id = rid;
  IF NOT FOUND THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
 END IF;
 RETURN rid;
END $$;
CREATE FUNCTION public.exp_org_reference_verify(p_id uuid, p_state text, p_note text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE nt text := nullif(btrim(coalesce(p_note,'')),'');
BEGIN
 PERFORM public.exp_staff_only();
 IF p_state NOT IN ('ilmoitettu','varmennettu','hylätty') OR length(coalesce(nt,'')) > 1000 THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF p_state <> 'ilmoitettu' AND nt IS NULL THEN RAISE EXCEPTION 'EXP_REASON_REQUIRED'; END IF;
 UPDATE public.exp_org_references SET state = p_state, verified_by = CASE WHEN p_state = 'ilmoitettu' THEN NULL ELSE auth.uid() END, verified_at = CASE WHEN p_state = 'ilmoitettu' THEN NULL ELSE now() END, verify_note = CASE WHEN p_state = 'ilmoitettu' THEN NULL ELSE nt END, updated_at = now() WHERE id = p_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
END $$;
CREATE FUNCTION public.exp_org_reference_remove(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public.exp_staff_only(); DELETE FROM public.exp_org_references WHERE id = p_id; IF NOT FOUND THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF; END $$;

-- Affiliation: a change to what was confirmed clears the confirmation; a mandate needs a confirmed relationship.
CREATE FUNCTION public.exp_affiliation_save(p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE rid uuid := nullif(p->>'id','')::uuid; ex uuid := nullif(p->>'expert_id','')::uuid; org uuid := nullif(p->>'organization_id','')::uuid; kd text := public.exp_text(p,'kind',20); d1 date := public.exp_day(p,'valid_from'); d2 date := public.exp_day(p,'valid_to'); inv boolean := coalesce((p->>'invoices')::boolean, false); cur public.exp_expert_affiliations; same boolean;
BEGIN
 PERFORM public.exp_staff_only();
 IF kd IS NULL OR kd NOT IN ('työsuhde','yrittäjä','alihankinta','muu') OR (d1 IS NOT NULL AND d2 IS NOT NULL AND d2 < d1) THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF rid IS NULL THEN
  IF NOT EXISTS(SELECT 1 FROM public.exp_experts WHERE id = ex) OR NOT EXISTS(SELECT 1 FROM public.crm_organizations WHERE id = org) THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
  INSERT INTO public.exp_expert_affiliations(expert_id, organization_id, kind, title, valid_from, valid_to, invoices, note, created_by) VALUES (ex, org, kd, public.exp_text(p,'title',160), d1, d2, inv, public.exp_text(p,'note',1000), auth.uid()) RETURNING id INTO rid;
 ELSE
  SELECT * INTO cur FROM public.exp_expert_affiliations WHERE id = rid FOR UPDATE;
  IF cur.id IS NULL THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
  -- The person and the organisation of a relationship never change: end it and add a new one, so history stays.
  IF (ex IS NOT NULL AND ex <> cur.expert_id) OR (org IS NOT NULL AND org <> cur.organization_id) THEN RAISE EXCEPTION 'EXP_AFFILIATION_FIXED'; END IF;
  same := kd = cur.kind AND d1 IS NOT DISTINCT FROM cur.valid_from AND inv = cur.invoices;
  UPDATE public.exp_expert_affiliations SET kind = kd, title = public.exp_text(p,'title',160), valid_from = d1, valid_to = d2, invoices = inv, note = public.exp_text(p,'note',1000),
   confirmed_at = CASE WHEN same THEN confirmed_at END, confirmed_by = CASE WHEN same THEN confirmed_by END, confirm_note = CASE WHEN same THEN confirm_note END, authority = CASE WHEN same THEN authority ELSE 'ei' END, updated_at = now() WHERE id = rid;
 END IF;
 RETURN rid;
END $$;
CREATE FUNCTION public.exp_affiliation_confirm(p_id uuid, p_confirmed boolean, p_authority text, p_note text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE nt text := nullif(btrim(coalesce(p_note,'')),''); au text := coalesce(p_authority,'ei');
BEGIN
 PERFORM public.exp_staff_only();
 IF au NOT IN ('ei','tiedot','sitoumukset') OR length(coalesce(nt,'')) > 1000 THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF p_confirmed AND nt IS NULL THEN RAISE EXCEPTION 'EXP_REASON_REQUIRED'; END IF;
 IF au <> 'ei' AND (NOT p_confirmed OR NOT public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'EXP_ADMIN_ONLY' USING ERRCODE = '42501'; END IF;
 UPDATE public.exp_expert_affiliations SET confirmed_at = CASE WHEN p_confirmed THEN now() END, confirmed_by = CASE WHEN p_confirmed THEN auth.uid() END, confirm_note = CASE WHEN p_confirmed THEN nt END, authority = CASE WHEN p_confirmed THEN au ELSE 'ei' END, updated_at = now() WHERE id = p_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
END $$;
CREATE FUNCTION public.exp_affiliation_remove(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cur public.exp_expert_affiliations;
BEGIN
 PERFORM public.exp_staff_only();
 SELECT * INTO cur FROM public.exp_expert_affiliations WHERE id = p_id FOR UPDATE;
 IF cur.id IS NULL THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
 -- A confirmed or used relationship is history: it is ended with a date, not deleted.
 IF cur.confirmed_at IS NOT NULL OR EXISTS(SELECT 1 FROM public.exp_assignments a WHERE a.expert_id = cur.expert_id AND (a.performing_org_id = cur.organization_id OR a.billing_org_id = cur.organization_id)) THEN RAISE EXCEPTION 'EXP_AFFILIATION_IN_USE'; END IF;
 DELETE FROM public.exp_expert_affiliations WHERE id = p_id;
END $$;

-- Performing and billing organisation of one assignment: only a confirmed relationship valid on the day counts.
CREATE FUNCTION public.exp_assignment_set_orgs(p_id uuid, p_performing uuid, p_billing uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a public.exp_assignments; day date;
BEGIN
 PERFORM public.exp_staff_only();
 SELECT * INTO a FROM public.exp_assignments WHERE id = p_id FOR UPDATE;
 IF a.id IS NULL THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
 SELECT (s.starts_at AT TIME ZONE 'Europe/Helsinki')::date INTO day FROM public.prod_sessions s WHERE s.id = a.session_id;
 IF p_billing IS NOT NULL AND p_performing IS NULL THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF p_performing IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.exp_expert_affiliations f WHERE f.expert_id = a.expert_id AND f.organization_id = p_performing AND f.confirmed_at IS NOT NULL AND (f.valid_from IS NULL OR f.valid_from <= day) AND (f.valid_to IS NULL OR f.valid_to >= day)) THEN RAISE EXCEPTION 'EXP_AFFILIATION_REQUIRED'; END IF;
 IF p_billing IS NOT NULL AND p_billing <> p_performing AND NOT EXISTS(SELECT 1 FROM public.exp_expert_affiliations f WHERE f.expert_id = a.expert_id AND f.organization_id = p_billing AND f.invoices AND f.confirmed_at IS NOT NULL AND (f.valid_from IS NULL OR f.valid_from <= day) AND (f.valid_to IS NULL OR f.valid_to >= day)) THEN RAISE EXCEPTION 'EXP_AFFILIATION_REQUIRED'; END IF;
 UPDATE public.exp_assignments SET performing_org_id = p_performing, billing_org_id = p_billing, updated_at = now() WHERE id = p_id;
END $$;

-- The portal sees only the signed-in person's own relationships, read-only, without staff notes.
CREATE FUNCTION public.exp_portal_affiliations(p_expert uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('organization', o.name, 'kind', f.kind, 'title', f.title, 'valid_from', f.valid_from, 'valid_to', f.valid_to, 'invoices', f.invoices, 'authority', f.authority, 'confirmed', f.confirmed_at IS NOT NULL) ORDER BY f.valid_from DESC NULLS LAST, o.name), '[]'::jsonb)
 FROM public.exp_expert_affiliations f JOIN public.crm_organizations o ON o.id = f.organization_id WHERE f.expert_id = p_expert $$;

REVOKE ALL ON FUNCTION public.exp_day(jsonb,text), public.exp_portal_affiliations(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.exp_org_partner_save(jsonb), public.exp_org_agreement_save(jsonb), public.exp_org_agreement_remove(uuid), public.exp_org_reference_save(jsonb), public.exp_org_reference_verify(uuid,text,text), public.exp_org_reference_remove(uuid), public.exp_affiliation_save(jsonb), public.exp_affiliation_confirm(uuid,boolean,text,text), public.exp_affiliation_remove(uuid), public.exp_assignment_set_orgs(uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.exp_org_partner_save(jsonb), public.exp_org_agreement_save(jsonb), public.exp_org_agreement_remove(uuid), public.exp_org_reference_save(jsonb), public.exp_org_reference_verify(uuid,text,text), public.exp_org_reference_remove(uuid), public.exp_affiliation_save(jsonb), public.exp_affiliation_confirm(uuid,boolean,text,text), public.exp_affiliation_remove(uuid), public.exp_assignment_set_orgs(uuid,uuid,uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.exp_portal_me()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE e public.exp_experts; u_email text; u_confirmed boolean;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'EXP_AUTH_REQUIRED' USING ERRCODE = '42501'; END IF;
 SELECT email, email_confirmed_at IS NOT NULL INTO u_email, u_confirmed FROM auth.users WHERE id = auth.uid();
 e := public.exp_portal_row();
 RETURN jsonb_build_object(
  'account', jsonb_build_object('email', u_email, 'confirmed', coalesce(u_confirmed, false), 'staff', EXISTS(SELECT 1 FROM public.user_roles WHERE user_id = auth.uid())),
  'profile', CASE WHEN e.id IS NULL THEN NULL ELSE jsonb_build_object('id', e.id, 'name', e.name, 'email', e.email, 'phone', e.phone, 'region', e.region, 'kind', e.kind, 'organization', e.organization,
    'status', e.status, 'review_state', e.review_state, 'review_note', e.review_note, 'submitted_at', e.submitted_at, 'consent_at', e.consent_at,
    'specialties', e.specialties, 'qualifications', e.qualifications, 'experience', e.experience, 'industries', e.industries, 'audiences', e.audiences, 'industry_tags', to_jsonb(e.industry_tags),
    'delivery_modes', to_jsonb(e.delivery_modes), 'languages', to_jsonb(e.languages), 'capacity_note', e.capacity_note, 'open_to_work', e.open_to_work,
    'verified_at', e.verified_at, 'recheck_fields', to_jsonb(e.recheck_fields), 'profile_confirmed_at', e.profile_confirmed_at) END,
  'skills', coalesce((SELECT jsonb_agg(jsonb_build_object('skill_id', s.skill_id, 'level', s.level)) FROM public.exp_expert_skills s WHERE s.expert_id = e.id), '[]'::jsonb),
  'industry_list', coalesce((SELECT jsonb_agg(i.name ORDER BY i.name) FROM public.exp_industries i), '[]'::jsonb),
  'evidence', public.exp_portal_evidence(e.id),
  'requirement_list', coalesce((SELECT jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'category', t.category) ORDER BY t.name) FROM public.exp_req_templates t WHERE t.archived_at IS NULL AND t.category <> 'asiakashyväksyntä'), '[]'::jsonb),
  'approvals', public.exp_portal_approvals(e.id),
  'affiliations', public.exp_portal_affiliations(e.id),
  'skill_list', coalesce((SELECT jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name) ORDER BY k.name) FROM public.exp_skills k), '[]'::jsonb),
  'availability', coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'starts_at', a.starts_at, 'ends_at', a.ends_at, 'note', a.note) ORDER BY a.starts_at) FROM public.exp_availability a WHERE a.expert_id = e.id AND a.ends_at > now()), '[]'::jsonb));
END $function$;