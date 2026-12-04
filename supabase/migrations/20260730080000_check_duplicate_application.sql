
-- RPC to check if an application already exists with the same learner ID number.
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
    'status', status::text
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
  SELECT to_jsonb(a.*)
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

-- Update an existing application submission (allows completing a previously started application)
CREATE OR REPLACE FUNCTION public.update_application_submission(
  _app_id uuid,
  _learner jsonb,
  _siblings jsonb,
  _parent1 jsonb,
  _parent2 jsonb,
  _file_paths jsonb,
  _declaration boolean,
  _status text,
  _flag_reasons text[]
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ref text;
BEGIN
  UPDATE public.applications
  SET
    learner = _learner,
    siblings = _siblings,
    parent1 = _parent1,
    parent2 = _parent2,
    file_paths = _file_paths,
    declaration = _declaration,
    status = _status::app_status,
    flag_reasons = _flag_reasons,
    submitted_at = now(),
    updated_at = now()
  WHERE id = _app_id AND deleted_at IS NULL
  RETURNING reference_number INTO ref;

  IF ref IS NULL THEN
    RETURN jsonb_build_object('error', 'Application not found or has been deleted');
  END IF;

  RETURN jsonb_build_object('reference_number', ref);
END;
$$;
