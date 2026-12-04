CREATE OR REPLACE FUNCTION public.get_reference_number(_app_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT reference_number FROM public.applications WHERE id = _app_id LIMIT 1
$$;