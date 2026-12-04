-- Proof-of-payment SMS: ask the parent/guardian to upload proof of payment of
-- the R2700 registration fee before the application is finalised.
--
-- Sent from the existing admin SMS dialogs (application detail, batch SMS and
-- SMS test) using the new 'payment_required' type. {{applicationLink}} points at
-- the status-lookup page, which already exposes the 'proofOfPayment' upload
-- ("Proof of R2700 Re-registration Deposit").

-- 1) Allow the new SMS type in sms_log
ALTER TABLE public.sms_log DROP CONSTRAINT IF EXISTS sms_log_sms_type_check;
ALTER TABLE public.sms_log
  ADD CONSTRAINT sms_log_sms_type_check
  CHECK (sms_type IN (
    'submission',
    'approved',
    'rejected',
    'duplicate_notice',
    'late_submission',
    'reapp_approved',
    'reapp_rejected',
    'reapp_submission',
    'resubmitted',
    'referral_submission',
    'referral_accepted',
    'payment_required',
    'test'
  ));

-- 2) Seed the template (editable from Admin > SMS Templates)
INSERT INTO public.sms_templates (sms_type, template_text, description) VALUES
  ('payment_required',
   'Sunnydale Secondary: {{learnerName}} ({{refNumber}}) - before your application can be finalised, upload proof of payment of the R2700 registration fee here: {{applicationLink}} Enquiries: 035 474 1236',
   'Sent to the parent/guardian asking them to upload proof of payment of the R2700 registration fee before the application is finalised')
ON CONFLICT (sms_type) DO NOTHING;
