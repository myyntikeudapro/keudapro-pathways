ALTER TABLE public.exp_industries ADD COLUMN group_name text NOT NULL DEFAULT 'Muut toimialat'
  CONSTRAINT exp_industries_group_check CHECK (group_name IN ('Teollisuus','Logistiikka','Maanrakennus','Luonnonvara-ala','Sote','Muut toimialat'));
COMMENT ON COLUMN public.exp_industries.group_name IS 'Main industry the training field is shown and searched under. People still store the individual field names in exp_experts.industry_tags.';
UPDATE public.exp_industries SET group_name = 'Teollisuus' WHERE name IN ('Kone-, tuotantotekniikka- ja metalliala','Laboratorioala ja prosessiteollisuus','Sähkö- ja automaatioala','Elintarvikeala');
UPDATE public.exp_industries SET group_name = 'Logistiikka' WHERE name IN ('Autot ja logistiikka');
UPDATE public.exp_industries SET group_name = 'Maanrakennus' WHERE name IN ('Rakentaminen, remontointi ja pintakäsittely','Talotekniikka');
UPDATE public.exp_industries SET group_name = 'Luonnonvara-ala' WHERE name IN ('Luonto ja ympäristö','Maa- ja metsätalous','Puutarha ja floristiikka');
UPDATE public.exp_industries SET group_name = 'Sote' WHERE name IN ('Sosiaali- ja terveysala','Kasvatus ja ohjaus');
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
  'industry_groups', coalesce((SELECT jsonb_object_agg(i.name, i.group_name) FROM public.exp_industries i), '{}'::jsonb),
  'evidence', public.exp_portal_evidence(e.id),
  'requirement_list', coalesce((SELECT jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'category', t.category) ORDER BY t.name) FROM public.exp_req_templates t WHERE t.archived_at IS NULL AND t.category <> 'asiakashyväksyntä'), '[]'::jsonb),
  'approvals', public.exp_portal_approvals(e.id),
  'affiliations', public.exp_portal_affiliations(e.id),
  'skill_list', coalesce((SELECT jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name) ORDER BY k.name) FROM public.exp_skills k), '[]'::jsonb),
  'availability', coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'starts_at', a.starts_at, 'ends_at', a.ends_at, 'note', a.note) ORDER BY a.starts_at) FROM public.exp_availability a WHERE a.expert_id = e.id AND a.ends_at > now()), '[]'::jsonb));
END $function$;