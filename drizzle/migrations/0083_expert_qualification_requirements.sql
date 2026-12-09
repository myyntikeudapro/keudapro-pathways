-- ===== Industries (selection list) =====
CREATE TABLE public.exp_industries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL UNIQUE CHECK (length(trim(name)) BETWEEN 1 AND 80),
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.exp_industries TO authenticated;
GRANT ALL ON public.exp_industries TO service_role;
ALTER TABLE public.exp_industries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff industries" ON public.exp_industries FOR ALL TO authenticated USING ((select public.is_editor_or_admin((select auth.uid())))) WITH CHECK ((select public.is_editor_or_admin((select auth.uid()))));
INSERT INTO public.exp_industries(name) VALUES ('Teollisuus'),('Logistiikka'),('Maanrakennus'),('Luonnonvara-ala'),('Sote') ON CONFLICT (name) DO NOTHING;

ALTER TABLE public.exp_experts ADD COLUMN industry_tags text[] NOT NULL DEFAULT '{}';
COMMENT ON COLUMN public.exp_experts.industry_tags IS 'Industries chosen from exp_industries. The free-text industries column stays as the description.';

CREATE OR REPLACE FUNCTION public.exp_industry_list(p jsonb, cur text[]) RETURNS text[] LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE v text[];
BEGIN
 IF p->'industry_tags' IS NULL OR jsonb_typeof(p->'industry_tags') <> 'array' THEN RETURN cur; END IF;
 SELECT coalesce(array_agg(DISTINCT x ORDER BY x), '{}') INTO v FROM jsonb_array_elements_text(p->'industry_tags') x;
 IF cardinality(v) > 40 OR EXISTS(SELECT 1 FROM unnest(v) x WHERE NOT (x = ANY(coalesce(cur,'{}'))) AND NOT EXISTS(SELECT 1 FROM public.exp_industries i WHERE i.name = x)) THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.exp_industry_list(jsonb,text[]) FROM PUBLIC, anon, authenticated;

-- ===== Requirement library, service cards, versions, contracts =====
CREATE TABLE public.exp_req_templates (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 category text NOT NULL CHECK (category IN ('tutkinto','työkokemus','sertifikaatti','menetelmäosaaminen','kohderyhmäkokemus','kielitaito','asiakashyväksyntä','muu')),
 name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 200),
 description text,
 rule jsonb NOT NULL DEFAULT '{"check":"näyttö"}',
 archived_at timestamptz,
 created_by uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX exp_req_templates_name_key ON public.exp_req_templates (lower(name)) WHERE archived_at IS NULL;

CREATE TABLE public.exp_service_cards (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 200),
 description text,
 product_id uuid REFERENCES public.cat_products(id) ON DELETE SET NULL,
 template_key text REFERENCES public.prod_templates(key),
 archived_at timestamptz,
 created_by uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.exp_card_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 card_id uuid NOT NULL REFERENCES public.exp_service_cards(id) ON DELETE CASCADE,
 version integer NOT NULL,
 state text NOT NULL DEFAULT 'luonnos' CHECK (state IN ('luonnos','voimassa','korvattu')),
 roles text[] NOT NULL DEFAULT ARRAY['asiantuntija'],
 valid_from date,
 valid_to date,
 source_note text,
 published_by uuid,
 published_at timestamptz,
 created_by uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (card_id, version)
);
CREATE UNIQUE INDEX exp_card_versions_current_key ON public.exp_card_versions (card_id) WHERE state = 'voimassa';
CREATE UNIQUE INDEX exp_card_versions_draft_key ON public.exp_card_versions (card_id) WHERE state = 'luonnos';

CREATE TABLE public.exp_contracts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 card_id uuid NOT NULL REFERENCES public.exp_service_cards(id) ON DELETE CASCADE,
 name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 200),
 customer_name text NOT NULL CHECK (length(trim(customer_name)) BETWEEN 1 AND 200),
 organization_id uuid REFERENCES public.crm_organizations(id) ON DELETE SET NULL,
 contract_ref text,
 valid_from date,
 valid_to date,
 note text,
 archived_at timestamptz,
 created_by uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX exp_contracts_card_idx ON public.exp_contracts (card_id);

CREATE TABLE public.exp_requirements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 version_id uuid NOT NULL REFERENCES public.exp_card_versions(id) ON DELETE CASCADE,
 contract_id uuid REFERENCES public.exp_contracts(id) ON DELETE CASCADE,
 overrides_id uuid REFERENCES public.exp_requirements(id) ON DELETE CASCADE,
 waived boolean NOT NULL DEFAULT false,
 template_id uuid NOT NULL REFERENCES public.exp_req_templates(id),
 name text NOT NULL,
 category text NOT NULL,
 role text,
 mandatory boolean NOT NULL DEFAULT true,
 rule jsonb NOT NULL,
 detail text,
 open_interpretation text,
 sort integer NOT NULL DEFAULT 0,
 origin_id uuid,
 created_by uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (overrides_id IS NULL OR contract_id IS NOT NULL),
 CHECK (NOT waived OR overrides_id IS NOT NULL)
);
CREATE INDEX exp_requirements_version_idx ON public.exp_requirements (version_id);
CREATE UNIQUE INDEX exp_requirements_override_key ON public.exp_requirements (contract_id, overrides_id) WHERE overrides_id IS NOT NULL;

-- ===== Evidence, human judgments, approval register =====
CREATE TABLE public.exp_evidence (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 expert_id uuid NOT NULL REFERENCES public.exp_experts(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK (kind IN ('tutkinto','työkokemus','sertifikaatti','menetelmäosaaminen','kohderyhmäkokemus','kielitaito','muu')),
 title text NOT NULL,
 issuer text,
 detail text,
 level integer CHECK (level BETWEEN 1 AND 6),
 started_on date,
 ended_on date,
 issued_on date,
 valid_until date,
 template_ids uuid[] NOT NULL DEFAULT '{}',
 file_path text,
 file_name text,
 source text NOT NULL CHECK (source IN ('asiantuntija','henkilöstö')),
 state text NOT NULL CHECK (state IN ('ilmoitettu','tarkistamaton','varmennettu','hylätty')),
 verified_by uuid,
 verified_at timestamptz,
 verify_note text,
 created_by uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (state <> 'varmennettu' OR (verified_by IS NOT NULL AND verified_at IS NOT NULL))
);
CREATE INDEX exp_evidence_expert_idx ON public.exp_evidence (expert_id);
COMMENT ON COLUMN public.exp_evidence.state IS 'ilmoitettu = self-reported without proof, tarkistamaton = proof delivered but unchecked, varmennettu = verified by KeudaPRO staff, hylätty = could not be verified.';

CREATE TABLE public.exp_judgments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 expert_id uuid NOT NULL REFERENCES public.exp_experts(id) ON DELETE CASCADE,
 requirement_id uuid NOT NULL REFERENCES public.exp_requirements(id) ON DELETE CASCADE,
 decision text NOT NULL CHECK (decision IN ('täyttyy','ei täyty')),
 reason text NOT NULL,
 evidence_ids uuid[] NOT NULL DEFAULT '{}',
 decided_by uuid NOT NULL,
 decided_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (expert_id, requirement_id)
);

