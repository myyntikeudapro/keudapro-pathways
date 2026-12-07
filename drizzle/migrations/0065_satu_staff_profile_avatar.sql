INSERT INTO public.staff_profiles (user_id, display_name, avatar)
VALUES ('00265ed7-e256-497c-81a4-dac0a1a2989c', 'Satu Vainio', '/__l5e/assets-v1/6b6012f2-f3d6-43d8-9e7e-ad55039ca417/satu-vainio.jpg')
ON CONFLICT (user_id) DO UPDATE
  SET display_name = COALESCE(public.staff_profiles.display_name, EXCLUDED.display_name),
      avatar = COALESCE(public.staff_profiles.avatar, EXCLUDED.avatar),
      updated_at = now();