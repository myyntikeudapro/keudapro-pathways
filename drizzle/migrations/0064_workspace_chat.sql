CREATE TABLE public.ws_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL DEFAULT auth.uid(),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ws_chat_messages_created_idx ON public.ws_chat_messages (created_at DESC);
CREATE INDEX ws_chat_messages_author_idx ON public.ws_chat_messages (author_id);
GRANT SELECT, INSERT, DELETE ON public.ws_chat_messages TO authenticated;
GRANT ALL ON public.ws_chat_messages TO service_role;
ALTER TABLE public.ws_chat_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read workspace chat" ON public.ws_chat_messages FOR SELECT TO authenticated
  USING ((SELECT public.is_editor_or_admin((SELECT auth.uid()))));
CREATE POLICY "Staff write own chat messages" ON public.ws_chat_messages FOR INSERT TO authenticated
  WITH CHECK (author_id = (SELECT auth.uid()) AND (SELECT public.is_editor_or_admin((SELECT auth.uid()))));
CREATE POLICY "Staff delete own chat messages" ON public.ws_chat_messages FOR DELETE TO authenticated
  USING (author_id = (SELECT auth.uid()) AND (SELECT public.is_editor_or_admin((SELECT auth.uid()))));

ALTER TABLE public.staff_profiles ADD COLUMN chat_read_at timestamptz;

ALTER PUBLICATION supabase_realtime ADD TABLE public.ws_chat_messages;