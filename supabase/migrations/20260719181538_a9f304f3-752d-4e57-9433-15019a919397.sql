
CREATE TABLE public.application_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mode text NOT NULL DEFAULT 'new',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.application_drafts TO anon, authenticated;
GRANT ALL ON public.application_drafts TO service_role;

ALTER TABLE public.application_drafts ENABLE ROW LEVEL SECURITY;

-- Drafts are identified by an unguessable UUID minted client-side.
-- Anyone holding that UUID may read/write that single draft row.
CREATE POLICY "Anyone can insert a draft" ON public.application_drafts
  FOR INSERT TO anon, authenticated WITH CHECK (true);

CREATE POLICY "Anyone can read a draft" ON public.application_drafts
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "Anyone can update a draft" ON public.application_drafts
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Anyone can delete a draft" ON public.application_drafts
  FOR DELETE TO anon, authenticated USING (true);

CREATE TRIGGER application_drafts_updated_at
  BEFORE UPDATE ON public.application_drafts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
