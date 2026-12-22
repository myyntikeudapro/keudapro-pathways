CREATE TABLE public.crm_dismissed_proposals (
  user_id uuid NOT NULL DEFAULT auth.uid(),
  proposal_key text NOT NULL CHECK (char_length(proposal_key) BETWEEN 3 AND 120 AND proposal_key NOT LIKE 'ai:%'),
  organization_id uuid NOT NULL REFERENCES public.crm_organizations(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, proposal_key)
);
CREATE INDEX crm_dismissed_proposals_org_idx ON public.crm_dismissed_proposals (organization_id);
GRANT SELECT, INSERT, DELETE ON public.crm_dismissed_proposals TO authenticated;
GRANT ALL ON public.crm_dismissed_proposals TO service_role;
ALTER TABLE public.crm_dismissed_proposals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read own dismissed proposals" ON public.crm_dismissed_proposals FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) AND (select public.is_editor_or_admin((select auth.uid()))));
CREATE POLICY "Staff add own dismissed proposals" ON public.crm_dismissed_proposals FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()) AND (select public.is_editor_or_admin((select auth.uid()))));
CREATE POLICY "Staff remove own dismissed proposals" ON public.crm_dismissed_proposals FOR DELETE TO authenticated
  USING (user_id = (select auth.uid()) AND (select public.is_editor_or_admin((select auth.uid()))));
COMMENT ON TABLE public.crm_dismissed_proposals IS 'Asiakkuusjohtaja: rule-based proposal keys a staff member has dismissed (own rows only; no proposal text, no AI content).';