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
    'is_deleted', (a.deleted_at IS NOT NULL),
    'documents', (
      SELECT coalesce(jsonb_object_agg(k, true), '{}'::jsonb)
      FROM jsonb_each_text(a.file_paths) AS t(k, v)
      WHERE v IS NOT NULL AND v <> ''
    )
  )
  FROM public.applications a
  WHERE a.reference_number = _reference_number
  LIMIT 1
$function$;

CREATE OR REPLACE FUNCTION public.attach_application_document(
  _reference_number text,
  _doc_key text,
  _storage_path text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  app public.applications;
BEGIN
  IF _doc_key NOT IN ('birthCertificate','term2Report','proofOfResidence','idDocuments','proofOfPayment') THEN
    RETURN jsonb_build_object('error', 'Unknown document type');
  END IF;

  SELECT * INTO app FROM public.applications
  WHERE reference_number = _reference_number LIMIT 1;

  IF app.id IS NULL THEN
    RETURN jsonb_build_object('error', 'Application not found');
  END IF;

  IF app.deleted_at IS NOT NULL THEN
    RETURN jsonb_build_object('error', 'This application is no longer on file');
  END IF;

  IF app.status IN ('approved','rejected') THEN
    RETURN jsonb_build_object('error', 'This application has already been finalised');
  END IF;

  UPDATE public.applications
  SET file_paths = coalesce(file_paths, '{}'::jsonb) || jsonb_build_object(_doc_key, _storage_path),
      updated_at = now()
  WHERE id = app.id;

  RETURN jsonb_build_object('success', true);
END;
$function$;

REVOKE ALL ON FUNCTION public.attach_application_document(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.attach_application_document(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_application_status(text) TO anon, authenticated;