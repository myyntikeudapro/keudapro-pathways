CREATE TABLE public.crm_files (
  id uuid PRIMARY KEY,
  organization_id uuid REFERENCES public.crm_organizations(id),
  lead_id uuid REFERENCES public.booking_requests(id),
  delivery_id uuid REFERENCES public.prod_deliveries(id),
  category text NOT NULL DEFAULT 'muut' CHECK (category IN ('tarjoukset','ohjelma','osallistujat','palaute','muut')),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  storage_path text NOT NULL UNIQUE,
  file_size integer NOT NULL DEFAULT 0,
  mime_type text,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crm_files_has_parent CHECK (organization_id IS NOT NULL OR lead_id IS NOT NULL OR delivery_id IS NOT NULL)
);
CREATE INDEX crm_files_organization_idx ON public.crm_files (organization_id, created_at DESC);
CREATE INDEX crm_files_lead_idx ON public.crm_files (lead_id);
CREATE INDEX crm_files_delivery_idx ON public.crm_files (delivery_id);

GRANT SELECT ON public.crm_files TO authenticated;
GRANT ALL ON public.crm_files TO service_role;
ALTER TABLE public.crm_files ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read customer files" ON public.crm_files FOR SELECT TO authenticated
  USING ((SELECT public.is_editor_or_admin((SELECT auth.uid()))));

-- Resolves the customer a file belongs to and rejects links that point at different customers.
CREATE FUNCTION public.crm_file_parent(p_organization uuid, p_lead uuid, p_delivery uuid)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE org uuid := p_organization; l_org uuid; l_personal boolean; d_org uuid; d_found boolean := false;
BEGIN
  IF p_organization IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.crm_organizations o WHERE o.id = p_organization) THEN RAISE EXCEPTION 'FILE_PARENT_MISSING'; END IF;
  IF p_lead IS NOT NULL THEN
    SELECT b.organization_id, coalesce(b.mt_personal, false) INTO l_org, l_personal FROM public.booking_requests b WHERE b.id = p_lead;
    IF NOT FOUND THEN RAISE EXCEPTION 'FILE_PARENT_MISSING'; END IF;
    IF l_personal THEN RAISE EXCEPTION 'FILE_PERSONAL_CASE'; END IF;
    IF org IS NULL THEN org := l_org; ELSIF l_org IS NOT NULL AND l_org <> org THEN RAISE EXCEPTION 'FILE_LINK_MISMATCH'; END IF;
  END IF;
  IF p_delivery IS NOT NULL THEN
    SELECT true, o.organization_id INTO d_found, d_org FROM public.prod_deliveries d LEFT JOIN public.crm_orders o ON o.id = d.order_id WHERE d.id = p_delivery;
    IF NOT coalesce(d_found, false) THEN RAISE EXCEPTION 'FILE_PARENT_MISSING'; END IF;
    IF org IS NULL THEN org := d_org; ELSIF d_org IS NOT NULL AND d_org <> org THEN RAISE EXCEPTION 'FILE_LINK_MISMATCH'; END IF;
  END IF;
  IF org IS NULL AND p_lead IS NULL AND p_delivery IS NULL THEN RAISE EXCEPTION 'FILE_PARENT_MISSING'; END IF;
  RETURN org;
END $$;
REVOKE EXECUTE ON FUNCTION public.crm_file_parent(uuid, uuid, uuid) FROM public, anon, authenticated;

