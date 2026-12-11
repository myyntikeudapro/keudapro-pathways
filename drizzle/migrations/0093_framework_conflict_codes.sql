DO $$
DECLARE r record; def text;
BEGIN
  FOR r IN SELECT p.oid FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('crm_framework_save', 'crm_framework_order') LOOP
    def := pg_get_functiondef(r.oid);
    def := replace(def, $q$RAISE EXCEPTION 'FRAMEWORK_STALE' USING ERRCODE = '40001'$q$, $q$RAISE EXCEPTION 'FRAMEWORK_STALE' USING ERRCODE = 'P0001'$q$);
    def := replace(def, $q$RAISE EXCEPTION 'FRAMEWORK_PRICES_CHANGED' USING ERRCODE = '40001'$q$, $q$RAISE EXCEPTION 'FRAMEWORK_PRICES_CHANGED' USING ERRCODE = 'P0001'$q$);
    EXECUTE def;
  END LOOP;
END $$;