ALTER TABLE public.exp_experts
 ADD COLUMN portal_user_id uuid,
 ADD COLUMN source text NOT NULL DEFAULT 'henkilöstö',
 ADD COLUMN review_state text NOT NULL DEFAULT 'hyväksytty',
 ADD COLUMN review_note text,
 ADD COLUMN review_changed_at timestamptz,
 ADD COLUMN review_by uuid,
 ADD COLUMN submitted_at timestamptz,
 ADD COLUMN consent_at timestamptz,
 ADD COLUMN organization text,
 ADD COLUMN specialties text,
 ADD COLUMN qualifications text,
 ADD COLUMN experience text,
 ADD COLUMN industries text,
 ADD COLUMN audiences text,
 ADD COLUMN delivery_modes text[] NOT NULL DEFAULT '{}',
 ADD COLUMN languages text[] NOT NULL DEFAULT '{}',
 ADD COLUMN capacity_note text,
 ADD COLUMN open_to_work boolean NOT NULL DEFAULT true,
 ADD COLUMN verified_at timestamptz,
 ADD COLUMN verified_by uuid,
 ADD COLUMN verification_note text,
 ADD COLUMN recheck_fields text[] NOT NULL DEFAULT '{}',
 ADD COLUMN recheck_since timestamptz,
 ADD COLUMN profile_confirmed_at timestamptz;

UPDATE public.exp_experts SET delivery_modes = CASE WHEN remote_ok THEN ARRAY['lähi','etä'] ELSE ARRAY['lähi'] END, profile_confirmed_at = updated_at WHERE profile_confirmed_at IS NULL;

ALTER TABLE public.exp_experts
 ADD CONSTRAINT exp_experts_source_check CHECK (source IN ('henkilöstö','hakemus')),
 ADD CONSTRAINT exp_experts_review_state_check CHECK (review_state IN ('keskeneräinen','saapunut','tarkistuksessa','täydennettävä','hyväksytty','hylätty')),
 ADD CONSTRAINT exp_experts_active_needs_approval CHECK (status = 'passiivinen' OR review_state = 'hyväksytty'),
 ADD CONSTRAINT exp_experts_modes_check CHECK (delivery_modes <@ ARRAY['lähi','etä','hybridi']);
CREATE UNIQUE INDEX exp_experts_portal_user_key ON public.exp_experts (portal_user_id) WHERE portal_user_id IS NOT NULL;
CREATE INDEX exp_experts_review_state_idx ON public.exp_experts (review_state);
COMMENT ON COLUMN public.exp_experts.portal_user_id IS 'Expert portal login. Never grants workspace access; workspace links stay in user_id.';

CREATE TABLE public.exp_invites (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 expert_id uuid NOT NULL REFERENCES public.exp_experts(id) ON DELETE CASCADE,
 token_hash text NOT NULL UNIQUE,
 created_by uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 used_at timestamptz,
 used_by uuid,
 revoked_at timestamptz
);
CREATE INDEX exp_invites_expert_idx ON public.exp_invites (expert_id);
GRANT SELECT (id, expert_id, created_at, expires_at, used_at, revoked_at) ON public.exp_invites TO authenticated;
GRANT ALL ON public.exp_invites TO service_role;
ALTER TABLE public.exp_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff read invites" ON public.exp_invites FOR SELECT TO authenticated USING ((select public.is_editor_or_admin((select auth.uid()))));

DROP TRIGGER IF EXISTS audit_exp_availability ON public.exp_availability;
CREATE TRIGGER audit_exp_availability AFTER INSERT OR UPDATE OR DELETE ON public.exp_availability FOR EACH ROW EXECUTE FUNCTION public.crm_audit_row();

CREATE OR REPLACE FUNCTION public.exp_portal_row() RETURNS public.exp_experts LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT * FROM public.exp_experts WHERE auth.uid() IS NOT NULL AND (portal_user_id = auth.uid() OR user_id = auth.uid()) ORDER BY (portal_user_id IS NOT DISTINCT FROM auth.uid()) DESC, created_at LIMIT 1 $$;
REVOKE ALL ON FUNCTION public.exp_portal_row() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.exp_text(p jsonb, k text, maxlen integer) RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE v text := nullif(trim(coalesce(p->>k,'')),'');
BEGIN IF length(coalesce(v,'')) > maxlen THEN RAISE EXCEPTION 'EXP_INVALID'; END IF; RETURN v; END $$;
REVOKE ALL ON FUNCTION public.exp_text(jsonb,text,integer) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.exp_list(p jsonb, k text, maxitems integer) RETURNS text[] LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE v text[];
BEGIN
 IF p->k IS NULL OR jsonb_typeof(p->k) <> 'array' THEN RETURN '{}'; END IF;
 SELECT coalesce(array_agg(DISTINCT trim(x)), '{}') INTO v FROM jsonb_array_elements_text(p->k) x WHERE trim(x) <> '';
 IF cardinality(v) > maxitems OR EXISTS(SELECT 1 FROM unnest(v) x WHERE length(x) > 60) THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.exp_list(jsonb,text,integer) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.exp_set_skills(p_expert uuid, p jsonb) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE before_set jsonb; after_set jsonb;
