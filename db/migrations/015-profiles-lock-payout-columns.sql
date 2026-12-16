-- 015-profiles-lock-payout-columns.sql
--
-- NEW-01 from the 2026-12-14 audit:
-- The RLS policy `profiles_read_all USING (true)` on public.profiles
-- lets anon (public anon key, present in the site JS bundle) read
-- every column on every row, including creator payout data:
--   - stripe_account_id        (13 rows exposed on 14 Dec)
--   - wise_recipient_name      (3 rows)
--   - wise_recipient_email     (1 row)
--   - wise_recipient_details   (2 rows — bank-account JSON, IBAN etc.)
--   - wise_recipient_id
--   - wise_recipient_country
--   - wise_recipient_currency
--   - payout_method
--   - payout_method_updated_at
--
-- Fix: switch anon + authenticated to column-level grants on profiles.
-- They can only SELECT the columns the public site actually needs
-- (identity + Stripe-payout readiness boolean). The sensitive columns
-- are still readable server-side via the service_role key (which
-- bypasses grants + RLS), so webhooks, crons, fulfillment, admin
-- pages, and the Wise payouts cron are unaffected.
--
-- The existing `profiles_read_all` policy stays — it's the column
-- grants that now cap what gets returned.
--
-- Column-level grants are PER-COLUMN. If a future column (e.g. a
-- new banking field) needs to stay private, do NOT grant it below.
-- If a new public column is added, ADD it to the SELECT grant list.

-- 1. Revoke blanket SELECT on profiles from both public roles.
revoke select on public.profiles from anon;
revoke select on public.profiles from authenticated;

-- 2. Grant SELECT only on the safe, identity-only columns.
--    Keep this list in strict sync with what the public pages read.
grant select (
  id,
  handle,
  name,
  bio,
  avatar_url,
  created_at,
  -- UI displays a Stripe/Wise badge next to listings so buyers can
  -- see "this creator is set up to receive payouts". The booleans
  -- below are intentionally safe to expose — they don't reveal
  -- bank details, just readiness.
  stripe_payouts_enabled
) on public.profiles to anon;

grant select (
  id,
  handle,
  name,
  bio,
  avatar_url,
  created_at,
  stripe_payouts_enabled
) on public.profiles to authenticated;

-- 3. UPDATE/INSERT already gated to row owner by the existing
--    profiles_owner_update / profiles_owner_insert policies; no
--    column change needed there.
--
-- 4. service_role is unaffected: it bypasses both RLS and grants.
--    Everything under lib/supabase/server.ts::createServiceClient()
--    (webhooks, cron jobs, fulfillment, admin tooling) keeps working.

-- Smoke test after apply (run as anon — Supabase SQL editor "Run as
-- anon" or `curl` with the anon key):
--   select id, name from public.profiles limit 1;            -- OK
--   select stripe_account_id from public.profiles limit 1;   -- 42501 permission denied for column
--   select wise_recipient_details from public.profiles limit 1;  -- 42501 permission denied
--
-- After this migration the 2 creators whose Wise bank details were
-- exposed (per the 14 Dec audit count) should be told. Values were
-- never read by the auditor — only counted via NOT NULL filters —
-- but anyone who hit the REST endpoint before this ran could have
-- read them in full.
