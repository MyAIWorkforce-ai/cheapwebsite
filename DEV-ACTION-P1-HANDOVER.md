# Skillzy — Dev Action P1 Handover

**Date:** 2026-12-23
**For:** Toby's Skillzy ops agent (the one with Vercel + Supabase + GitHub access)
**Prepared by:** Claude Code session (Opus 4.7)
**Audit source:** `Skillzy_Dev_Action_Doc_2026-12-21.docx`

---

## 1. Why this doc exists

The 2026-12-21 Dev Action audit flagged three P1 items (security, sample
listings, broken links). Two separate attempts to fix them from the
Claude Code session caused outages (24h and 1h respectively) because:

- Local `next build` passed.
- Vercel's build pipeline ALSO reported "success".
- But a **runtime** path (a dynamic route, or ISR regeneration, or a code path
  that only runs on a real user request) threw at request time and
  returned 500.

The Claude Code session cannot pull Vercel runtime logs from inside its
container, so it cannot see *which path* 500'd without you helping.

That is what this handover is for. **Primary job: get the runtime logs
for the failed deploy and report them back.** Secondary: if you're
comfortable with the stack, drive the three P1 items end-to-end.

---

## 2. Current state (safe baseline)

- **Live branch:** `claude/build-skillzy-website-MIbCF`
- **HEAD:** `57cd756` — a clean revert back to `8daa584` (Wise removal)
- **skillzy.ai status:** serving 200 as of 2026-12-22 21:00 AEDT. Toby confirmed 120 listings showing.
- **Vercel project:** `skillzyai` (apex pinned to this branch, deploys as Production)
- **Supabase project:** `pbcfhpemrrxpshxfhhad`

---

## 3. The failing deploy — PRIMARY TASK

Get the runtime logs for this Vercel deployment and send them (or the key error line) back to Toby:

- **Deployment ID:** `dpl_BsVfdBMaczAroHoASVuSn2ZJzbFM`
- **Commit:** `0b011b0` ("SKZ-07: unpublish 49 sample/demo listings")
- **Preview URL:** `https://skillzyai-hqz885iar-my-ai-workforce.vercel.app`
- **Vercel's own reported status:** "failure" with no build error visible in GitHub — the failure was at **runtime**, not build.

### Two ways to get the logs

**A. Vercel dashboard (fastest, no CLI)**
1. Go to vercel.com → `skillzyai` project → Deployments.
2. Find the deploy with commit `0b011b0` from 2026-12-21 (will be marked "Error" or "Failed").
3. Click it. Pick the "Runtime Logs" tab (not "Build Logs").
4. Screenshot or copy the first ~20 lines of red output, especially anything with a stack trace mentioning `/page`, `shelfFor`, `guides`, or a path like `/app/page.js`.
5. Also look at the "Functions" tab for any function that shows a 5xx rate.

**B. Vercel CLI**
```
npm i -g vercel
vercel login                      # link your Vercel account
vercel link                       # link to the skillzyai project
vercel inspect dpl_BsVfdBMaczAroHoASVuSn2ZJzbFM --logs
```
Paste the resulting log output (especially stderr lines) back to Toby.

### What the Claude session already knows

- `next build` locally passed cleanly, including prerendering `/`.
- The second attempt (`2a97033`) added a guard on the `guides[]` array and still 500'd — so the failure is NOT in the Guides shelf of `app/page.tsx`.
- Suspected cause: `lib/listings.ts → liveDbProducts()` or `resolveProduct()` (both query Supabase `listings` + `profiles`) or `lib/catalog.ts` module-scope evaluation. Runtime logs will confirm.

---

## 4. The three open P1 items

All three are safe to attempt **only after the 500 cause is known and fixed**. In priority order:

### 4.1 SKZ-07 — Unpublish 49 sample listings

- **What:** 49 hardcoded demo listings in `lib/catalog.ts` + `lib/catalog-seed.ts` are visible on `/marketplace`, look real, and could accept payment with no files behind them.
- **The attempted fix (commit `0b011b0`):** change `lib/catalog.ts:904` from
  ```
  export const products: Product[] = [...baseProducts, ...seedProducts]
  ```
  to a filter that excludes `sample: true`:
  ```
  const allProducts: Product[] = [...baseProducts, ...seedProducts]
  export const products: Product[] = allProducts.filter((p) => !p.sample)
  export const _allProductsIncludingSamples: Product[] = allProducts
  ```