CREATE FUNCTION public.crm_file_add(p_id uuid, p_path text, p_name text, p_category text, p_organization uuid, p_lead uuid, p_delivery uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE org uuid; sz integer; mt text; f public.crm_files;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'FILE_DENIED' USING ERRCODE='42501'; END IF;
  IF EXISTS (SELECT 1 FROM public.crm_files x WHERE x.id = p_id) THEN RETURN p_id; END IF;
  IF p_id IS NULL OR p_path IS NULL OR p_path NOT LIKE p_id::text || '/%' THEN RAISE EXCEPTION 'FILE_PATH_INVALID'; END IF;
  IF length(btrim(coalesce(p_name, ''))) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'FILE_NAME_INVALID'; END IF;
  IF p_category NOT IN ('tarjoukset','ohjelma','osallistujat','palaute','muut') THEN RAISE EXCEPTION 'FILE_CATEGORY_INVALID'; END IF;
  SELECT nullif(o.metadata->>'size','')::integer, o.metadata->>'mimetype' INTO sz, mt FROM storage.objects o WHERE o.bucket_id = 'crm-files' AND o.name = p_path;
  IF NOT FOUND THEN RAISE EXCEPTION 'FILE_MISSING'; END IF;
  org := public.crm_file_parent(p_organization, p_lead, p_delivery);
  INSERT INTO public.crm_files (id, organization_id, lead_id, delivery_id, category, name, storage_path, file_size, mime_type, created_by)
  VALUES (p_id, org, p_lead, p_delivery, p_category, btrim(p_name), p_path, coalesce(sz, 0), mt, auth.uid()) RETURNING * INTO f;
  INSERT INTO public.crm_audit(table_name,row_id,action,actor_id,changes) VALUES ('crm_files', f.id, 'insert', auth.uid(), jsonb_build_object('new', to_jsonb(f)));
  RETURN f.id;
END $$;

CREATE FUNCTION public.crm_file_update(p_id uuid, p_name text, p_category text, p_lead uuid, p_delivery uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE old public.crm_files; f public.crm_files; org uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'FILE_DENIED' USING ERRCODE='42501'; END IF;
  SELECT * INTO old FROM public.crm_files WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'FILE_NOT_FOUND'; END IF;
  IF length(btrim(coalesce(p_name, ''))) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'FILE_NAME_INVALID'; END IF;
  IF p_category NOT IN ('tarjoukset','ohjelma','osallistujat','palaute','muut') THEN RAISE EXCEPTION 'FILE_CATEGORY_INVALID'; END IF;
  org := public.crm_file_parent(old.organization_id, p_lead, p_delivery);
  UPDATE public.crm_files SET name = btrim(p_name), category = p_category, lead_id = p_lead, delivery_id = p_delivery, organization_id = org, updated_at = now() WHERE id = p_id RETURNING * INTO f;
  INSERT INTO public.crm_audit(table_name,row_id,action,actor_id,changes) VALUES ('crm_files', f.id, 'update', auth.uid(), jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(f)));
END $$;

CREATE FUNCTION public.crm_file_remove(p_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE old public.crm_files;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'FILE_DENIED' USING ERRCODE='42501'; END IF;
  SELECT * INTO old FROM public.crm_files WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO public.crm_audit(table_name,row_id,action,actor_id,changes) VALUES ('crm_files', old.id, 'delete', auth.uid(), jsonb_build_object('old', to_jsonb(old)));
  DELETE FROM public.crm_files WHERE id = p_id;
  RETURN old.storage_path;
END $$;

REVOKE EXECUTE ON FUNCTION public.crm_file_add(uuid, text, text, text, uuid, uuid, uuid) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.crm_file_update(uuid, text, text, uuid, uuid) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.crm_file_remove(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.crm_file_add(uuid, text, text, text, uuid, uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.crm_file_update(uuid, text, text, uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.crm_file_remove(uuid) TO authenticated, service_role;

CREATE POLICY "Staff read crm files" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'crm-files' AND (SELECT public.is_editor_or_admin((SELECT auth.uid()))));
CREATE POLICY "Staff upload crm files" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'crm-files' AND (SELECT public.is_editor_or_admin((SELECT auth.uid())))
    AND name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9._-]{1,120}$');
CREATE POLICY "Staff remove unlisted crm files" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'crm-files' AND (SELECT public.is_editor_or_admin((SELECT auth.uid())))
    AND NOT EXISTS (SELECT 1 FROM public.crm_files f WHERE f.storage_path = storage.objects.name));