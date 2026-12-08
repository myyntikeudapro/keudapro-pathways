CREATE FUNCTION public.crm_approve_offer_checked(p_version uuid,p_expected integer,p_draft jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v public.crm_offer_versions; l public.booking_requests; d1 date; d2 date; result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'OFFER_EDIT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT * INTO v FROM public.crm_offer_versions WHERE id=p_version FOR UPDATE;
 SELECT b.* INTO l FROM public.booking_requests b JOIN public.crm_offers f ON f.lead_id=b.id WHERE f.id=v.offer_id;
 IF v.id IS NULL OR l.id IS NULL OR l.mt_personal THEN RAISE EXCEPTION 'OFFER_EDIT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF v.approved_at IS NOT NULL THEN RAISE EXCEPTION 'OFFER_APPROVED'; END IF;
 IF v.edit_revision IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'OFFER_CHANGED' USING ERRCODE='40001'; END IF;
 IF coalesce(p_draft->>'method','') NOT IN ('sahkoposti','allekirjoitus','suullinen_muistio') OR coalesce(btrim(p_draft->>'note'),'')='' OR coalesce(btrim(p_draft->>'terms'),'')='' OR coalesce(btrim(p_draft->>'paymentTerms'),'')='' THEN RAISE EXCEPTION 'OFFER_APPROVAL_INCOMPLETE'; END IF;
 d1:=nullif(p_draft->>'startsOn','')::date; d2:=nullif(p_draft->>'endsOn','')::date;
 IF d1 IS NULL OR d2 IS NULL OR d2<d1 THEN RAISE EXCEPTION 'OFFER_DATES_INVALID'; END IF;
 UPDATE public.crm_offer_versions SET starts_on=d1,ends_on=d2,terms=btrim(p_draft->>'terms'),payment_terms=btrim(p_draft->>'paymentTerms'),approval_method=p_draft->>'method',approval_note=btrim(p_draft->>'note'),approved_at=now() WHERE id=v.id;
 SELECT jsonb_build_object('id',id,'approved_at',approved_at,'approved_by',approved_by) INTO result FROM public.crm_offer_versions WHERE id=v.id;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.crm_approve_offer_checked(uuid,integer,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.crm_approve_offer_checked(uuid,integer,jsonb) TO authenticated,service_role;
CREATE FUNCTION public.crm_offer_import_details() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.imported AND NEW.delivery_details IS NULL THEN
  NEW.delivery_details:=jsonb_build_object(
   'participants',coalesce(substring(NEW.content from '(?m)^Osallistujia: ([^\n]*)'),''),
   'target_group',coalesce(substring(NEW.content from '(?m)^Kohderyhmä: ([^\n]*)'),''),
   'preferred_timing',coalesce(substring(NEW.content from '(?m)^Toivottu ajankohta: ([^\n]*)'),''),
   'schedule',coalesce(substring(NEW.content from '(?m)^Päivät ja kellonajat: ([^\n]*)'),''),
   'location',coalesce(substring(NEW.content from '(?m)^Paikka ja tilat: ([^\n]*)'),''),
   'trainer_wish',coalesce(substring(NEW.content from '(?m)^Kouluttajatoive: ([^\n]*)'),''),
   'goals',coalesce(substring(NEW.content from '(?m)^Tavoite: ([^\n]*)'),''),
   'other_requests',coalesce(substring(NEW.content from '(?m)^Muut toiveet: ([^\n]*)'),''));
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER offer_import_details BEFORE INSERT ON public.crm_offer_versions FOR EACH ROW EXECUTE FUNCTION public.crm_offer_import_details();
REVOKE ALL ON FUNCTION public.crm_offer_import_details() FROM PUBLIC,anon,authenticated;