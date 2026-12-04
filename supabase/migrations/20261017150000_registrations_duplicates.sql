-- Add constraint to prevent duplicate registrations per learner ID number
ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS learner_id_number_norm text
  GENERATED ALWAYS AS (
    lower(trim(COALESCE(form_data->>'learnerIdNumber', form_data->>'idNumber', '')))
  ) STORED;

-- Remove existing duplicates, keeping the most recent registration per learner ID
DELETE FROM public.registrations r1
WHERE EXISTS (
  SELECT 1 FROM public.registrations r2
  WHERE r2.learner_id_number_norm = r1.learner_id_number_norm
    AND r2.learner_id_number_norm <> ''
    AND r2.created_at > r1.created_at
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_registrations_learner_id_unique
  ON public.registrations (learner_id_number_norm)
  WHERE learner_id_number_norm <> '';

CREATE INDEX IF NOT EXISTS idx_registrations_learner_id_norm
  ON public.registrations (learner_id_number_norm);
