-- REMEDY — restore original (permissive) SELECT access on profiles
--
-- Use this IF AND ONLY IF db/migrations/015-profiles-lock-payout-columns.sql
-- was applied to Supabase and you now need to roll it back — for example
-- because /dashboard/payouts started 500ing for signed-in creators and
-- you've rolled the code back below commit 6cb338a.
--
-- Known trade-off: once this runs, the public anon key can read every
-- profile column again (including Wise bank details + Stripe account
-- IDs) exactly like the state the 2026-12-14 audit flagged in NEW-01.
-- Use only as a stop-gap. The real fix is re-applying the lockdown AFTER
-- the dashboard/payouts + dashboard/page code paths have been patched
-- to use the service-role client (that work is preserved on branch
-- audit-work-backup-2026-12-21 for later re-landing).
--
-- To run: Supabase Dashboard → SQL Editor → paste → Run.

grant select on public.profiles to anon;
grant select on public.profiles to authenticated;

-- Smoke test (run as anon in the SQL editor):
--   select stripe_account_id from public.profiles limit 1;
-- Should return a row (or null), not "42501 permission denied".
