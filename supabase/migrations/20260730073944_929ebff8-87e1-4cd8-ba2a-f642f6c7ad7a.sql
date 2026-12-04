CREATE OR REPLACE FUNCTION public.lookup_application_status(_reference_number text)
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT json_build_object(
    'reference_number', a.reference_number,
    'learner_name', (a.learner->>'fullName'),
    'status', a.status::text,
    'application_type', a.application_type,
    'submitted_at', a.submitted_at,
    'decision_note', a.decision_note,
    'is_deleted', (a.deleted_at IS NOT NULL)
  )
  FROM public.applications a
  WHERE a.reference_number = _reference_number
  LIMIT 1
$function$;