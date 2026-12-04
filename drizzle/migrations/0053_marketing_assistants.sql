CREATE TABLE public.mkt_ai_usage (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.mkt_ai_usage TO service_role;
ALTER TABLE public.mkt_ai_usage ENABLE ROW LEVEL SECURITY;
CREATE INDEX mkt_ai_usage_created_idx ON public.mkt_ai_usage (created_at);

CREATE FUNCTION public.mkt_ai_consume(p_user uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF p_user IS NULL OR NOT public.staff_has_editor_role(p_user) THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('mkt-ai', 0));
  DELETE FROM public.mkt_ai_usage WHERE created_at < now() - interval '2 days';
  IF (SELECT count(*) FROM public.mkt_ai_usage WHERE user_id = p_user AND created_at > now() - interval '1 hour') >= 10 THEN RETURN false; END IF;
  IF (SELECT count(*) FROM public.mkt_ai_usage WHERE created_at > now() - interval '1 day') >= 60 THEN RETURN false; END IF;
  INSERT INTO public.mkt_ai_usage(user_id) VALUES (p_user);
  RETURN true;
END $$;
REVOKE EXECUTE ON FUNCTION public.mkt_ai_consume(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_ai_consume(uuid) TO service_role;

CREATE TABLE public.mkt_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  op_key uuid NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('article', 'linkedin')),
  service_key text CHECK (service_key IS NULL OR char_length(service_key) <= 60),
  topic text NOT NULL CHECK (char_length(topic) BETWEEN 3 AND 200),
  audience text NOT NULL DEFAULT '' CHECK (char_length(audience) <= 200),
  title text NOT NULL DEFAULT '' CHECK (char_length(title) <= 200),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 20000),
  checks jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(checks) = 'array' AND pg_column_size(checks) <= 20000),
  status text NOT NULL DEFAULT 'luonnos' CHECK (status IN ('luonnos', 'tarkistettu', 'hyvaksytty', 'julkaistu')),
  created_by uuid NOT NULL,
  reviewed_by uuid, reviewed_at timestamptz,
  approved_by uuid, approved_at timestamptz,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.mkt_drafts TO authenticated;
GRANT ALL ON public.mkt_drafts TO service_role;
ALTER TABLE public.mkt_drafts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff reads marketing drafts" ON public.mkt_drafts FOR SELECT TO authenticated
  USING ((SELECT public.is_editor_or_admin((SELECT auth.uid()))));
CREATE INDEX mkt_drafts_created_idx ON public.mkt_drafts (created_at DESC);

CREATE TABLE public.mkt_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  op_key uuid NOT NULL UNIQUE,
  service_key text NOT NULL CHECK (char_length(service_key) <= 60),
  period_days integer NOT NULL CHECK (period_days BETWEEN 1 AND 366),
  figures jsonb NOT NULL CHECK (jsonb_typeof(figures) = 'object' AND pg_column_size(figures) <= 30000),
  result jsonb NOT NULL CHECK (jsonb_typeof(result) = 'object' AND pg_column_size(result) <= 30000),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.mkt_reviews TO authenticated;
GRANT ALL ON public.mkt_reviews TO service_role;
ALTER TABLE public.mkt_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff reads marketing reviews" ON public.mkt_reviews FOR SELECT TO authenticated
  USING ((SELECT public.is_editor_or_admin((SELECT auth.uid()))));
CREATE INDEX mkt_reviews_created_idx ON public.mkt_reviews (created_at DESC);

