-- Staff authorization cull (Sunnydale 2026/2027)
--
-- REVISED after inspecting the live database.
--
-- Production has drifted well ahead of this repo's migration history: it already
-- contains app.raise_if_not(), public.record_fee_payment() and a fee_payments
-- ledger, and the live finance RPCs already enforce admin/clerk checks through
-- app.raise_if_not(). None of that appears in any local migration.
--
-- An earlier draft of this file redefined capture_fee_payment with three
-- arguments. That would NOT have replaced the live four-argument version --
-- CREATE OR REPLACE keys on the argument list -- it would have added an
-- overload. Because the client calls with named arguments while p_method
-- carries a default, the call would then have become ambiguous:
--
--   ERROR: function capture_fee_payment(p_account_no => text, p_amount => numeric,
--          p_notes => text) is not unique
--
-- meaning every fee capture would have failed. capture_fee_payment is therefore
-- left completely untouched: it is already restricted to admins and clerks and
-- already validates amount, method and account existence.
--
-- What this migration actually does:
--   1. toggle_fee_block_override -> admin only  (live: admin or clerk)
--   2. refresh_learner_balances  -> admin only  (live: admin or clerk)
--   3. drop the three clerk write policies
--
-- Both function bodies are rewritten from their LIVE definitions rather than
-- retyped, so unrelated logic cannot drift. Each edit asserts that the expected
-- guard text was present and raises if not, so this can never silently no-op.

-- ---------------------------------------------------------------------------
-- 1) toggle_fee_block_override -- admin only
-- ---------------------------------------------------------------------------
DO $do$
DECLARE
  v_def text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'toggle_fee_block_override';

  IF v_def IS NULL THEN
    RAISE EXCEPTION 'toggle_fee_block_override not found';
  END IF;

  IF position('public.is_admin(auth.uid()) OR public.is_clerk(auth.uid())' IN v_def) = 0 THEN
    RAISE EXCEPTION 'toggle_fee_block_override: expected admin-or-clerk guard not found';
  END IF;

  v_def := replace(
    v_def,
    'public.is_admin(auth.uid()) OR public.is_clerk(auth.uid())',
    'public.is_admin(auth.uid())'
  );

  EXECUTE v_def;
END
$do$;

-- ---------------------------------------------------------------------------
-- 2) refresh_learner_balances -- admin only
--    Bulk fee-ledger import. Only AdminFinancials calls this, with an admin JWT.
-- ---------------------------------------------------------------------------
DO $do$
DECLARE
  v_def text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'refresh_learner_balances';

  IF v_def IS NULL THEN
    RAISE EXCEPTION 'refresh_learner_balances not found';
  END IF;

  IF position('public.is_admin(auth.uid()) OR public.is_clerk(auth.uid())' IN v_def) = 0 THEN
    RAISE EXCEPTION 'refresh_learner_balances: expected admin-or-clerk guard not found';
  END IF;

  v_def := replace(
    v_def,
    'public.is_admin(auth.uid()) OR public.is_clerk(auth.uid())',
    'public.is_admin(auth.uid())'
  );

  EXECUTE v_def;
END
$do$;

-- ---------------------------------------------------------------------------
-- 3) Clerk RLS cull -- drop the clerk write policies.
--    Admins keep their own admin-only equivalents on both tables.
--    Reads are deliberately kept: a clerk must be able to locate a learner and
--    see the balance being collected against.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Admins and clerks can update enrolled_learners" ON public.enrolled_learners;
DROP POLICY IF EXISTS "Admins and clerks can insert learner_balances" ON public.learner_balances;
DROP POLICY IF EXISTS "Admins and clerks can update learner_balances" ON public.learner_balances;

-- ---------------------------------------------------------------------------
-- 4) Verify -- fail loudly rather than leave a half-applied cull behind.
-- ---------------------------------------------------------------------------
DO $verify$
DECLARE
  v_rec  record;
  v_acl  aclitem[];
  v_role bigint;
BEGIN
  FOR v_rec IN
    SELECT p.proname, pg_get_functiondef(p.oid) AS def
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('toggle_fee_block_override', 'refresh_learner_balances')
  LOOP
    IF position('is_clerk' IN v_rec.def) > 0 THEN
      RAISE EXCEPTION '% still references is_clerk', v_rec.proname;
    END IF;
    IF position('is_admin' IN v_rec.def) = 0 THEN
      RAISE EXCEPTION '% has no admin guard', v_rec.proname;
    END IF;
  END LOOP;

  FOR v_rec IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND policyname IN (
        'Admins and clerks can update enrolled_learners',
        'Admins and clerks can insert learner_balances',
        'Admins and clerks can update learner_balances'
      )
  LOOP
    RAISE EXCEPTION 'clerk write policy still present: %', v_rec.policyname;
  END LOOP;

  -- capture_fee_payment must keep exactly one signature: the live 4-argument
  -- version that delegates to record_fee_payment(). A second overload would
  -- make the client's named-argument call ambiguous.
  SELECT count(*) INTO v_role FROM (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'capture_fee_payment'
  ) s;
  IF v_role <> 1 THEN
    RAISE EXCEPTION 'capture_fee_payment has % overloads, expected exactly 1', v_role;
  END IF;
END
$verify$;
