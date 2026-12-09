CREATE OR REPLACE FUNCTION public.exp_update_trainer(p_id uuid, p_updated_at timestamptz, p_name text, p_email text, p_phone text, p_region text, p_kind text, p_remote_ok boolean, p_status text) RETURNS public.exp_experts LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.exp_experts;
BEGIN
 IF NOT coalesce(public.is_editor_or_admin(auth.uid()),false) THEN RAISE EXCEPTION 'TRAINER_FORBIDDEN'; END IF;
 SELECT * INTO v FROM public.exp_experts WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'TRAINER_NOT_FOUND'; END IF;
 IF v.updated_at IS DISTINCT FROM p_updated_at THEN RAISE EXCEPTION 'TRAINER_STALE'; END IF;
 IF nullif(trim(p_name),'') IS NULL OR length(p_name)>200 OR length(coalesce(p_email,''))>254 OR length(coalesce(p_phone,''))>50 OR length(coalesce(p_region,''))>200 OR p_kind IS NULL OR p_kind NOT IN ('sisäinen','ulkoinen') OR p_status IS NULL OR p_status NOT IN ('aktiivinen','passiivinen') OR p_remote_ok IS NULL THEN RAISE EXCEPTION 'TRAINER_INVALID'; END IF;
 UPDATE public.exp_experts SET name=trim(p_name),email=nullif(trim(p_email),''),phone=nullif(trim(p_phone),''),region=coalesce(trim(p_region),''),kind=p_kind,remote_ok=p_remote_ok,status=p_status,updated_at=clock_timestamp() WHERE id=p_id RETURNING * INTO v;
 RETURN v;
END; $$;
REVOKE ALL ON FUNCTION public.exp_update_trainer(uuid,timestamptz,text,text,text,text,text,boolean,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.exp_update_trainer(uuid,timestamptz,text,text,text,text,text,boolean,text) TO authenticated,service_role;