
-- Remove public SELECT on admin_whitelist
DROP POLICY IF EXISTS "Anyone can read whitelist" ON public.admin_whitelist;

-- Admins can read whitelist (for admin settings page if needed)
CREATE POLICY "Admins can read whitelist"
  ON public.admin_whitelist FOR SELECT
  TO authenticated
  USING (public.is_admin(auth.uid()));

-- Secure RPC to check if an email is whitelisted (returns boolean only)
CREATE OR REPLACE FUNCTION public.check_admin_whitelist(_email text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_whitelist
    WHERE email = lower(trim(_email))
  )
$$;
