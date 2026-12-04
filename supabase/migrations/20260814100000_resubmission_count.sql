-- Track resubmitted (edited) applications so the admin dashboard can list them
-- in a dedicated tab. resubmission_count is incremented each time a rejected
-- application is resubmitted after the parent fixed their documents.

ALTER TABLE public.applications
  ADD COLUMN IF NOT EXISTS resubmission_count integer NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.resubmit_application_by_reference(_reference_number text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  app public.applications;
  docs_required text[];
BEGIN
  SELECT * INTO app FROM public.applications
  WHERE reference_number = _reference_number
  LIMIT 1;

  IF app.id IS NULL THEN
    RETURN jsonb_build_object('error', 'Application not found');
  END IF;

  IF app.deleted_at IS NOT NULL THEN
    RETURN jsonb_build_object('error', 'This application is no longer on file');
  END IF;

  IF app.status = 'approved' THEN
    RETURN jsonb_build_object('error', 'This application has already been approved and finalised');
  END IF;

  IF app.status <> 'rejected' THEN
    RETURN jsonb_build_object('error', 'Only a rejected application can be resubmitted');
  END IF;

  IF app.application_type = 'reapplication' THEN
    docs_required := ARRAY['proofOfResidence'];
  ELSIF app.application_type = 'late' THEN
    docs_required := ARRAY['term2Report'];
  ELSE
    docs_required := ARRAY['birthCertificate','term2Report','proofOfResidence','idDocuments'];
  END IF;

  IF NOT (
    SELECT bool_and(coalesce(app.file_paths->>k, '') <> '')
    FROM unnest(docs_required) AS k(k)
  ) THEN
    RETURN jsonb_build_object('error', 'Missing required documents. Please upload all required documents before submitting.');
  END IF;

  UPDATE public.applications
  SET status = 'standard',
      decision_note = NULL,
      flag_reasons = NULL,
      verification_checklist = jsonb_build_object('datesVerified', false, 'authenticityVerified', false, 'feesAcknowledged', false),
      resubmission_count = resubmission_count + 1,
      submitted_at = now(),
      updated_at = now()
  WHERE id = app.id;

  RETURN jsonb_build_object('success', true, 'reference_number', app.reference_number);
END;
$$;

REVOKE ALL ON FUNCTION public.resubmit_application_by_reference(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resubmit_application_by_reference(text) TO anon, authenticated;