BEGIN
 IF p IS NULL OR jsonb_typeof(p) <> 'array' OR jsonb_array_length(p) > 40 THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p) x WHERE (x->>'level') IS NULL OR (x->>'level')::int NOT BETWEEN 1 AND 3 OR NOT EXISTS(SELECT 1 FROM public.exp_skills s WHERE s.id = (x->>'skill_id')::uuid)) THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_array(skill_id, level) ORDER BY skill_id), '[]') INTO before_set FROM public.exp_expert_skills WHERE expert_id = p_expert;
 DELETE FROM public.exp_expert_skills WHERE expert_id = p_expert;
 INSERT INTO public.exp_expert_skills(expert_id, skill_id, level) SELECT DISTINCT ON ((x->>'skill_id')::uuid) p_expert, (x->>'skill_id')::uuid, (x->>'level')::int FROM jsonb_array_elements(p) x;
 SELECT coalesce(jsonb_agg(jsonb_build_array(skill_id, level) ORDER BY skill_id), '[]') INTO after_set FROM public.exp_expert_skills WHERE expert_id = p_expert;
 RETURN before_set IS DISTINCT FROM after_set;
END $$;
REVOKE ALL ON FUNCTION public.exp_set_skills(uuid,jsonb) FROM PUBLIC, anon, authenticated;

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
    'specialties', e.specialties, 'qualifications', e.qualifications, 'experience', e.experience, 'industries', e.industries, 'audiences', e.audiences,
    'delivery_modes', to_jsonb(e.delivery_modes), 'languages', to_jsonb(e.languages), 'capacity_note', e.capacity_note, 'open_to_work', e.open_to_work,
    'verified_at', e.verified_at, 'recheck_fields', to_jsonb(e.recheck_fields), 'profile_confirmed_at', e.profile_confirmed_at) END,
  'skills', coalesce((SELECT jsonb_agg(jsonb_build_object('skill_id', s.skill_id, 'level', s.level)) FROM public.exp_expert_skills s WHERE s.expert_id = e.id), '[]'::jsonb),
  'skill_list', coalesce((SELECT jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name) ORDER BY k.name) FROM public.exp_skills k), '[]'::jsonb),
  'availability', coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'starts_at', a.starts_at, 'ends_at', a.ends_at, 'note', a.note) ORDER BY a.starts_at) FROM public.exp_availability a WHERE a.expert_id = e.id AND a.ends_at > now()), '[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.exp_portal_start(p_name text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e public.exp_experts; u_email text; u_confirmed timestamptz; result uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'EXP_AUTH_REQUIRED' USING ERRCODE = '42501'; END IF;
 SELECT email, email_confirmed_at INTO u_email, u_confirmed FROM auth.users WHERE id = auth.uid();
 IF u_confirmed IS NULL THEN RAISE EXCEPTION 'EXP_EMAIL_UNCONFIRMED'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('exp_portal'), hashtext(auth.uid()::text));
 e := public.exp_portal_row();
 IF e.id IS NOT NULL THEN RETURN e.id; END IF;
 IF EXISTS(SELECT 1 FROM public.user_roles WHERE user_id = auth.uid()) THEN RAISE EXCEPTION 'EXP_STAFF_USE_INVITE'; END IF;
 IF nullif(trim(p_name),'') IS NULL OR length(p_name) > 200 THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 INSERT INTO public.exp_experts(portal_user_id, name, email, kind, region, status, source, review_state, created_by, profile_confirmed_at)
 VALUES (auth.uid(), trim(p_name), u_email, 'ulkoinen', '', 'passiivinen', 'hakemus', 'keskeneräinen', auth.uid(), now()) RETURNING id INTO result;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.exp_portal_save_profile(p jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e public.exp_experts; modes text[];
BEGIN
 e := public.exp_portal_row();
 IF e.id IS NULL THEN RAISE EXCEPTION 'EXP_NO_PROFILE' USING ERRCODE = '42501'; END IF;
 IF e.review_state = 'hylätty' THEN RAISE EXCEPTION 'EXP_LOCKED'; END IF;
 IF public.exp_text(p,'name',200) IS NULL THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 modes := public.exp_list(p,'delivery_modes',3);
 IF NOT modes <@ ARRAY['lähi','etä','hybridi'] THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 UPDATE public.exp_experts SET name = public.exp_text(p,'name',200), phone = public.exp_text(p,'phone',50), region = coalesce(public.exp_text(p,'region',200),''),
  organization = public.exp_text(p,'organization',200), delivery_modes = modes, remote_ok = modes && ARRAY['etä','hybridi'], languages = public.exp_list(p,'languages',12),
  capacity_note = public.exp_text(p,'capacity_note',500), open_to_work = coalesce((p->>'open_to_work')::boolean, true), profile_confirmed_at = now(), updated_at = clock_timestamp()
 WHERE id = e.id;
END $$;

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
 UPDATE public.exp_experts SET specialties = sp, qualifications = qu, experience = public.exp_text(p,'experience',3000), industries = public.exp_text(p,'industries',1000), audiences = public.exp_text(p,'audiences',1000),
  recheck_fields = ARRAY(SELECT DISTINCT x FROM unnest(recheck_fields || changed) x ORDER BY x),
  recheck_since = CASE WHEN cardinality(changed) > 0 THEN coalesce(recheck_since, now()) ELSE recheck_since END,
  profile_confirmed_at = now(), updated_at = clock_timestamp()
 WHERE id = e.id;
 RETURN changed;
END $$;

CREATE OR REPLACE FUNCTION public.exp_portal_submit(p_consent boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e public.exp_experts;
BEGIN
 e := public.exp_portal_row();
 IF e.id IS NULL OR e.portal_user_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'EXP_NO_PROFILE' USING ERRCODE = '42501'; END IF;
 IF e.review_state NOT IN ('keskeneräinen','täydennettävä') THEN RAISE EXCEPTION 'EXP_STATE'; END IF;
 IF NOT coalesce(p_consent,false) THEN RAISE EXCEPTION 'EXP_CONSENT'; END IF;
 IF cardinality(e.delivery_modes) = 0 OR (nullif(trim(coalesce(e.specialties,'')),'') IS NULL AND NOT EXISTS(SELECT 1 FROM public.exp_expert_skills WHERE expert_id = e.id)) THEN RAISE EXCEPTION 'EXP_INCOMPLETE'; END IF;
 UPDATE public.exp_experts SET review_state = 'saapunut', submitted_at = now(), consent_at = coalesce(consent_at, now()), review_changed_at = now(), updated_at = clock_timestamp() WHERE id = e.id;
END $$;

CREATE OR REPLACE FUNCTION public.exp_portal_availability_add(p_kind text, p_starts timestamptz, p_ends timestamptz, p_note text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e public.exp_experts; result uuid;
BEGIN
 e := public.exp_portal_row();
 IF e.id IS NULL THEN RAISE EXCEPTION 'EXP_NO_PROFILE' USING ERRCODE = '42501'; END IF;
 IF e.review_state <> 'hyväksytty' OR e.status <> 'aktiivinen' THEN RAISE EXCEPTION 'EXP_NOT_APPROVED' USING ERRCODE = '42501'; END IF;
 IF p_kind IS NULL OR p_kind NOT IN ('käytettävissä','estynyt') OR p_starts IS NULL OR p_ends IS NULL OR p_ends <= p_starts OR length(coalesce(p_note,'')) > 300 THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF (SELECT count(*) FROM public.exp_availability WHERE expert_id = e.id) >= 200 THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 INSERT INTO public.exp_availability(expert_id, kind, starts_at, ends_at, note, created_by) VALUES (e.id, p_kind, p_starts, p_ends, nullif(trim(p_note),''), auth.uid()) RETURNING id INTO result;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.exp_portal_availability_remove(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e public.exp_experts;
BEGIN
 e := public.exp_portal_row();
 IF e.id IS NULL OR e.review_state <> 'hyväksytty' OR e.status <> 'aktiivinen' THEN RAISE EXCEPTION 'EXP_NOT_APPROVED' USING ERRCODE = '42501'; END IF;
 DELETE FROM public.exp_availability WHERE id = p_id AND expert_id = e.id;
 IF NOT FOUND THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.exp_staff_row(p_id uuid, p_updated_at timestamptz) RETURNS public.exp_experts LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e public.exp_experts;
BEGIN
 IF NOT coalesce(public.is_editor_or_admin(auth.uid()), false) THEN RAISE EXCEPTION 'EXP_FORBIDDEN' USING ERRCODE = '42501'; END IF;
 SELECT * INTO e FROM public.exp_experts WHERE id = p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'EXP_NOT_FOUND'; END IF;
 IF p_updated_at IS NOT NULL AND e.updated_at IS DISTINCT FROM p_updated_at THEN RAISE EXCEPTION 'EXP_STALE'; END IF;
 RETURN e;
END $$;
REVOKE ALL ON FUNCTION public.exp_staff_row(uuid,timestamptz) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.exp_staff_review(p_id uuid, p_updated_at timestamptz, p_action text, p_note text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e public.exp_experts; next_state text; note text := nullif(trim(coalesce(p_note,'')),'');
BEGIN
 e := public.exp_staff_row(p_id, p_updated_at);
 IF length(coalesce(note,'')) > 1000 THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 next_state := CASE
  WHEN p_action = 'take' AND e.review_state = 'saapunut' THEN 'tarkistuksessa'
  WHEN p_action = 'request' AND e.review_state IN ('saapunut','tarkistuksessa') THEN 'täydennettävä'
  WHEN p_action = 'approve' AND e.review_state IN ('saapunut','tarkistuksessa') THEN 'hyväksytty'
  WHEN p_action = 'reject' AND e.review_state IN ('saapunut','tarkistuksessa','täydennettävä') THEN 'hylätty'
  WHEN p_action = 'reopen' AND e.review_state = 'hylätty' THEN 'tarkistuksessa' END;
 IF next_state IS NULL THEN RAISE EXCEPTION 'EXP_STATE'; END IF;
 IF p_action IN ('request','reject') AND note IS NULL THEN RAISE EXCEPTION 'EXP_NOTE_REQUIRED'; END IF;
 UPDATE public.exp_experts SET review_state = next_state, review_note = CASE WHEN p_action IN ('request','reject') THEN note WHEN p_action = 'approve' THEN NULL ELSE review_note END,
  status = CASE WHEN next_state = 'hyväksytty' THEN 'aktiivinen' ELSE 'passiivinen' END, review_changed_at = now(), review_by = auth.uid(), updated_at = clock_timestamp() WHERE id = p_id;
 RETURN next_state;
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
  industries = public.exp_text(p,'industries',1000), audiences = public.exp_text(p,'audiences',1000), profile_confirmed_at = now(), updated_at = clock_timestamp()
 WHERE id = p_id;
END $$;

CREATE OR REPLACE FUNCTION public.exp_staff_set_status(p_id uuid, p_updated_at timestamptz, p_status text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e public.exp_experts;
BEGIN
 e := public.exp_staff_row(p_id, p_updated_at);
 IF p_status IS NULL OR p_status NOT IN ('aktiivinen','passiivinen') THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 IF p_status = 'aktiivinen' AND e.review_state <> 'hyväksytty' THEN RAISE EXCEPTION 'EXP_NOT_APPROVED'; END IF;
 UPDATE public.exp_experts SET status = p_status, updated_at = clock_timestamp() WHERE id = p_id;
END $$;

CREATE OR REPLACE FUNCTION public.exp_staff_verify(p_id uuid, p_updated_at timestamptz, p_note text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e public.exp_experts;
BEGIN
 e := public.exp_staff_row(p_id, p_updated_at);
 IF e.review_state <> 'hyväksytty' THEN RAISE EXCEPTION 'EXP_NOT_APPROVED'; END IF;
 IF length(coalesce(p_note,'')) > 500 THEN RAISE EXCEPTION 'EXP_INVALID'; END IF;
 UPDATE public.exp_experts SET verified_at = now(), verified_by = auth.uid(), verification_note = nullif(trim(coalesce(p_note,'')),''), recheck_fields = '{}', recheck_since = NULL, updated_at = clock_timestamp() WHERE id = p_id;
END $$;

CREATE OR REPLACE FUNCTION public.exp_staff_invite(p_id uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE e public.exp_experts; token text := encode(extensions.gen_random_bytes(24), 'hex');
BEGIN
 e := public.exp_staff_row(p_id, NULL);
 IF e.portal_user_id IS NOT NULL OR e.user_id IS NOT NULL THEN RAISE EXCEPTION 'EXP_ALREADY_LINKED'; END IF;
 IF e.review_state = 'hylätty' THEN RAISE EXCEPTION 'EXP_STATE'; END IF;
 UPDATE public.exp_invites SET revoked_at = now() WHERE expert_id = p_id AND used_at IS NULL AND revoked_at IS NULL;
 INSERT INTO public.exp_invites(expert_id, token_hash, created_by, expires_at) VALUES (p_id, encode(extensions.digest(token, 'sha256'), 'hex'), auth.uid(), now() + interval '14 days');
 RETURN token;
END $$;

CREATE OR REPLACE FUNCTION public.exp_staff_invite_revoke(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 PERFORM public.exp_staff_row(p_id, NULL);
 UPDATE public.exp_invites SET revoked_at = now() WHERE expert_id = p_id AND used_at IS NULL AND revoked_at IS NULL;
END $$;

CREATE OR REPLACE FUNCTION public.exp_invite_accept(p_token text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE inv public.exp_invites; e public.exp_experts; own public.exp_experts;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'EXP_AUTH_REQUIRED' USING ERRCODE = '42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id = auth.uid() AND email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'EXP_EMAIL_UNCONFIRMED'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('exp_portal'), hashtext(auth.uid()::text));
 SELECT * INTO inv FROM public.exp_invites WHERE token_hash = encode(extensions.digest(coalesce(p_token,''), 'sha256'), 'hex') FOR UPDATE;
 IF NOT FOUND OR inv.used_at IS NOT NULL OR inv.revoked_at IS NOT NULL OR inv.expires_at <= now() THEN RAISE EXCEPTION 'EXP_INVITE_INVALID'; END IF;
 SELECT * INTO e FROM public.exp_experts WHERE id = inv.expert_id FOR UPDATE;
 IF e.portal_user_id IS NOT NULL OR (e.user_id IS NOT NULL AND e.user_id <> auth.uid()) OR e.review_state = 'hylätty' THEN RAISE EXCEPTION 'EXP_INVITE_INVALID'; END IF;
 own := public.exp_portal_row();
 IF own.id IS NOT NULL AND own.id <> e.id THEN RAISE EXCEPTION 'EXP_INVITE_OTHER_PROFILE'; END IF;
 UPDATE public.exp_experts SET portal_user_id = auth.uid(), updated_at = clock_timestamp() WHERE id = e.id;
 UPDATE public.exp_invites SET used_at = now(), used_by = auth.uid() WHERE id = inv.id;
 RETURN e.id;
END $$;

CREATE OR REPLACE FUNCTION public.exp_staff_delete(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e public.exp_experts;
BEGIN
 e := public.exp_staff_row(p_id, NULL);
 IF e.review_state = 'hyväksytty' THEN RAISE EXCEPTION 'EXP_DELETE_APPROVED'; END IF;
 IF EXISTS(SELECT 1 FROM public.prod_programme_versions WHERE responsible_trainer_id IN (e.id, e.user_id))
  OR EXISTS(SELECT 1 FROM public.prod_training_resources WHERE trainer_ref IN (e.id, e.user_id))
  OR EXISTS(SELECT 1 FROM public.exp_assignments WHERE expert_id = e.id)
  OR (e.user_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.prod_trainer_bookings WHERE trainer_id = e.user_id)) THEN RAISE EXCEPTION 'EXP_DELETE_IN_USE'; END IF;
 DELETE FROM public.exp_template_fit WHERE expert_id = p_id;
 DELETE FROM public.exp_experts WHERE id = p_id;
END $$;

REVOKE ALL ON FUNCTION public.exp_portal_me(), public.exp_portal_start(text), public.exp_portal_save_profile(jsonb), public.exp_portal_save_skills(jsonb), public.exp_portal_submit(boolean),
 public.exp_portal_availability_add(text,timestamptz,timestamptz,text), public.exp_portal_availability_remove(uuid), public.exp_staff_review(uuid,timestamptz,text,text),
 public.exp_staff_save(uuid,timestamptz,jsonb), public.exp_staff_set_status(uuid,timestamptz,text), public.exp_staff_verify(uuid,timestamptz,text), public.exp_staff_invite(uuid),
 public.exp_staff_invite_revoke(uuid), public.exp_invite_accept(text), public.exp_staff_delete(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.exp_portal_me(), public.exp_portal_start(text), public.exp_portal_save_profile(jsonb), public.exp_portal_save_skills(jsonb), public.exp_portal_submit(boolean),
 public.exp_portal_availability_add(text,timestamptz,timestamptz,text), public.exp_portal_availability_remove(uuid), public.exp_staff_review(uuid,timestamptz,text,text),
 public.exp_staff_save(uuid,timestamptz,jsonb), public.exp_staff_set_status(uuid,timestamptz,text), public.exp_staff_verify(uuid,timestamptz,text), public.exp_staff_invite(uuid),
 public.exp_staff_invite_revoke(uuid), public.exp_invite_accept(text), public.exp_staff_delete(uuid) TO authenticated, service_role;