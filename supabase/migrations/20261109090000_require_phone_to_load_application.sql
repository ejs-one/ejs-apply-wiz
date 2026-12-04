-- Close the PII leak in the continue-existing-application flow.
--
-- get_application_by_id_number() is executable by anon and hands back the whole
-- application record: learner details, both parents, every sibling, the
-- document paths and the declaration. The only thing it asked for was a learner
-- ID number, and ID numbers are not secret -- they are printed on reports, sent
-- in WhatsApp groups and printed on the applications themselves. Anyone who
-- could name an ID number could lift a family's details out of the database.
--
-- The ID number stays as the first factor, because the public form needs it to
-- find the application at all. It is now joined by the second factor the school
-- already holds: the parent/guardian cell phone number recorded on that
-- application. Both must be supplied, and both are checked here rather than in
-- the browser, because a check in the browser is a check nobody has to pass.
--
-- Comparison is on the last nine digits, digits only, so 072 123 4567,
-- 27721234567 and +27 72 123 4567 are one number. Nine digits is what is left
-- of a South African mobile after the trunk zero or the 27 country code is
-- dropped, and requiring that length stops an eight-digit guess matching an
-- eight-digit fragment of the stored value.
--
-- Nothing about existence is newly disclosed: the application's existence is
-- already shown by check_duplicate_application() to anyone typing the ID number
-- into the form, which is how the parent reaches this button in the first
-- place. What is withheld until the phone matches is everything else.
--
-- The one-argument signature is dropped rather than left in place with a
-- stricter body. A stale client calling the old shape gets "function does not
-- exist" and fails closed; an overload left behind would have to be trusted to
-- enforce the same rule forever.

CREATE OR REPLACE FUNCTION public.get_application_by_id_number(_id_number text, _phone text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb;
  given_digits text;
  stored_parent1 text;
  stored_parent2 text;
BEGIN
  IF _id_number IS NULL OR btrim(_id_number) = '' THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  given_digits := right(regexp_replace(coalesce(_phone, ''), '\D', '', 'g'), 9);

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
  WHERE a.learner->>'idNumber' = btrim(_id_number)
    AND a.deleted_at IS NULL
  ORDER BY a.submitted_at DESC
  LIMIT 1
  INTO result;

  IF result IS NULL THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  stored_parent1 := right(regexp_replace(coalesce(result->'parent1'->>'cellPhone', ''), '\D', '', 'g'), 9);
  stored_parent2 := right(regexp_replace(coalesce(result->'parent2'->>'cellPhone', ''), '\D', '', 'g'), 9);

  IF length(given_digits) < 9
     OR (stored_parent1 <> given_digits AND stored_parent2 <> given_digits) THEN
    -- The application exists but the caller could not prove they belong to it.
    -- verify_failed tells the form to ask for the number again instead of
    -- showing a generic failure; it discloses nothing that the duplicate banner
    -- above this button did not already disclose.
    RETURN jsonb_build_object('found', false, 'verify_failed', true);
  END IF;

  RETURN result;
END;
$$;

-- Retire the weak signature: a caller stuck on the old shape must fail closed.
REVOKE ALL ON FUNCTION public.get_application_by_id_number(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_application_by_id_number(text) FROM anon;
REVOKE ALL ON FUNCTION public.get_application_by_id_number(text) FROM authenticated;
DROP FUNCTION public.get_application_by_id_number(text);

-- The new one is for the public form, which runs without a login, and for a
-- signed-in parent doing the same thing.
REVOKE ALL ON FUNCTION public.get_application_by_id_number(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_application_by_id_number(text, text) TO anon, authenticated;
