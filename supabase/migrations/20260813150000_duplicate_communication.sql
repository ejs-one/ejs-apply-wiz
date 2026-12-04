-- Duplicate application handling: communicate that the most recent application is the
-- one taken into account, and that earlier ones have been set aside (kept on file for
-- admin visibility, but not processed).

-- check_duplicate_application now returns the most recent application (deterministic,
-- ordered by submitted_at DESC) plus a full list of duplicates with reference numbers,
-- submitted dates and which one is the most recent.
CREATE OR REPLACE FUNCTION public.check_duplicate_application(_id_number text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  matches jsonb;
  most_recent jsonb;
BEGIN
  SELECT coalesce(
    jsonb_agg(r.j ORDER BY r.submitted_at DESC),
    '[]'::jsonb
  )
  FROM (
    SELECT jsonb_build_object(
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
      'is_most_recent', false
    ) AS j,
    a.submitted_at
    FROM public.applications a
    WHERE a.learner->>'idNumber' = _id_number
      AND a.deleted_at IS NULL
  ) r
  INTO matches;

  IF matches IS NULL OR jsonb_array_length(matches) = 0 THEN
    RETURN jsonb_build_object('exists', false);
  END IF;

  matches = jsonb_set(matches, '{0,is_most_recent}', 'true');
  most_recent := matches->0;

  RETURN jsonb_build_object(
    'exists', true,
    'id', most_recent->>'id',
    'reference_number', most_recent->>'reference_number',
    'submitted_at', most_recent->>'submitted_at',
    'status', most_recent->>'status',
    'application_type', most_recent->>'application_type',
    'doc_complete', (most_recent->>'doc_complete')::boolean,
    'duplicates', matches
  );
END;
$$;

-- lookup_application_status now also reports sibling applications sharing the same ID number,
-- so parents can be told which application is being taken into account.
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
