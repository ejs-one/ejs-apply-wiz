-- Expand sms_log.sms_type CHECK to include all template types plus 'test' sends
ALTER TABLE public.sms_log DROP CONSTRAINT sms_log_sms_type_check;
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
    'test'
  ));
