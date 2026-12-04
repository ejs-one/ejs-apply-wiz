-- 1. Application drafts: token-gated access via RPCs only
ALTER TABLE public.application_drafts ADD COLUMN IF NOT EXISTS draft_token text;

DROP POLICY IF EXISTS "Anyone can delete a draft" ON public.application_drafts;
DROP POLICY IF EXISTS "Anyone can insert a draft" ON public.application_drafts;
DROP POLICY IF EXISTS "Anyone can read a draft" ON public.application_drafts;
DROP POLICY IF EXISTS "Anyone can update a draft" ON public.application_drafts;

REVOKE ALL ON public.application_drafts FROM anon, authenticated;
GRANT ALL ON public.application_drafts TO service_role;

CREATE POLICY "Admins can read drafts" ON public.application_drafts
FOR SELECT TO authenticated USING (public.is_admin(auth.uid()));

CREATE OR REPLACE FUNCTION public.save_application_draft(_id uuid, _token text, _mode text, _payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE existing_token text;
BEGIN
  IF _token IS NULL OR length(_token) < 20 THEN
    RETURN jsonb_build_object('error', 'Invalid draft key');
  END IF;
  IF _mode NOT IN ('new','reapplication','late') THEN
    RETURN jsonb_build_object('error', 'Invalid mode');
  END IF;

  SELECT draft_token INTO existing_token FROM public.application_drafts WHERE id = _id;

  IF existing_token IS NULL AND NOT EXISTS (SELECT 1 FROM public.application_drafts WHERE id = _id) THEN
    INSERT INTO public.application_drafts (id, draft_token, mode, payload)
    VALUES (_id, _token, _mode, coalesce(_payload, '{}'::jsonb));
    RETURN jsonb_build_object('success', true);
  END IF;

  IF existing_token IS DISTINCT FROM _token THEN
    RETURN jsonb_build_object('error', 'Not authorised for this draft');
  END IF;

  UPDATE public.application_drafts
  SET mode = _mode, payload = coalesce(_payload, '{}'::jsonb), updated_at = now()
  WHERE id = _id;
  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.load_application_draft(_id uuid, _token text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('mode', d.mode, 'payload', d.payload)
  FROM public.application_drafts d
  WHERE d.id = _id AND d.draft_token IS NOT NULL AND d.draft_token = _token
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.delete_application_draft(_id uuid, _token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.application_drafts WHERE id = _id AND draft_token = _token;
  RETURN jsonb_build_object('success', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_application_draft(uuid, text, text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.load_application_draft(uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_application_draft(uuid, text) TO anon, authenticated;

-- 2. Applications: constrain public inserts
DROP POLICY IF EXISTS "Anyone can submit applications" ON public.applications;
CREATE POLICY "Public can submit valid applications" ON public.applications
FOR INSERT TO anon, authenticated
WITH CHECK (
  application_type IN ('new','reapplication','late')
  AND learner IS NOT NULL AND jsonb_typeof(learner) = 'object'
  AND parent1 IS NOT NULL AND jsonb_typeof(parent1) = 'object'
  AND deleted_at IS NULL
  AND deleted_by IS NULL
  AND decision_note IS NULL
  AND resolve_note IS NULL
  AND resolved_at IS NULL
  AND status IN ('standard','flagged')
);

-- 3. Storage: no public overwrite, restrict upload paths
DROP POLICY IF EXISTS "Anyone can replace application documents" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can upload application documents" ON storage.objects;

CREATE POLICY "Public can upload application documents to valid paths" ON storage.objects
FOR INSERT TO anon, authenticated
WITH CHECK (
  bucket_id = 'documents'
  AND (
    name ~ '^drafts/[0-9a-fA-F-]{36}/[A-Za-z0-9._-]+$'
    OR name ~ '^status-uploads/[A-Za-z0-9-]+/[A-Za-z0-9._-]+$'
    OR name ~ '^[0-9a-fA-F-]{36}/[A-Za-z0-9._-]+$'
  )
);

CREATE POLICY "Admins can replace documents" ON storage.objects
FOR UPDATE TO authenticated
USING (bucket_id = 'documents' AND public.is_admin(auth.uid()))
WITH CHECK (bucket_id = 'documents' AND public.is_admin(auth.uid()));

-- 4. Revoke EXECUTE on internal helper / trigger functions
REVOKE ALL ON FUNCTION public.update_updated_at_column() FROM anon, authenticated, public;
REVOKE ALL ON FUNCTION public.generate_reference_number() FROM anon, authenticated, public;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM anon, authenticated, public;
REVOKE ALL ON FUNCTION public.is_admin(uuid) FROM anon, public;
REVOKE ALL ON FUNCTION public.get_application_by_id_number(text) FROM public;
REVOKE ALL ON FUNCTION public.check_admin_whitelist(text) FROM public;
GRANT EXECUTE ON FUNCTION public.is_admin(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.check_admin_whitelist(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_application_by_id_number(text) TO anon, authenticated;