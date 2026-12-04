-- Email log (Resend) -- Sunnydale 2026/2027
--
-- Audit trail for outbound application emails, mirroring sms_log. Written only
-- by the send-email edge function, which authenticates the caller as an admin
-- and resolves recipient addresses server-side from the applications table.
--
-- Note on policy: unlike the original 20260407165956 sms_log policies, there is
-- deliberately NO INSERT/UPDATE policy for anon or authenticated. Only the
-- service role (edge function) writes, and it bypasses RLS entirely. This
-- matches 20260407173216, which removed the open sms_log write policies.
--
-- email_type has no CHECK constraint on purpose: sms_log's equivalent had to be
-- dropped and recreated twice (20260816000000, 20260923100000) every time a new
-- template type was added.

CREATE TABLE public.email_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid REFERENCES public.applications(id) ON DELETE SET NULL,
  reference_number text,
  recipient text NOT NULL,
  subject text NOT NULL,
  message text NOT NULL,
  email_type text NOT NULL DEFAULT 'approved_notice',
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent', 'delivered', 'failed', 'unknown')),
  external_message_id text,
  error_details text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.email_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can read email_log"
  ON public.email_log FOR SELECT
  TO authenticated
  USING (public.is_admin(auth.uid()));

CREATE TRIGGER update_email_log_updated_at
  BEFORE UPDATE ON public.email_log
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_email_log_recipient ON public.email_log(recipient);
CREATE INDEX idx_email_log_reference ON public.email_log(reference_number);
CREATE INDEX idx_email_log_created_at ON public.email_log(created_at DESC);
CREATE INDEX idx_email_log_application ON public.email_log(application_id);
