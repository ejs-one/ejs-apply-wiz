ALTER TABLE public.applications
  ADD COLUMN IF NOT EXISTS deleted_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS deleted_by uuid;

CREATE INDEX IF NOT EXISTS applications_deleted_at_idx ON public.applications (deleted_at);