CREATE TABLE public.exp_approvals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 expert_id uuid NOT NULL REFERENCES public.exp_experts(id) ON DELETE CASCADE,
 card_id uuid NOT NULL REFERENCES public.exp_service_cards(id),
 version_id uuid NOT NULL REFERENCES public.exp_card_versions(id),
 contract_id uuid REFERENCES public.exp_contracts(id),
 role text NOT NULL,
 party text NOT NULL CHECK (party IN ('keudapro','tilaaja')),
 decision text NOT NULL CHECK (decision IN ('hyväksytty','ehdollinen','hylätty')),
 conditions text,
 approver_name text NOT NULL,
 decided_on date NOT NULL,
 valid_until date,
 document_path text,
 document_name text,
 note text,
 snapshot jsonb,
 recorded_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 revoked_at timestamptz,
 revoked_by uuid,
 revoke_reason text,
 CHECK (decision <> 'ehdollinen' OR conditions IS NOT NULL)
);
CREATE INDEX exp_approvals_expert_idx ON public.exp_approvals (expert_id);
CREATE INDEX exp_approvals_version_idx ON public.exp_approvals (version_id);
COMMENT ON TABLE public.exp_approvals IS 'Approval register. KeudaPRO''s internal decision (party keudapro) and the customer''s decision (party tilaaja) are separate rows; the final state is always computed by exp_final_status, never stored.';
COMMENT ON TABLE public.exp_template_fit IS 'Legacy per-template fit flag used by capacity figures. Service-level qualification lives in exp_service_cards/exp_approvals; exp_fit_guard keeps this flag from bypassing a mandatory customer approval.';

GRANT SELECT ON public.exp_req_templates, public.exp_service_cards, public.exp_card_versions, public.exp_contracts, public.exp_requirements, public.exp_evidence, public.exp_judgments, public.exp_approvals TO authenticated;
GRANT ALL ON public.exp_req_templates, public.exp_service_cards, public.exp_card_versions, public.exp_contracts, public.exp_requirements, public.exp_evidence, public.exp_judgments, public.exp_approvals TO service_role;
ALTER TABLE public.exp_req_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exp_service_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exp_card_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exp_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exp_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exp_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exp_judgments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exp_approvals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff read requirement library" ON public.exp_req_templates FOR SELECT TO authenticated USING ((select public.is_editor_or_admin((select auth.uid()))));
CREATE POLICY "staff read service cards" ON public.exp_service_cards FOR SELECT TO authenticated USING ((select public.is_editor_or_admin((select auth.uid()))));
CREATE POLICY "staff read card versions" ON public.exp_card_versions FOR SELECT TO authenticated USING ((select public.is_editor_or_admin((select auth.uid()))));
CREATE POLICY "staff read contracts" ON public.exp_contracts FOR SELECT TO authenticated USING ((select public.is_editor_or_admin((select auth.uid()))));
CREATE POLICY "staff read requirements" ON public.exp_requirements FOR SELECT TO authenticated USING ((select public.is_editor_or_admin((select auth.uid()))));
CREATE POLICY "staff read evidence" ON public.exp_evidence FOR SELECT TO authenticated USING ((select public.is_editor_or_admin((select auth.uid()))));
CREATE POLICY "staff read judgments" ON public.exp_judgments FOR SELECT TO authenticated USING ((select public.is_editor_or_admin((select auth.uid()))));
CREATE POLICY "staff read approvals" ON public.exp_approvals FOR SELECT TO authenticated USING ((select public.is_editor_or_admin((select auth.uid()))));

CREATE TRIGGER audit_exp_req_templates AFTER INSERT OR UPDATE OR DELETE ON public.exp_req_templates FOR EACH ROW EXECUTE FUNCTION public.crm_audit_row();
CREATE TRIGGER audit_exp_service_cards AFTER INSERT OR UPDATE OR DELETE ON public.exp_service_cards FOR EACH ROW EXECUTE FUNCTION public.crm_audit_row();
CREATE TRIGGER audit_exp_card_versions AFTER INSERT OR UPDATE OR DELETE ON public.exp_card_versions FOR EACH ROW EXECUTE FUNCTION public.crm_audit_row();
CREATE TRIGGER audit_exp_contracts AFTER INSERT OR UPDATE OR DELETE ON public.exp_contracts FOR EACH ROW EXECUTE FUNCTION public.crm_audit_row();
CREATE TRIGGER audit_exp_requirements AFTER INSERT OR UPDATE OR DELETE ON public.exp_requirements FOR EACH ROW EXECUTE FUNCTION public.crm_audit_row();
CREATE TRIGGER audit_exp_evidence AFTER INSERT OR UPDATE OR DELETE ON public.exp_evidence FOR EACH ROW EXECUTE FUNCTION public.crm_audit_row();
CREATE TRIGGER audit_exp_judgments AFTER INSERT OR UPDATE OR DELETE ON public.exp_judgments FOR EACH ROW EXECUTE FUNCTION public.crm_audit_row();
CREATE TRIGGER audit_exp_approvals AFTER INSERT OR UPDATE OR DELETE ON public.exp_approvals FOR EACH ROW EXECUTE FUNCTION public.crm_audit_row();

-- ===== Helpers =====
CREATE OR REPLACE FUNCTION public.exp_staff_only() RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN IF NOT coalesce(public.is_editor_or_admin(auth.uid()), false) THEN RAISE EXCEPTION 'EXP_FORBIDDEN' USING ERRCODE = '42501'; END IF; END $$;

CREATE OR REPLACE FUNCTION public.exp_rule_ok(r jsonb, cat text) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE c text;
BEGIN
 IF r IS NULL OR jsonb_typeof(r) <> 'object' THEN RETURN false; END IF;
 c := coalesce(r->>'check','');
 IF c NOT IN ('näyttö','kesto','voimassa','taso','arvio','hyväksyntä') THEN RETURN false; END IF;
 IF (c = 'hyväksyntä') <> (coalesce(cat,'') = 'asiakashyväksyntä') THEN RETURN false; END IF;
 IF c = 'kesto' AND NOT ((coalesce((r->>'minMonths')::int, 0) BETWEEN 1 AND 600) AND (coalesce((r->>'withinYears')::int, 1) BETWEEN 1 AND 50)) THEN RETURN false; END IF;
 IF c = 'taso' AND NOT (coalesce((r->>'minLevel')::int, 0) BETWEEN 1 AND 6) THEN RETURN false; END IF;
 RETURN true;
