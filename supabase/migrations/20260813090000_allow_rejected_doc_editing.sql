
-- Allow rejected applications to be edited only when all required documents are uploaded.
-- Adds a doc_complete flag to the duplicate-check and application-lookup RPCs so the
-- public form can decide whether a rejected application may be edited.

CREATE OR REPLACE FUNCTION public.check_duplicate_application(_id_number text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'exists', true,
    'id', id,
    'reference_number', reference_number,
    'submitted_at', submitted_at,
    'status', status::text,
    'application_type', application_type::text,
    'doc_complete',
      CASE WHEN application_type = 'reapplication' THEN
        COALESCE(file_paths->>'proofOfResidence', '') <> ''
      ELSE
        COALESCE(file_paths->>'birthCertificate', '') <> ''
        AND COALESCE(file_paths->>'term2Report', '') <> ''
        AND COALESCE(file_paths->>'proofOfResidence', '') <> ''
        AND COALESCE(file_paths->>'idDocuments', '') <> ''
      END
  )
  FROM public.applications
  WHERE learner->>'idNumber' = _id_number
    AND deleted_at IS NULL
  LIMIT 1
  INTO result;

  IF result IS NULL THEN
    RETURN jsonb_build_object('exists', false);
  END IF;

  RETURN result;
END;
$$;

-- Fetch full application by ID number (for continuing an existing application)
CREATE OR REPLACE FUNCTION public.get_application_by_id_number(_id_number text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'found', true,
    'id', a.id,
    'reference_number', a.reference_number,
    'submitted_at', a.submitted_at,
    'status', a.status::text,
    'application_type', a.application_type::text,
    'doc_complete',
      CASE WHEN a.application_type = 'reapplication' THEN
        COALESCE(a.file_paths->>'proofOfResidence', '') <> ''
      ELSE
        COALESCE(a.file_paths->>'birthCertificate', '') <> ''
        AND COALESCE(a.file_paths->>'term2Report', '') <> ''
        AND COALESCE(a.file_paths->>'proofOfResidence', '') <> ''
        AND COALESCE(a.file_paths->>'idDocuments', '') <> ''
      END,
    'learner', a.learner,
    'siblings', a.siblings,
    'parent1', a.parent1,
    'parent2', a.parent2,
    'file_paths', a.file_paths,
    'declaration', a.declaration
  )
  FROM public.applications a
  WHERE a.learner->>'idNumber' = _id_number
    AND a.deleted_at IS NULL
  ORDER BY a.submitted_at DESC
  LIMIT 1
  INTO result;

  IF result IS NULL THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  RETURN result;
END;
$$;
