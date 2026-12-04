-- Allow a parent to resubmit a rejected application after fixing their documents.
-- The application moves back to 'standard' (under review), the rejection note is
-- cleared and the submission timestamp is refreshed so it is treated as the most
-- recent application.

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
      submitted_at = now(),
      updated_at = now()
  WHERE id = app.id;

  RETURN jsonb_build_object('success', true, 'reference_number', app.reference_number);
END;
$$;

REVOKE ALL ON FUNCTION public.resubmit_application_by_reference(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resubmit_application_by_reference(text) TO anon, authenticated;

-- Include the application id in the status lookup so the client can trigger the
-- send-sms edge function (which keys off application_id) after a resubmission.
CREATE OR REPLACE FUNCTION public.lookup_application_status(_reference_number text)
RETURNS json
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT json_build_object(
    'id', a.id::text,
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
    ),
    'duplicates', CASE
      WHEN a.learner->>'idNumber' IS NOT NULL AND a.learner->>'idNumber' <> '' THEN (
        SELECT coalesce(
          jsonb_agg(jsonb_build_object(
            'id', b.id,
            'reference_number', b.reference_number,
            'submitted_at', b.submitted_at,
            'status', b.status::text,
            'is_most_recent', (b.submitted_at = (SELECT max(c.submitted_at) FROM public.applications c
                                                  WHERE c.learner->>'idNumber' = a.learner->>'idNumber'
                                                    AND c.deleted_at IS NULL))
          ) ORDER BY b.submitted_at DESC),
          '[]'::jsonb
        )
        FROM public.applications b
        WHERE b.learner->>'idNumber' = a.learner->>'idNumber'
          AND b.deleted_at IS NULL
      ) ELSE '[]'::jsonb
    END
  )
  FROM public.applications a
  WHERE a.reference_number = _reference_number
  LIMIT 1
$function$;

GRANT EXECUTE ON FUNCTION public.lookup_application_status(text) TO anon, authenticated;

-- SMS template for resubmissions.
INSERT INTO public.sms_templates (sms_type, template_text, description) VALUES
  ('resubmitted',
   'Sunnydale Secondary: Your application (Ref: {{refNumber}}) for {{learnerName}} has been resubmitted and is now under review again. Enquiries: 035 474 1236',
   'Sent when a parent resubmits a rejected application after fixing their documents')
ON CONFLICT (sms_type) DO NOTHING;