EXCEPTION WHEN others THEN RETURN false;
END $$;

CREATE OR REPLACE FUNCTION public.exp_role_list(p jsonb) RETURNS text[] LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE v text[] := public.exp_list(p, 'roles', 10);
BEGIN IF cardinality(v) = 0 THEN RETURN ARRAY['asiantuntija']; END IF; RETURN v; END $$;

CREATE OR REPLACE FUNCTION public.exp_customer_approval_needed(p_version uuid, p_contract uuid, p_role text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT EXISTS(SELECT 1 FROM public.exp_requirements r WHERE r.version_id = p_version AND r.mandatory AND NOT r.waived AND r.rule->>'check' = 'hyväksyntä' AND (r.role IS NULL OR r.role = p_role)
  AND ((r.contract_id IS NULL AND NOT EXISTS(SELECT 1 FROM public.exp_requirements o WHERE o.contract_id = p_contract AND o.overrides_id = r.id)) OR r.contract_id = p_contract)) $$;

CREATE OR REPLACE FUNCTION public.exp_final_status_raw(p_expert uuid, p_version uuid, p_contract uuid, p_role text) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE own text; cust text; needed boolean;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.exp_card_versions WHERE id = p_version AND state = 'voimassa') THEN RETURN 'vaatimusversio ei voimassa'; END IF;
 SELECT a.decision INTO own FROM public.exp_approvals a WHERE a.expert_id = p_expert AND a.version_id = p_version AND a.role = p_role AND a.party = 'keudapro' AND a.revoked_at IS NULL
  AND (a.valid_until IS NULL OR a.valid_until >= current_date) AND (a.contract_id IS NULL OR a.contract_id = p_contract) ORDER BY (a.contract_id IS NOT NULL) DESC, a.decided_on DESC, a.created_at DESC LIMIT 1;
 SELECT a.decision INTO cust FROM public.exp_approvals a WHERE a.expert_id = p_expert AND a.version_id = p_version AND a.role = p_role AND a.party = 'tilaaja' AND a.revoked_at IS NULL
  AND (a.valid_until IS NULL OR a.valid_until >= current_date) AND (a.contract_id IS NULL OR a.contract_id = p_contract) ORDER BY (a.contract_id IS NOT NULL) DESC, a.decided_on DESC, a.created_at DESC LIMIT 1;
 IF own IS NULL THEN RETURN 'ei sisäistä hyväksyntää'; END IF;
 IF own = 'hylätty' THEN RETURN 'sisäisesti hylätty'; END IF;
 needed := public.exp_customer_approval_needed(p_version, p_contract, p_role);
 IF needed AND cust IS NULL THEN RETURN 'odottaa tilaajan hyväksyntää'; END IF;
 IF needed AND cust = 'hylätty' THEN RETURN 'tilaaja hylännyt'; END IF;
 IF own = 'ehdollinen' OR (needed AND cust = 'ehdollinen') THEN RETURN 'hyväksytty ehdoin'; END IF;
 RETURN 'hyväksytty';
END $$;

CREATE OR REPLACE FUNCTION public.exp_final_status(p_expert uuid, p_version uuid, p_contract uuid, p_role text) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public.exp_staff_only(); RETURN public.exp_final_status_raw(p_expert, p_version, p_contract, p_role); END $$;

CREATE OR REPLACE FUNCTION public.exp_fit_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NEW.status = 'hyväksytty' AND EXISTS(
  SELECT 1 FROM public.exp_service_cards c JOIN public.exp_card_versions v ON v.card_id = c.id AND v.state = 'voimassa'
  WHERE c.template_key = NEW.template_key AND c.archived_at IS NULL
   AND NOT EXISTS(SELECT 1 FROM unnest(v.roles) r WHERE public.exp_final_status_raw(NEW.expert_id, v.id, NULL, r) IN ('hyväksytty','hyväksytty ehdoin')
    OR EXISTS(SELECT 1 FROM public.exp_contracts k WHERE k.card_id = c.id AND k.archived_at IS NULL AND public.exp_final_status_raw(NEW.expert_id, v.id, k.id, r) IN ('hyväksytty','hyväksytty ehdoin'))))
 THEN RAISE EXCEPTION 'EXP_FIT_NEEDS_APPROVAL' USING ERRCODE = '42501'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS exp_template_fit_guard ON public.exp_template_fit;
CREATE TRIGGER exp_template_fit_guard BEFORE INSERT OR UPDATE ON public.exp_template_fit FOR EACH ROW EXECUTE FUNCTION public.exp_fit_guard();

