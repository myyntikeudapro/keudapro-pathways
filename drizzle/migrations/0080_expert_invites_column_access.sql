REVOKE ALL ON public.exp_invites FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, expert_id, created_at, expires_at, used_at, revoked_at) ON public.exp_invites TO authenticated;