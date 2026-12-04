-- Fee-balance refresh (Sunnydale 2026/2027)
-- Adds an idempotent server-side refresh of learner_balances from a bundled
-- ledger snapshot (posted by the refresh-fee-balances edge function), a
-- per-account "current balance" view, and clerk read access so the financial
-- tabs work for clerks as well as admins.
--
-- The refresh merge uses GREATEST for total_paid so that payments captured
-- in-app (capture_fee_payment) are preserved whenever a fresh ledger snapshot
-- is applied, while the ledger's own figures remain authoritative when higher.

-- 1) Clerks may read learner_balances (admins already have a SELECT policy)
CREATE POLICY "Clerks can read learner_balances"
  ON public.learner_balances FOR SELECT TO authenticated
  USING (public.is_admin(auth.uid()) OR public.is_clerk(auth.uid()));

-- 2) refresh_learner_balances RPC — apply one ledger snapshot (upsert on
--    account_no + as_of_date). Carries forward the account's best-known
--    total_paid (so captured payments survive newer snapshots), recomputes
--    balance as owing - paid, and links balances to enrolled_learners rows
--    by id_number where possible.
CREATE OR REPLACE FUNCTION public.refresh_learner_balances(
  p_rows jsonb,
  p_snapshot_date date DEFAULT CURRENT_DATE
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row jsonb;
  v_account text;
  v_surname text;
  v_first text;
  v_grade text;
  v_id text;
  v_owing numeric;
  v_paid numeric;
  v_balance numeric;
  v_source text;
  v_prior_paid numeric;
  v_upserted int := 0;
  v_linked int := 0;
BEGIN
  IF jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'p_rows must be a JSON array';
  END IF;

  FOR v_row IN SELECT * FROM jsonb_array_elements(p_rows) LOOP
    v_account := COALESCE(v_row->>'account_no', '');
    IF v_account = '' THEN CONTINUE; END IF;

    v_surname := COALESCE(v_row->>'surname', '');
    v_first   := COALESCE(v_row->>'first_name', '');
    v_grade   := COALESCE(v_row->>'grade', '');
    v_id      := COALESCE(v_row->>'id_number', '');
    v_owing   := COALESCE((v_row->>'total_owing')::numeric, 0);
    v_paid    := COALESCE((v_row->>'total_paid')::numeric, 0);
    v_source  := COALESCE(v_row->>'source_file', 'fee-ledger');

    -- Best-known paid amount from any earlier row for this account
    SELECT COALESCE(max(total_paid), 0)
    INTO v_prior_paid
    FROM public.learner_balances
    WHERE account_no = v_account AND as_of_date <= p_snapshot_date;

    -- Preserve captured payments: never write a smaller total_paid than we
    -- already carry for the account.
    v_paid := GREATEST(v_paid, v_prior_paid);
    v_balance := v_owing - v_paid;

    INSERT INTO public.learner_balances
      (account_no, surname, first_name, grade, class_name, id_number,
       enrolled_learner_id, total_owing, total_paid, balance, as_of_date, source_file)
    VALUES
      (v_account, v_surname, v_first, v_grade, NULL, NULLIF(v_id, ''),
       NULL, v_owing, v_paid, v_balance, p_snapshot_date, v_source)
    ON CONFLICT (account_no, as_of_date) DO UPDATE SET
      surname = EXCLUDED.surname,
      first_name = EXCLUDED.first_name,
      grade = EXCLUDED.grade,
      id_number = COALESCE(EXCLUDED.id_number, public.learner_balances.id_number),
      total_owing = EXCLUDED.total_owing,
      total_paid = GREATEST(EXCLUDED.total_paid, public.learner_balances.total_paid),
      balance = EXCLUDED.total_owing - GREATEST(EXCLUDED.total_paid, public.learner_balances.total_paid),
      source_file = EXCLUDED.source_file,
      updated_at = now();

    v_upserted := v_upserted + 1;
  END LOOP;

  -- Link any balances to enrolled learners — by id_number or by fee account
  -- (account_no was stamped onto enrolled_learners from the ledger earlier),
  -- so the admin/clerk balance views get working override toggles.
  UPDATE public.learner_balances lb
  SET enrolled_learner_id = el.id
  FROM public.enrolled_learners el
  WHERE lb.enrolled_learner_id IS NULL
    AND (
      (lb.id_number IS NOT NULL AND lb.id_number <> '' AND lower(trim(lb.id_number)) = lower(trim(el.id_number)))
      OR (lb.account_no IS NOT NULL AND el.account_no IS NOT NULL AND lb.account_no = el.account_no)
    );
  GET DIAGNOSTICS v_linked = ROW_COUNT;

  RETURN json_build_object(
    'snapshot_date', p_snapshot_date,
    'rows', v_upserted,
    'linked', v_linked
  );
END;
$$;

-- 3) Current balance view — the latest ledger row per fee account,
--    so totals/listings never double-count history rows.
CREATE OR REPLACE VIEW public.learner_fees_current AS
  SELECT DISTINCT ON (account_no)
    id,
    account_no,
    surname,
    first_name,
    grade,
    class_name,
    id_number,
    enrolled_learner_id,
    total_owing,
    total_paid,
    balance,
    as_of_date,
    source_file
  FROM public.learner_balances
  ORDER BY account_no, as_of_date DESC, created_at DESC;

-- 4) Clerks may read the current-balance view (invokes the base table policy)
--    Security note: the view queries learner_balances, whose RLS policies
--    now allow admins and clerks to SELECT, so no separate VIEW policy needed.