CREATE OR REPLACE FUNCTION public.exp_file_listed(p_name text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT EXISTS(SELECT 1 FROM public.exp_evidence WHERE file_path = p_name) OR EXISTS(SELECT 1 FROM public.exp_approvals WHERE document_path = p_name) $$;
CREATE OR REPLACE FUNCTION public.exp_portal_owns_path(p_name text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT coalesce(p_name ~ ('^' || (public.exp_portal_row()).id::text || '/[0-9a-f-]{36}-[A-Za-z0-9._-]{1,120}$'), false) $$;

-- ===== Staff: library, cards, versions, contracts, requirements =====
CREATE OR REPLACE FUNCTION public.exp_req_template_save(p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pid uuid := nullif(p->>'id','')::uuid; cat text := coalesce(p->>'category',''); nm text; r jsonb := coalesce(p->'rule', '{"check":"näyttö"}'::jsonb); result uuid;
BEGIN
 PERFORM public.exp_staff_only();
 nm := public.exp_text(p,'name',200);
 IF nm IS NULL OR cat NOT IN ('tutkinto','työkokemus','sertifikaatti','menetelmäosaaminen','kohderyhmäkokemus','kielitaito','asiakashyväksyntä','muu') OR NOT public.exp_rule_ok(r, cat) THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF pid IS NULL THEN
  INSERT INTO public.exp_req_templates(category, name, description, rule, created_by) VALUES (cat, nm, public.exp_text(p,'description',2000), r, auth.uid()) RETURNING id INTO result;
 ELSE
  IF EXISTS(SELECT 1 FROM public.exp_requirements WHERE template_id = pid) AND cat IS DISTINCT FROM (SELECT category FROM public.exp_req_templates WHERE id = pid) THEN RAISE EXCEPTION 'EXP_TEMPLATE_IN_USE'; END IF;
  UPDATE public.exp_req_templates SET category = cat, name = nm, description = public.exp_text(p,'description',2000), rule = r, updated_at = clock_timestamp() WHERE id = pid RETURNING id INTO result;
  IF result IS NULL THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
 END IF;
 RETURN result;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'EXP_DUPLICATE';
END $$;

CREATE OR REPLACE FUNCTION public.exp_req_template_archive(p_id uuid, p_archived boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 PERFORM public.exp_staff_only();
 UPDATE public.exp_req_templates SET archived_at = CASE WHEN coalesce(p_archived, true) THEN coalesce(archived_at, now()) ELSE NULL END, updated_at = clock_timestamp() WHERE id = p_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'EXP_DUPLICATE';
END $$;

CREATE OR REPLACE FUNCTION public.exp_card_save(p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pid uuid := nullif(p->>'id','')::uuid; nm text; result uuid;
BEGIN
 PERFORM public.exp_staff_only();
 nm := public.exp_text(p,'name',200);
 IF nm IS NULL THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF pid IS NULL THEN
  INSERT INTO public.exp_service_cards(name, description, product_id, template_key, created_by) VALUES (nm, public.exp_text(p,'description',3000), nullif(p->>'product_id','')::uuid, nullif(p->>'template_key',''), auth.uid()) RETURNING id INTO result;
  INSERT INTO public.exp_card_versions(card_id, version, roles, source_note, created_by) VALUES (result, 1, public.exp_role_list(p), public.exp_text(p,'source_note',2000), auth.uid());
 ELSE
  UPDATE public.exp_service_cards SET name = nm, description = public.exp_text(p,'description',3000), product_id = nullif(p->>'product_id','')::uuid, template_key = nullif(p->>'template_key',''),
   archived_at = CASE WHEN coalesce((p->>'archived')::boolean, archived_at IS NOT NULL) THEN coalesce(archived_at, now()) ELSE NULL END, updated_at = clock_timestamp() WHERE id = pid RETURNING id INTO result;
  IF result IS NULL THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
 END IF;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.exp_version_save(p_version uuid, p jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.exp_card_versions; rl text[];
BEGIN
 PERFORM public.exp_staff_only();
 SELECT * INTO v FROM public.exp_card_versions WHERE id = p_version FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
 IF v.state <> 'luonnos' THEN RAISE EXCEPTION 'EXP_VERSION_LOCKED'; END IF;
 rl := public.exp_role_list(p);
 IF EXISTS(SELECT 1 FROM public.exp_requirements r WHERE r.version_id = p_version AND r.role IS NOT NULL AND NOT (r.role = ANY(rl))) THEN RAISE EXCEPTION 'EXP_ROLE_IN_USE'; END IF;
 UPDATE public.exp_card_versions SET roles = rl, source_note = public.exp_text(p,'source_note',2000) WHERE id = p_version;
END $$;

CREATE OR REPLACE FUNCTION public.exp_requirement_save(p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pid uuid := nullif(p->>'id','')::uuid; old public.exp_requirements; v public.exp_card_versions; t public.exp_req_templates; cid uuid := nullif(p->>'contract_id','')::uuid; oid uuid := nullif(p->>'overrides_id','')::uuid;
 tid uuid := nullif(p->>'template_id','')::uuid; rl text := nullif(trim(coalesce(p->>'role','')),''); r jsonb; wv boolean := coalesce((p->>'waived')::boolean, false); result uuid;
BEGIN
 PERFORM public.exp_staff_only();
 IF pid IS NOT NULL THEN
  SELECT * INTO old FROM public.exp_requirements WHERE id = pid;
  IF NOT FOUND THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
  cid := old.contract_id; oid := old.overrides_id; tid := old.template_id;
 END IF;
 SELECT * INTO v FROM public.exp_card_versions WHERE id = coalesce(old.version_id, nullif(p->>'version_id','')::uuid) FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
 IF cid IS NULL AND v.state <> 'luonnos' THEN RAISE EXCEPTION 'EXP_VERSION_LOCKED'; END IF;
 IF cid IS NOT NULL AND (v.state = 'korvattu' OR NOT EXISTS(SELECT 1 FROM public.exp_contracts c WHERE c.id = cid AND c.card_id = v.card_id AND c.archived_at IS NULL)) THEN RAISE EXCEPTION 'EXP_VERSION_LOCKED'; END IF;
 IF oid IS NOT NULL THEN
  IF cid IS NULL THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
  SELECT b.template_id INTO tid FROM public.exp_requirements b WHERE b.id = oid AND b.version_id = v.id AND b.contract_id IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 ELSIF wv THEN RAISE EXCEPTION 'EXP_INVALID';
 END IF;
 SELECT * INTO t FROM public.exp_req_templates WHERE id = tid;
 IF NOT FOUND OR (pid IS NULL AND t.archived_at IS NOT NULL) THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 r := coalesce(p->'rule', t.rule);
 IF NOT public.exp_rule_ok(r, t.category) OR (rl IS NOT NULL AND NOT (rl = ANY(v.roles))) THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF pid IS NULL THEN
  INSERT INTO public.exp_requirements(version_id, contract_id, overrides_id, waived, template_id, name, category, role, mandatory, rule, detail, open_interpretation, sort, created_by)
  VALUES (v.id, cid, oid, wv, t.id, t.name, t.category, rl, coalesce((p->>'mandatory')::boolean, true), r, public.exp_text(p,'detail',2000), public.exp_text(p,'open_interpretation',2000), coalesce((p->>'sort')::int, 0), auth.uid()) RETURNING id INTO result;
 ELSE
  UPDATE public.exp_requirements SET waived = wv, role = rl, mandatory = coalesce((p->>'mandatory')::boolean, mandatory), rule = r, detail = public.exp_text(p,'detail',2000), open_interpretation = public.exp_text(p,'open_interpretation',2000), sort = coalesce((p->>'sort')::int, sort) WHERE id = pid RETURNING id INTO result;
 END IF;
 RETURN result;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'EXP_DUPLICATE';
END $$;

CREATE OR REPLACE FUNCTION public.exp_requirement_remove(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE old public.exp_requirements; v public.exp_card_versions;
BEGIN
 PERFORM public.exp_staff_only();
 SELECT * INTO old FROM public.exp_requirements WHERE id = p_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
 SELECT * INTO v FROM public.exp_card_versions WHERE id = old.version_id FOR UPDATE;
 IF (old.contract_id IS NULL AND v.state <> 'luonnos') OR v.state = 'korvattu' THEN RAISE EXCEPTION 'EXP_VERSION_LOCKED'; END IF;
 DELETE FROM public.exp_requirements WHERE id = p_id;
END $$;

CREATE OR REPLACE FUNCTION public.exp_version_publish(p_version uuid, p_valid_from date) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.exp_card_versions;
BEGIN
 PERFORM public.exp_staff_only();
 SELECT * INTO v FROM public.exp_card_versions WHERE id = p_version FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
 IF v.state <> 'luonnos' THEN RAISE EXCEPTION 'EXP_STATE'; END IF;
 IF p_valid_from IS NULL THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.exp_requirements WHERE version_id = p_version AND contract_id IS NULL) THEN RAISE EXCEPTION 'EXP_EMPTY_CARD'; END IF;
 UPDATE public.exp_card_versions SET state = 'korvattu', valid_to = p_valid_from - 1 WHERE card_id = v.card_id AND state = 'voimassa';
 UPDATE public.exp_card_versions SET state = 'voimassa', valid_from = p_valid_from, published_by = auth.uid(), published_at = now() WHERE id = p_version;
END $$;

CREATE OR REPLACE FUNCTION public.exp_version_draft(p_card uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cur public.exp_card_versions; nv uuid;
BEGIN
 PERFORM public.exp_staff_only();
 PERFORM 1 FROM public.exp_service_cards WHERE id = p_card FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
 SELECT id INTO nv FROM public.exp_card_versions WHERE card_id = p_card AND state = 'luonnos';
 IF FOUND THEN RETURN nv; END IF;
 SELECT * INTO cur FROM public.exp_card_versions WHERE card_id = p_card AND state = 'voimassa';
 IF NOT FOUND THEN RAISE EXCEPTION 'EXP_STATE'; END IF;
 INSERT INTO public.exp_card_versions(card_id, version, roles, source_note, created_by) VALUES (p_card, (SELECT max(version) + 1 FROM public.exp_card_versions WHERE card_id = p_card), cur.roles, cur.source_note, auth.uid()) RETURNING id INTO nv;
 INSERT INTO public.exp_requirements(version_id, template_id, name, category, role, mandatory, rule, detail, open_interpretation, sort, origin_id, created_by)
  SELECT nv, o.template_id, o.name, o.category, o.role, o.mandatory, o.rule, o.detail, o.open_interpretation, o.sort, o.id, auth.uid() FROM public.exp_requirements o WHERE o.version_id = cur.id AND o.contract_id IS NULL;
 INSERT INTO public.exp_requirements(version_id, contract_id, overrides_id, waived, template_id, name, category, role, mandatory, rule, detail, open_interpretation, sort, origin_id, created_by)
  SELECT nv, o.contract_id, (SELECT n.id FROM public.exp_requirements n WHERE n.version_id = nv AND n.origin_id = o.overrides_id), o.waived, o.template_id, o.name, o.category, o.role, o.mandatory, o.rule, o.detail, o.open_interpretation, o.sort, o.id, auth.uid()
  FROM public.exp_requirements o WHERE o.version_id = cur.id AND o.contract_id IS NOT NULL;
 RETURN nv;
END $$;

CREATE OR REPLACE FUNCTION public.exp_contract_save(p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pid uuid := nullif(p->>'id','')::uuid; nm text; cu text; d1 date := nullif(p->>'valid_from','')::date; d2 date := nullif(p->>'valid_to','')::date; result uuid;
BEGIN
 PERFORM public.exp_staff_only();
 nm := public.exp_text(p,'name',200); cu := public.exp_text(p,'customer_name',200);
 IF nm IS NULL OR cu IS NULL OR (d1 IS NOT NULL AND d2 IS NOT NULL AND d2 < d1) THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF pid IS NULL THEN
  IF NOT EXISTS(SELECT 1 FROM public.exp_service_cards WHERE id = nullif(p->>'card_id','')::uuid) THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
  INSERT INTO public.exp_contracts(card_id, name, customer_name, organization_id, contract_ref, valid_from, valid_to, note, created_by)
  VALUES ((p->>'card_id')::uuid, nm, cu, nullif(p->>'organization_id','')::uuid, public.exp_text(p,'contract_ref',200), d1, d2, public.exp_text(p,'note',2000), auth.uid()) RETURNING id INTO result;
 ELSE
  UPDATE public.exp_contracts SET name = nm, customer_name = cu, organization_id = nullif(p->>'organization_id','')::uuid, contract_ref = public.exp_text(p,'contract_ref',200), valid_from = d1, valid_to = d2, note = public.exp_text(p,'note',2000),
   archived_at = CASE WHEN coalesce((p->>'archived')::boolean, archived_at IS NOT NULL) THEN coalesce(archived_at, now()) ELSE NULL END, updated_at = clock_timestamp() WHERE id = pid RETURNING id INTO result;
  IF result IS NULL THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
 END IF;
 RETURN result;
END $$;

-- ===== Evidence =====
CREATE OR REPLACE FUNCTION public.exp_evidence_write(p_expert uuid, p jsonb, p_source text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pid uuid := nullif(p->>'id','')::uuid; old public.exp_evidence; k text := coalesce(p->>'kind',''); ttl text; fp text := nullif(p->>'file_path',''); fn text; tids uuid[]; lv int := nullif(p->>'level','')::int;
 d1 date := nullif(p->>'started_on','')::date; d2 date := nullif(p->>'ended_on','')::date; d3 date := nullif(p->>'issued_on','')::date; d4 date := nullif(p->>'valid_until','')::date; st text; result uuid;
BEGIN
 ttl := public.exp_text(p,'title',300); fn := public.exp_text(p,'file_name',200);
 IF pid IS NOT NULL THEN
  SELECT * INTO old FROM public.exp_evidence WHERE id = pid AND expert_id = p_expert FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
  IF p_source = 'asiantuntija' AND old.state = 'varmennettu' THEN RAISE EXCEPTION 'EXP_EVIDENCE_LOCKED'; END IF;
 ELSIF (SELECT count(*) FROM public.exp_evidence WHERE expert_id = p_expert) >= 100 THEN RAISE EXCEPTION 'EXP_INVALID';
 END IF;
 IF ttl IS NULL OR k NOT IN ('tutkinto','työkokemus','sertifikaatti','menetelmäosaaminen','kohderyhmäkokemus','kielitaito','muu') OR (lv IS NOT NULL AND lv NOT BETWEEN 1 AND 6)
  OR (d1 IS NOT NULL AND d2 IS NOT NULL AND d2 < d1) OR (d1 IS NOT NULL AND d1 > current_date) OR (d3 IS NOT NULL AND d3 > current_date) THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF p->'template_ids' IS NOT NULL AND jsonb_typeof(p->'template_ids') = 'array' THEN SELECT coalesce(array_agg(DISTINCT x::uuid), '{}') INTO tids FROM jsonb_array_elements_text(p->'template_ids') x; ELSE tids := '{}'; END IF;
 IF cardinality(tids) > 20 OR EXISTS(SELECT 1 FROM unnest(tids) x WHERE NOT EXISTS(SELECT 1 FROM public.exp_req_templates t WHERE t.id = x AND t.category <> 'asiakashyväksyntä')) THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF fp IS NOT NULL THEN
  IF fp !~ ('^' || p_expert::text || '/[0-9a-f-]{36}-[A-Za-z0-9._-]{1,120}$') OR NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'exp-evidence' AND o.name = fp) THEN RAISE EXCEPTION 'EXP_FILE_INVALID'; END IF;
  fn := coalesce(fn, 'liite');
 ELSE fn := NULL;
 END IF;
 st := CASE WHEN fp IS NULL THEN 'ilmoitettu' ELSE 'tarkistamaton' END;
 IF pid IS NULL THEN
  INSERT INTO public.exp_evidence(expert_id, kind, title, issuer, detail, level, started_on, ended_on, issued_on, valid_until, template_ids, file_path, file_name, source, state, created_by)
  VALUES (p_expert, k, ttl, public.exp_text(p,'issuer',300), public.exp_text(p,'detail',2000), lv, d1, d2, d3, d4, tids, fp, fn, p_source, st, auth.uid()) RETURNING id INTO result;
 ELSE
  UPDATE public.exp_evidence SET kind = k, title = ttl, issuer = public.exp_text(p,'issuer',300), detail = public.exp_text(p,'detail',2000), level = lv, started_on = d1, ended_on = d2, issued_on = d3, valid_until = d4,
   template_ids = tids, file_path = fp, file_name = fn, state = st, verified_by = NULL, verified_at = NULL, verify_note = NULL, updated_at = clock_timestamp() WHERE id = pid RETURNING id INTO result;
 END IF;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.exp_staff_evidence_save(p_expert uuid, p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 PERFORM public.exp_staff_only();
 IF NOT EXISTS(SELECT 1 FROM public.exp_experts WHERE id = p_expert) THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
 RETURN public.exp_evidence_write(p_expert, p, 'henkilöstö');
END $$;

CREATE OR REPLACE FUNCTION public.exp_staff_evidence_verify(p_id uuid, p_state text, p_note text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ev public.exp_evidence; nt text := nullif(trim(coalesce(p_note,'')),'');
BEGIN
 PERFORM public.exp_staff_only();
 SELECT * INTO ev FROM public.exp_evidence WHERE id = p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
 IF coalesce(p_state,'') NOT IN ('varmennettu','hylätty','avoin') OR length(coalesce(nt,'')) > 500 THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF p_state <> 'avoin' AND (nt IS NULL OR length(nt) < 3) THEN RAISE EXCEPTION 'EXP_NOTE_REQUIRED'; END IF;
 IF p_state = 'avoin' THEN
  UPDATE public.exp_evidence SET state = CASE WHEN file_path IS NULL THEN 'ilmoitettu' ELSE 'tarkistamaton' END, verified_by = NULL, verified_at = NULL, verify_note = NULL, updated_at = clock_timestamp() WHERE id = p_id;
 ELSE
  UPDATE public.exp_evidence SET state = p_state, verified_by = auth.uid(), verified_at = now(), verify_note = nt, updated_at = clock_timestamp() WHERE id = p_id;
 END IF;
END $$;

CREATE OR REPLACE FUNCTION public.exp_evidence_delete(p_expert uuid, p_id uuid, p_source text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ev public.exp_evidence;
BEGIN
 SELECT * INTO ev FROM public.exp_evidence WHERE id = p_id AND (p_expert IS NULL OR expert_id = p_expert) FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
 IF p_source = 'asiantuntija' AND ev.state = 'varmennettu' THEN RAISE EXCEPTION 'EXP_EVIDENCE_LOCKED'; END IF;
 IF EXISTS(SELECT 1 FROM public.exp_judgments j WHERE p_id = ANY(j.evidence_ids)) THEN RAISE EXCEPTION 'EXP_EVIDENCE_IN_USE'; END IF;
 DELETE FROM public.exp_evidence WHERE id = p_id;
 RETURN ev.file_path;
END $$;

CREATE OR REPLACE FUNCTION public.exp_staff_evidence_remove(p_id uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public.exp_staff_only(); RETURN public.exp_evidence_delete(NULL, p_id, 'henkilöstö'); END $$;

CREATE OR REPLACE FUNCTION public.exp_portal_evidence_save(p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e public.exp_experts;
BEGIN
 e := public.exp_portal_row();
 IF e.id IS NULL THEN RAISE EXCEPTION 'EXP_NO_PROFILE' USING ERRCODE = '42501'; END IF;
 IF e.review_state = 'hylätty' THEN RAISE EXCEPTION 'EXP_LOCKED'; END IF;
 RETURN public.exp_evidence_write(e.id, p, 'asiantuntija');
END $$;

CREATE OR REPLACE FUNCTION public.exp_portal_evidence_remove(p_id uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e public.exp_experts;
BEGIN
 e := public.exp_portal_row();
 IF e.id IS NULL THEN RAISE EXCEPTION 'EXP_NO_PROFILE' USING ERRCODE = '42501'; END IF;
 IF e.review_state = 'hylätty' THEN RAISE EXCEPTION 'EXP_LOCKED'; END IF;
 RETURN public.exp_evidence_delete(e.id, p_id, 'asiantuntija');
END $$;

CREATE OR REPLACE FUNCTION public.exp_portal_evidence(p_expert uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'kind', v.kind, 'title', v.title, 'issuer', v.issuer, 'detail', v.detail, 'level', v.level, 'started_on', v.started_on, 'ended_on', v.ended_on, 'issued_on', v.issued_on,
  'valid_until', v.valid_until, 'template_ids', to_jsonb(v.template_ids), 'file_path', v.file_path, 'file_name', v.file_name, 'state', v.state, 'source', v.source, 'checked_at', v.verified_at,
  'reason', CASE WHEN v.state = 'hylätty' THEN v.verify_note END) ORDER BY v.created_at), '[]'::jsonb) FROM public.exp_evidence v WHERE v.expert_id = p_expert $$;

CREATE OR REPLACE FUNCTION public.exp_portal_approvals(p_expert uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('service', c.name, 'contract', k.name, 'role', a.role, 'party', a.party, 'decision', a.decision, 'conditions', a.conditions, 'decided_on', a.decided_on, 'valid_until', a.valid_until,
  'current', v.state = 'voimassa') ORDER BY a.decided_on DESC), '[]'::jsonb)
 FROM public.exp_approvals a JOIN public.exp_service_cards c ON c.id = a.card_id JOIN public.exp_card_versions v ON v.id = a.version_id LEFT JOIN public.exp_contracts k ON k.id = a.contract_id
 WHERE a.expert_id = p_expert AND a.revoked_at IS NULL AND a.decision IN ('hyväksytty','ehdollinen') $$;

-- ===== Human judgments and the approval register =====
CREATE OR REPLACE FUNCTION public.exp_judgment_save(p_expert uuid, p_requirement uuid, p_decision text, p_reason text, p_evidence uuid[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE rq public.exp_requirements; rs text := nullif(trim(coalesce(p_reason,'')),''); ev uuid[] := coalesce(p_evidence, '{}');
BEGIN
 PERFORM public.exp_staff_only();
 SELECT * INTO rq FROM public.exp_requirements WHERE id = p_requirement;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.exp_experts WHERE id = p_expert) THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
 IF rq.rule->>'check' IS DISTINCT FROM 'arvio' THEN RAISE EXCEPTION 'EXP_NOT_JUDGEABLE'; END IF;
 IF EXISTS(SELECT 1 FROM public.exp_card_versions v WHERE v.id = rq.version_id AND v.state = 'korvattu') THEN RAISE EXCEPTION 'EXP_VERSION_LOCKED'; END IF;
 IF coalesce(p_decision,'') NOT IN ('täyttyy','ei täyty') OR length(coalesce(rs,'')) > 2000 OR cardinality(ev) > 30 THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF rs IS NULL OR length(rs) < 3 THEN RAISE EXCEPTION 'EXP_NOTE_REQUIRED'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(ev) x WHERE NOT EXISTS(SELECT 1 FROM public.exp_evidence v WHERE v.id = x AND v.expert_id = p_expert)) THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 INSERT INTO public.exp_judgments(expert_id, requirement_id, decision, reason, evidence_ids, decided_by) VALUES (p_expert, p_requirement, p_decision, rs, ev, auth.uid())
 ON CONFLICT (expert_id, requirement_id) DO UPDATE SET decision = EXCLUDED.decision, reason = EXCLUDED.reason, evidence_ids = EXCLUDED.evidence_ids, decided_by = EXCLUDED.decided_by, decided_at = now();
END $$;

CREATE OR REPLACE FUNCTION public.exp_judgment_remove(p_expert uuid, p_requirement uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 PERFORM public.exp_staff_only();
 DELETE FROM public.exp_judgments WHERE expert_id = p_expert AND requirement_id = p_requirement;
 IF NOT FOUND THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.exp_approval_record(p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ex uuid := nullif(p->>'expert_id','')::uuid; vid uuid := nullif(p->>'version_id','')::uuid; cid uuid := nullif(p->>'contract_id','')::uuid; rl text := nullif(trim(coalesce(p->>'role','')),'');
 pty text := coalesce(p->>'party',''); dec text := coalesce(p->>'decision',''); cond text; who text; nt text; fn text; d date := nullif(p->>'decided_on','')::date; until date := nullif(p->>'valid_until','')::date;
 fp text := nullif(p->>'document_path',''); v public.exp_card_versions; e public.exp_experts; result uuid;
BEGIN
 PERFORM public.exp_staff_only();
 cond := public.exp_text(p,'conditions',2000); who := public.exp_text(p,'approver_name',200); nt := public.exp_text(p,'note',2000); fn := public.exp_text(p,'document_name',200);
 SELECT * INTO e FROM public.exp_experts WHERE id = ex;
 IF NOT FOUND THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
 SELECT * INTO v FROM public.exp_card_versions WHERE id = vid;
 IF NOT FOUND THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
 IF pty NOT IN ('keudapro','tilaaja') OR dec NOT IN ('hyväksytty','ehdollinen','hylätty') OR who IS NULL OR d IS NULL OR d > current_date OR rl IS NULL OR NOT (rl = ANY(v.roles)) OR (until IS NOT NULL AND until < d)
  OR (p->'snapshot' IS NOT NULL AND length((p->'snapshot')::text) > 60000) THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF cid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.exp_contracts c WHERE c.id = cid AND c.card_id = v.card_id) THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF v.state <> 'voimassa' THEN RAISE EXCEPTION 'EXP_VERSION_NOT_CURRENT'; END IF;
 IF dec = 'ehdollinen' AND cond IS NULL THEN RAISE EXCEPTION 'EXP_CONDITIONS_REQUIRED'; END IF;
 IF dec = 'hylätty' AND nt IS NULL THEN RAISE EXCEPTION 'EXP_NOTE_REQUIRED'; END IF;
 IF pty = 'keudapro' AND dec <> 'hylätty' AND e.review_state <> 'hyväksytty' THEN RAISE EXCEPTION 'EXP_NOT_APPROVED'; END IF;
 IF fp IS NOT NULL THEN
  IF fp !~ ('^paatokset/' || ex::text || '/[0-9a-f-]{36}-[A-Za-z0-9._-]{1,120}$') OR NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'exp-evidence' AND o.name = fp) THEN RAISE EXCEPTION 'EXP_FILE_INVALID'; END IF;
  fn := coalesce(fn, 'päätösasiakirja');
 ELSE fn := NULL;
 END IF;
 UPDATE public.exp_approvals SET revoked_at = now(), revoked_by = auth.uid(), revoke_reason = 'Korvattu uudella päätöksellä'
  WHERE expert_id = ex AND version_id = vid AND contract_id IS NOT DISTINCT FROM cid AND role = rl AND party = pty AND revoked_at IS NULL;
 INSERT INTO public.exp_approvals(expert_id, card_id, version_id, contract_id, role, party, decision, conditions, approver_name, decided_on, valid_until, document_path, document_name, note, snapshot, recorded_by)
 VALUES (ex, v.card_id, vid, cid, rl, pty, dec, cond, who, d, until, fp, fn, nt, p->'snapshot', auth.uid()) RETURNING id INTO result;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.exp_approval_revoke(p_id uuid, p_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE rs text := nullif(trim(coalesce(p_reason,'')),'');
BEGIN
 PERFORM public.exp_staff_only();
 IF rs IS NULL OR length(rs) < 3 THEN RAISE EXCEPTION 'EXP_NOTE_REQUIRED'; END IF;
 IF length(rs) > 1000 THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 UPDATE public.exp_approvals SET revoked_at = now(), revoked_by = auth.uid(), revoke_reason = rs WHERE id = p_id AND revoked_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
END $$;

-- ===== Existing profile functions: add industries and the portal's own evidence (bodies otherwise unchanged from 0079) =====
CREATE OR REPLACE FUNCTION public.exp_portal_save_skills(p jsonb) RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e public.exp_experts; changed text[] := '{}'; sp text; qu text;
BEGIN
 e := public.exp_portal_row();
 IF e.id IS NULL THEN RAISE EXCEPTION 'EXP_NO_PROFILE' USING ERRCODE = '42501'; END IF;
 IF e.review_state = 'hylätty' THEN RAISE EXCEPTION 'EXP_LOCKED'; END IF;
 PERFORM 1 FROM public.exp_experts WHERE id = e.id FOR UPDATE;
 sp := public.exp_text(p,'specialties',2000); qu := public.exp_text(p,'qualifications',3000);
 IF public.exp_set_skills(e.id, coalesce(p->'skills','[]'::jsonb)) THEN changed := array_append(changed,'osaamisalat'); END IF;
 IF sp IS DISTINCT FROM e.specialties THEN changed := array_append(changed,'erityisosaaminen'); END IF;
 IF qu IS DISTINCT FROM e.qualifications THEN changed := array_append(changed,'tutkinnot ja pätevyydet'); END IF;
 IF e.review_state <> 'hyväksytty' THEN changed := '{}'; END IF;
 UPDATE public.exp_experts SET specialties = sp, qualifications = qu, experience = public.exp_text(p,'experience',3000), industries = public.exp_text(p,'industries',1000), audiences = public.exp_text(p,'audiences',1000), industry_tags = public.exp_industry_list(p, industry_tags),
  recheck_fields = ARRAY(SELECT DISTINCT x FROM unnest(recheck_fields || changed) x ORDER BY x),
  recheck_since = CASE WHEN cardinality(changed) > 0 THEN coalesce(recheck_since, now()) ELSE recheck_since END,
  profile_confirmed_at = now(), updated_at = clock_timestamp()
 WHERE id = e.id;
 RETURN changed;
END $$;

CREATE OR REPLACE FUNCTION public.exp_staff_save(p_id uuid, p_updated_at timestamptz, p jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e public.exp_experts; modes text[]; st text; kd text;
BEGIN
 e := public.exp_staff_row(p_id, p_updated_at);
 st := coalesce(p->>'status', e.status); kd := coalesce(p->>'kind', e.kind);
 IF public.exp_text(p,'name',200) IS NULL OR st NOT IN ('aktiivinen','passiivinen') OR kd NOT IN ('sisäinen','ulkoinen') THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF st = 'aktiivinen' AND e.review_state <> 'hyväksytty' THEN RAISE EXCEPTION 'EXP_NOT_APPROVED'; END IF;
 modes := public.exp_list(p,'delivery_modes',3);
 IF NOT modes <@ ARRAY['lähi','etä','hybridi'] THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF p ? 'skills' THEN PERFORM public.exp_set_skills(p_id, p->'skills'); END IF;
 UPDATE public.exp_experts SET name = public.exp_text(p,'name',200), email = public.exp_text(p,'email',254), phone = public.exp_text(p,'phone',50), region = coalesce(public.exp_text(p,'region',200),''),
  kind = kd, status = st, organization = public.exp_text(p,'organization',200), delivery_modes = modes, remote_ok = modes && ARRAY['etä','hybridi'], languages = public.exp_list(p,'languages',12),
  capacity_note = public.exp_text(p,'capacity_note',500), open_to_work = coalesce((p->>'open_to_work')::boolean, e.open_to_work),
  specialties = public.exp_text(p,'specialties',2000), qualifications = public.exp_text(p,'qualifications',3000), experience = public.exp_text(p,'experience',3000),
  industries = public.exp_text(p,'industries',1000), audiences = public.exp_text(p,'audiences',1000), industry_tags = public.exp_industry_list(p, industry_tags), profile_confirmed_at = now(), updated_at = clock_timestamp()
 WHERE id = p_id;
END $$;

CREATE OR REPLACE FUNCTION public.exp_portal_me() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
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
  'skill_list', coalesce((SELECT jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name) ORDER BY k.name) FROM public.exp_skills k), '[]'::jsonb),
  'availability', coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'starts_at', a.starts_at, 'ends_at', a.ends_at, 'note', a.note) ORDER BY a.starts_at) FROM public.exp_availability a WHERE a.expert_id = e.id AND a.ends_at > now()), '[]'::jsonb));
END $$;

-- ===== Function access =====
REVOKE ALL ON FUNCTION public.exp_staff_only(), public.exp_rule_ok(jsonb,text), public.exp_role_list(jsonb), public.exp_customer_approval_needed(uuid,uuid,text), public.exp_final_status_raw(uuid,uuid,uuid,text), public.exp_fit_guard(),
 public.exp_evidence_write(uuid,jsonb,text), public.exp_evidence_delete(uuid,uuid,text), public.exp_portal_evidence(uuid), public.exp_portal_approvals(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.exp_final_status(uuid,uuid,uuid,text), public.exp_file_listed(text), public.exp_portal_owns_path(text), public.exp_req_template_save(jsonb), public.exp_req_template_archive(uuid,boolean), public.exp_card_save(jsonb),
 public.exp_version_save(uuid,jsonb), public.exp_requirement_save(jsonb), public.exp_requirement_remove(uuid), public.exp_version_publish(uuid,date), public.exp_version_draft(uuid), public.exp_contract_save(jsonb),
 public.exp_staff_evidence_save(uuid,jsonb), public.exp_staff_evidence_verify(uuid,text,text), public.exp_staff_evidence_remove(uuid), public.exp_portal_evidence_save(jsonb), public.exp_portal_evidence_remove(uuid),
 public.exp_judgment_save(uuid,uuid,text,text,uuid[]), public.exp_judgment_remove(uuid,uuid), public.exp_approval_record(jsonb), public.exp_approval_revoke(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.exp_final_status(uuid,uuid,uuid,text), public.exp_file_listed(text), public.exp_portal_owns_path(text), public.exp_req_template_save(jsonb), public.exp_req_template_archive(uuid,boolean), public.exp_card_save(jsonb),
 public.exp_version_save(uuid,jsonb), public.exp_requirement_save(jsonb), public.exp_requirement_remove(uuid), public.exp_version_publish(uuid,date), public.exp_version_draft(uuid), public.exp_contract_save(jsonb),
 public.exp_staff_evidence_save(uuid,jsonb), public.exp_staff_evidence_verify(uuid,text,text), public.exp_staff_evidence_remove(uuid), public.exp_portal_evidence_save(jsonb), public.exp_portal_evidence_remove(uuid),
 public.exp_judgment_save(uuid,uuid,text,text,uuid[]), public.exp_judgment_remove(uuid,uuid), public.exp_approval_record(jsonb), public.exp_approval_revoke(uuid,text) TO authenticated, service_role;

-- ===== Private evidence files (bucket exp-evidence is created separately; a bucket is not part of a migration) =====
CREATE POLICY "Staff read expert evidence files" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'exp-evidence' AND (select public.is_editor_or_admin((select auth.uid()))));
CREATE POLICY "Staff upload expert evidence files" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'exp-evidence' AND (select public.is_editor_or_admin((select auth.uid())))
 AND name ~ '^(paatokset/)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f-]{36}-[A-Za-z0-9._-]{1,120}$');
CREATE POLICY "Staff remove unlisted expert evidence files" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'exp-evidence' AND (select public.is_editor_or_admin((select auth.uid()))) AND NOT public.exp_file_listed(name));
CREATE POLICY "Experts read own evidence files" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'exp-evidence' AND public.exp_portal_owns_path(name));
CREATE POLICY "Experts upload own evidence files" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'exp-evidence' AND public.exp_portal_owns_path(name));
CREATE POLICY "Experts remove own unlisted evidence files" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'exp-evidence' AND public.exp_portal_owns_path(name) AND NOT public.exp_file_listed(name));