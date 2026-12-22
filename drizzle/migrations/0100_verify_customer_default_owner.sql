-- Isolated regression checks: exercise the actual trigger without adding any customer.
CREATE TEMP TABLE account_owner_test (id integer PRIMARY KEY, owner_id uuid) ON COMMIT DROP;
CREATE TRIGGER test_account_owner BEFORE INSERT OR UPDATE ON account_owner_test
FOR EACH ROW EXECUTE FUNCTION public.crm_default_account_owner();
DO $$
DECLARE hk uuid := 'af9d2416-a27e-418e-ad13-a806ffdaba33'; other uuid; result uuid; rejected boolean := false;
BEGIN
  INSERT INTO account_owner_test VALUES (1, NULL) RETURNING owner_id INTO result;
  IF result IS DISTINCT FROM hk THEN RAISE EXCEPTION 'TEST: missing owner on creation'; END IF;
  UPDATE account_owner_test SET owner_id=NULL WHERE id=1 RETURNING owner_id INTO result;
  IF result IS DISTINCT FROM hk THEN RAISE EXCEPTION 'TEST: missing owner on update'; END IF;
  SELECT user_id INTO other FROM public.user_roles WHERE role IN ('admin','editor') AND user_id<>hk ORDER BY user_id LIMIT 1;
  IF other IS NULL THEN RAISE EXCEPTION 'TEST: named owner fixture unavailable'; END IF;
  INSERT INTO account_owner_test VALUES (2, other) RETURNING owner_id INTO result;
  IF result IS DISTINCT FROM other THEN RAISE EXCEPTION 'TEST: named owner on creation'; END IF;
  UPDATE account_owner_test SET id=id WHERE id=2 RETURNING owner_id INTO result;
  IF result IS DISTINCT FROM other THEN RAISE EXCEPTION 'TEST: existing named owner must remain'; END IF;
  BEGIN
    INSERT INTO account_owner_test VALUES (3, '00000000-0000-0000-0000-000000000000');
  EXCEPTION WHEN SQLSTATE '22023' THEN
    IF SQLERRM <> 'INVALID_ACCOUNT_OWNER' THEN RAISE; END IF;
    rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'TEST: invalid owner accepted'; END IF;
  RAISE NOTICE 'Account-owner regression checks passed (5)';
END $$;
