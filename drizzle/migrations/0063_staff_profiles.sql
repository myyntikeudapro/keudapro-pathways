CREATE TABLE public.staff_profiles (
  user_id uuid PRIMARY KEY,
  display_name text CHECK (display_name IS NULL OR char_length(display_name) BETWEEN 1 AND 80),
  avatar text CHECK (avatar IS NULL OR (char_length(avatar) <= 120000 AND avatar ~ '^(data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+|/__l5e/assets-v1/[A-Za-z0-9._/-]+)$')),
  avatar_style text CHECK (avatar_style IS NULL OR avatar_style IN ('classic','wave','crop','glasses')),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.staff_profiles TO authenticated;
GRANT ALL ON public.staff_profiles TO service_role;
ALTER TABLE public.staff_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Workspace users read profiles" ON public.staff_profiles FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = (SELECT auth.uid())));
CREATE POLICY "Workspace users add own profile" ON public.staff_profiles FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = (SELECT auth.uid())));
CREATE POLICY "Workspace users edit own profile" ON public.staff_profiles FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = (SELECT auth.uid())))
  WITH CHECK (user_id = (SELECT auth.uid()));
INSERT INTO public.staff_profiles (user_id, display_name, avatar) VALUES
  ('af9d2416-a27e-418e-ad13-a806ffdaba33', 'Heikki Kallunki', '/__l5e/assets-v1/b68e0d70-1ffb-4d25-ba01-0e2d66500250/heikki-kallunki.jpg');