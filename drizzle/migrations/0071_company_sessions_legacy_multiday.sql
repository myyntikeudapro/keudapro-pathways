CREATE OR REPLACE FUNCTION public.company_session_defects(p_programme jsonb)
 RETURNS text[]
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE e jsonb; ids text[]:='{}'; d text; a text; b text; k text; loc timestamp; ts timestamptz; open_rows boolean:=false;
BEGIN
 IF NOT coalesce(jsonb_exists(p_programme,'sessions'),false) THEN
  -- A programme saved before session lists: one start and end on the same day is its single session, a longer period still needs its sessions.
  IF ((p_programme->>'startsAt')::timestamptz AT TIME ZONE 'Europe/Helsinki')::date IS DISTINCT FROM ((p_programme->>'endsAt')::timestamptz AT TIME ZONE 'Europe/Helsinki')::date THEN RETURN ARRAY['sessions_unscheduled']; END IF;
  RETURN '{}'::text[];
 END IF;
 IF jsonb_typeof(p_programme->'sessions')<>'array' OR jsonb_array_length(p_programme->'sessions')>60 THEN RETURN ARRAY['sessions_invalid']; END IF;
 IF jsonb_array_length(p_programme->'sessions')=0 THEN RETURN ARRAY['sessions_unscheduled']; END IF;
 FOR e IN SELECT value FROM jsonb_array_elements(p_programme->'sessions') LOOP
  IF jsonb_typeof(e)<>'object' THEN RETURN ARRAY['sessions_invalid']; END IF;
  k:=e->>'id'; d:=e->>'date'; a:=e->>'start'; b:=e->>'end';
  IF k IS NULL OR k !~ '^[A-Za-z0-9_-]{1,40}$' OR k=ANY(ids)
     OR length(coalesce(e->>'title',''))>200 OR length(coalesce(e->>'location',''))>200 OR length(coalesce(e->>'note',''))>500
     OR (d IS NOT NULL AND d !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
     OR (a IS NOT NULL AND a !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
     OR (b IS NOT NULL AND b !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
     OR (a IS NOT NULL AND b IS NOT NULL AND b<=a) THEN RETURN ARRAY['sessions_invalid']; END IF;
  ids:=array_append(ids,k);
  IF d IS NOT NULL THEN PERFORM d::date; END IF;
  IF d IS NULL OR a IS NULL OR b IS NULL THEN open_rows:=true; CONTINUE; END IF;
  FOREACH k IN ARRAY ARRAY[a,b] LOOP
   loc:=(d||' '||k)::timestamp; ts:=loc AT TIME ZONE 'Europe/Helsinki';
   -- Nonexistent and ambiguous daylight-saving wall times are rejected.
   IF (ts AT TIME ZONE 'Europe/Helsinki')<>loc OR ((ts+interval '1 hour') AT TIME ZONE 'Europe/Helsinki')=loc OR ((ts-interval '1 hour') AT TIME ZONE 'Europe/Helsinki')=loc THEN RETURN ARRAY['sessions_invalid']; END IF;
  END LOOP;
 END LOOP;
 IF open_rows THEN RETURN ARRAY['sessions_unscheduled']; END IF;
 RETURN '{}'::text[];
EXCEPTION WHEN OTHERS THEN RETURN ARRAY['sessions_invalid'];
END $function$;