CREATE FUNCTION public.mkt_save_draft(p_op uuid, p_kind text, p_service text, p_topic text, p_audience text, p_title text, p_body text, p_checks jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_user uuid := auth.uid(); v_id uuid; v_owner uuid;
BEGIN
  IF v_user IS NULL OR NOT public.staff_has_editor_role(v_user) THEN RAISE EXCEPTION 'MKT_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  IF p_op IS NULL THEN RAISE EXCEPTION 'MKT_INVALID'; END IF;
  SELECT id, created_by INTO v_id, v_owner FROM public.mkt_drafts WHERE op_key = p_op;
  IF FOUND THEN
    IF v_owner <> v_user THEN RAISE EXCEPTION 'MKT_FORBIDDEN' USING ERRCODE = '42501'; END IF;
    RETURN v_id;
  END IF;
  INSERT INTO public.mkt_drafts(op_key, kind, service_key, topic, audience, title, body, checks, created_by)
  VALUES (p_op, p_kind, NULLIF(btrim(p_service), ''), btrim(p_topic), COALESCE(btrim(p_audience), ''), COALESCE(btrim(p_title), ''), p_body, COALESCE(p_checks, '[]'::jsonb), v_user)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE FUNCTION public.mkt_update_draft(p_id uuid, p_title text, p_body text, p_updated_at timestamptz)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_user uuid := auth.uid(); v public.mkt_drafts; v_now timestamptz := clock_timestamp();
BEGIN
  IF v_user IS NULL OR NOT public.staff_has_editor_role(v_user) THEN RAISE EXCEPTION 'MKT_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v FROM public.mkt_drafts WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'MKT_NOT_FOUND'; END IF;
  IF v.updated_at IS DISTINCT FROM p_updated_at THEN RAISE EXCEPTION 'MKT_CONFLICT'; END IF;
  IF v.status NOT IN ('luonnos', 'tarkistettu') THEN RAISE EXCEPTION 'MKT_DRAFT_LOCKED'; END IF;
  -- Editing a reviewed draft sends it back to draft: the review covered the old text.
  UPDATE public.mkt_drafts SET title = COALESCE(btrim(p_title), ''), body = p_body, status = 'luonnos', reviewed_by = NULL, reviewed_at = NULL, updated_at = v_now WHERE id = p_id;
  RETURN v_now;
END $$;

CREATE FUNCTION public.mkt_set_draft_status(p_id uuid, p_status text, p_updated_at timestamptz)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_user uuid := auth.uid(); v public.mkt_drafts; v_now timestamptz := clock_timestamp();
BEGIN
  IF v_user IS NULL OR NOT public.staff_has_editor_role(v_user) THEN RAISE EXCEPTION 'MKT_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v FROM public.mkt_drafts WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'MKT_NOT_FOUND'; END IF;
  IF v.updated_at IS DISTINCT FROM p_updated_at THEN RAISE EXCEPTION 'MKT_CONFLICT'; END IF;
  IF v.status = 'luonnos' AND p_status = 'tarkistettu' THEN
    UPDATE public.mkt_drafts SET status = 'tarkistettu', reviewed_by = v_user, reviewed_at = v_now, updated_at = v_now WHERE id = p_id;
  ELSIF v.status = 'tarkistettu' AND p_status = 'hyvaksytty' THEN
    UPDATE public.mkt_drafts SET status = 'hyvaksytty', approved_by = v_user, approved_at = v_now, updated_at = v_now WHERE id = p_id;
  ELSIF v.status = 'hyvaksytty' AND p_status = 'julkaistu' THEN
    UPDATE public.mkt_drafts SET status = 'julkaistu', published_at = v_now, updated_at = v_now WHERE id = p_id;
  ELSIF v.status IN ('tarkistettu', 'hyvaksytty') AND p_status = 'luonnos' THEN
    UPDATE public.mkt_drafts SET status = 'luonnos', reviewed_by = NULL, reviewed_at = NULL, approved_by = NULL, approved_at = NULL, updated_at = v_now WHERE id = p_id;
  ELSE RAISE EXCEPTION 'MKT_DRAFT_TRANSITION';
  END IF;
  RETURN v_now;
END $$;

CREATE FUNCTION public.mkt_save_review(p_op uuid, p_service text, p_days integer, p_figures jsonb, p_result jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_user uuid := auth.uid(); v_id uuid; v_owner uuid;
BEGIN
  IF v_user IS NULL OR NOT public.staff_has_editor_role(v_user) THEN RAISE EXCEPTION 'MKT_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  IF p_op IS NULL THEN RAISE EXCEPTION 'MKT_INVALID'; END IF;
  SELECT id, created_by INTO v_id, v_owner FROM public.mkt_reviews WHERE op_key = p_op;
  IF FOUND THEN
    IF v_owner <> v_user THEN RAISE EXCEPTION 'MKT_FORBIDDEN' USING ERRCODE = '42501'; END IF;
    RETURN v_id;
  END IF;
  INSERT INTO public.mkt_reviews(op_key, service_key, period_days, figures, result, created_by)
  VALUES (p_op, btrim(p_service), p_days, p_figures, p_result, v_user) RETURNING id INTO v_id;
  RETURN v_id;
END $$;

REVOKE EXECUTE ON FUNCTION public.mkt_save_draft(uuid, text, text, text, text, text, text, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.mkt_update_draft(uuid, text, text, timestamptz) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.mkt_set_draft_status(uuid, text, timestamptz) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.mkt_save_review(uuid, text, integer, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_save_draft(uuid, text, text, text, text, text, text, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mkt_update_draft(uuid, text, text, timestamptz) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mkt_set_draft_status(uuid, text, timestamptz) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mkt_save_review(uuid, text, integer, jsonb, jsonb) TO authenticated, service_role;