- **Why it broke:** all 3 Guides in `baseProducts` are flagged `sample: true`, so `products` has zero Guides. The homepage (`app/page.tsx` line 420) accesses `guides[0].featured` unguarded → 500.
- **Backup branch:** `audit-work-backup-2026-12-21` has the original attempt.
- **Verify after fix:** `/marketplace` card count drops from 120 → 71.

### 4.2 SKZ-04 / SKZ-06 / SKZ-12 — Broken chip links + real 404s

- **What:** 81 of 117 "Compatible with" chips on listing detail pages link to `/platforms/<label.toLowerCase()>` which doesn't match the real platform slugs. Four platform pages are entirely missing: `/platforms/cursor`, `/platforms/windsurf`, `/platforms/claude-code`, `/claude-skills`. Unknown URLs return 200 instead of 404.
- **Files to change:**
  - `app/marketplace/[id]/page.tsx` line 236: use `nicheSlug(platform)` instead of `platform.toLowerCase()`.
  - `lib/content.ts`: add Cursor, Windsurf, Claude Code, Claude Skills entries to `getAllPlatforms()`.
  - `app/platforms/[platform]/page.tsx`: `generateStaticParams()` already uses the platform list, so adding entries there wires up those 4 URLs automatically.
  - For unknown slugs returning 200: confirm `notFound()` is called when `getPlatform()` returns null (it already is at line 50 — the audit may be seeing cached pages).
- **Verify after fix:** crawl all chip links on `/marketplace/[id]` pages — zero 404s. `/platforms/cursor`, `/windsurf`, `/claude-code` return real pages. `/platforms/nonexistent` returns HTTP 404.

### 4.3 NEW-01 — Lock down profile payout columns

- **What:** `profiles.stripe_account_id` and the dormant `wise_recipient_*` columns are readable by anon via Supabase REST. Should only be readable by the service role.
- **The attempted fix (backup branch `audit-work-backup-2026-12-21`, commits `6cb338a` + `a0ec503`):** switch 3 anon-client queries to `createServiceClient()`, then run `db/migrations/015-profiles-lock-payout-columns.sql`.
- **Why it broke on 2026-12-21:** one of the three queries (`app/dashboard/payouts/page.tsx`) had a path not caught by `next build` — a dynamic route only exercised by signed-in users. The column lockdown then blocked anon from the dashboard entirely.
- **Current state:** `015-REMEDY-unlock-profiles.sql` was run by Toby to restore anon access. The remedy file is still in the repo — **do not re-run the lockdown SQL until the code fix is in AND tested signed-in on Preview**.
- **Verify after fix:**
  1. Cherry-pick `a0ec503` from `audit-work-backup-2026-12-21`.
  2. Deploy to Preview, sign in as a creator, load `/dashboard` and `/dashboard/payouts`.
  3. If both load, run `015-profiles-lock-payout-columns.sql` in Supabase SQL editor.
  4. Delete `db/migrations/015-REMEDY-unlock-profiles.sql`.
  5. Confirm with: `select grantee, column_name from information_schema.column_privileges where table_name='profiles' and column_name in ('stripe_account_id', 'wise_recipient_id') and privilege_type='SELECT';` — should show only `service_role`, never `anon` or `authenticated`.

---

## 5. Access you need

- **Vercel:** project `skillzyai` (toby@myaiworkforce.ai login).
- **Supabase:** project `pbcfhpemrrxpshxfhhad` (same login).
- **GitHub:** `MyAIWorkforce-ai/cheapwebsite`, branch `claude/build-skillzy-website-MIbCF`.
- **Backup branch to cherry-pick from:** `audit-work-backup-2026-12-21`.

---

## 6. Reporting back

When you have the runtime log output (or a fix merged), post it as a
short message to Toby with:
- Which deploy you pulled logs for
- The first stack trace line
- Your read of the cause
- Whether you're attempting a fix, or want the Claude session to take it from there

Do NOT re-attempt any of the three P1 items blind. Runtime logs first,
then fix, then verify on Preview before letting it hit Production.

---

## 7. Appendix — recent commit history on the live branch

```
57cd756 Revert "SKZ-07: unpublish 49 sample/demo listings"      ← current HEAD
b8d586b Revert "homepage: guard Guides shelf"
2a97033 homepage: guard Guides shelf (reverted — still 500'd)
0b011b0 SKZ-07: unpublish 49 sample/demo listings (reverted — 500'd)
8daa584 remove wise — stripe-only for sales + seller payouts    ← last known-good
6c13766 docs: Vercel production-branch runbook
7569eb7 add remedy SQL to reverse the profiles column lockdown
5ac2b6c fix 5 audit P1/P2s                                      ← pre-NEW-01
```

End of handover.
