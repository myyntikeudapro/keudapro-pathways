CREATE FUNCTION public.crm_one_line(t text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $f$
  SELECT nullif(regexp_replace(trim(t), '\s*[\r\n]+\s*', '; ', 'g'), '')
$f$;
REVOKE ALL ON FUNCTION public.crm_one_line(text) FROM PUBLIC, anon, authenticated;

ALTER TABLE public.crm_source_documents DROP CONSTRAINT crm_source_documents_kind_check;
ALTER TABLE public.crm_source_documents ADD CONSTRAINT crm_source_documents_kind_check CHECK (kind IN ('pdf','email','call','attachment'));

-- Patches the two import functions in place; every replacement must hit exactly, otherwise the migration fails.
DO $do$
DECLARE
  d text; n text; r text[];
  offer_patches text[][] := ARRAY[
    ARRAY[$q$content text; pay text; res jsonb;$q$, $q$content text; pay text; res jsonb; d1 date; d2 date;$q$],
    ARRAY[$q$  total := round(price * impl, 2);$q$, $q$  total := round(price * impl, 2);
  IF nullif(p->>'starts_on','') IS NOT NULL THEN
    IF p->>'starts_on' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'DATES_INVALID'; END IF;
    d1 := (p->>'starts_on')::date;
  END IF;
  IF nullif(p->>'ends_on','') IS NOT NULL THEN
    IF p->>'ends_on' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'DATES_INVALID'; END IF;
    d2 := (p->>'ends_on')::date;
  END IF;
  IF d2 IS NOT NULL AND (d1 IS NULL OR d2 < d1) THEN RAISE EXCEPTION 'DATES_INVALID'; END IF;
  IF length(coalesce(p->>'content','')) > 4000 OR length(coalesce(p->>'terms','')) > 2000
     OR greatest(length(coalesce(p->>'schedule','')), length(coalesce(p->>'participants','')), length(coalesce(p->>'target_group','')),
                 length(coalesce(p->>'location','')), length(coalesce(p->>'trainer_wish','')), length(coalesce(p->>'goals','')),
                 length(coalesce(p->>'other_requests','')), length(coalesce(p->>'payment_terms',''))) > 1000 THEN
    RAISE EXCEPTION 'DETAILS_TOO_LONG';
  END IF;$q$],
    ARRAY[$q$'Toivottu ajankohta: '||nullif(trim(p->>'preferred_timing'),''), 'Yhteyshenkilön rooli: '||nullif(trim(p->>'contact_role'),''));$q$,
          $q$'Toivottu ajankohta: '||nullif(trim(p->>'preferred_timing'),''),
    'Päivät ja kellonajat: '||public.crm_one_line(p->>'schedule'), 'Osallistujia: '||public.crm_one_line(p->>'participants'),
    'Kohderyhmä: '||public.crm_one_line(p->>'target_group'), 'Paikka ja tilat: '||public.crm_one_line(p->>'location'),
    'Kouluttajatoive: '||public.crm_one_line(p->>'trainer_wish'), 'Tavoite: '||public.crm_one_line(p->>'goals'),
    'Muut toiveet: '||public.crm_one_line(p->>'other_requests'), 'Yhteyshenkilön rooli: '||nullif(trim(p->>'contact_role'),''),
    E'\nSisältö:\n'||nullif(trim(p->>'content'),''));$q$],
    ARRAY[$q$WHEN 'installments' THEN 'Laskutus osissa' END;$q$, $q$WHEN 'installments' THEN 'Laskutus osissa' END;
  pay := coalesce(public.crm_one_line(p->>'payment_terms'), pay);$q$],
    ARRAY[$q$billing_installments,imported)$q$, $q$billing_installments,imported,starts_on,ends_on,terms)$q$],
    ARRAY[$q$pay,mode,inst,true)$q$, $q$pay,mode,inst,true,d1,d2,nullif(trim(p->>'terms'),''))$q$]
  ];
  source_patches text[][] := ARRAY[
    ARRAY[$q$jsonb_array_length(p_sources) NOT BETWEEN 1 AND 3$q$, $q$jsonb_array_length(p_sources) NOT BETWEEN 1 AND 4$q$],
    ARRAY[$q$k NOT IN ('pdf','email','call')$q$, $q$k NOT IN ('pdf','email','call','attachment')$q$]
  ];
BEGIN
  d := pg_get_functiondef('public.crm_import_offer(jsonb,text)'::regprocedure);
  FOREACH r SLICE 1 IN ARRAY offer_patches LOOP
    IF (length(d) - length(replace(d, r[1], ''))) <> length(r[1]) THEN RAISE EXCEPTION 'crm_import_offer patch target not unique: %', left(r[1], 60); END IF;
    d := replace(d, r[1], r[2]);
  END LOOP;
  EXECUTE d;
  n := pg_get_functiondef('public.crm_import_offer_with_sources(jsonb,text,jsonb,jsonb)'::regprocedure);
  FOREACH r SLICE 1 IN ARRAY source_patches LOOP
    IF (length(n) - length(replace(n, r[1], ''))) <> length(r[1]) THEN RAISE EXCEPTION 'crm_import_offer_with_sources patch target not unique: %', left(r[1], 60); END IF;
    n := replace(n, r[1], r[2]);
  END LOOP;
  EXECUTE n;
END $do$;