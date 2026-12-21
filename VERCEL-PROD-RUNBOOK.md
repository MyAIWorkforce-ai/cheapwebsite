# Skillzy — Vercel Production Branch + Cleanup Runbook

*Operational runbook for the Skillzy ops agent (connected to Vercel).
Fixes audit items NEW-03, NEW-07, and SKZ-02 from the 2026-12-14
website audit. Last updated: 2026-12-21.*

---

## 1. What this doc is

Toby owns Skillzy (skillzy.ai) — a Next.js marketplace on Vercel.
The 2026-12-14 audit flagged three Vercel-config issues that are
blocking important behaviour in production. All three are resolvable
in the Vercel dashboard. No code changes needed. No Supabase changes
needed. This doc walks you through all three in one pass.

**You have Vercel access to the My AI Workforce team / project
`skillzyai`.** Toby does not need to be logged in for any step.

---

## 2. The three problems being fixed

### NEW-03 (P1) — Cron jobs aren't running

skillzy.ai is served by a deployment whose **target is "preview",
not "production".** Vercel only runs the 4 scheduled cron jobs on the
project's Production deployment. Because the project has no
production-target deployment on the current code (the only production
deployment is from `main`, July 2026), **none of the 4 crons have run
since at least the 14 Dec audit**.

Affected crons (from `vercel.json`):

- `/api/cron/review-requests` — 10:00 UTC daily. Emails buyers 3 days
  after purchase asking for a verified review.
- `/api/cron/stripe-nudge` — 14:00 UTC daily. Emails creators who
  have pending sales but no Stripe account connected, pushing them
  to connect. (**Directly relevant to the Harshith29122004 case Toby
  hit on 21 Dec.**)
- `/api/cron/wise-payouts` — 02:00 UTC daily. Pays creators with
  balances ≥ US$50 via Wise. Creators in countries Stripe doesn't
  support are not being paid.
- `/api/cron/seo-health` — 09:00 UTC Mondays. Weekly SEO check.

### NEW-07 (P2) — Public preview alias accepting live Stripe payments

`cheapwebsite-preview-rho.vercel.app` is a stale Vercel alias that
serves the July `main` build (older checkout code) using the same
**live** Stripe and Supabase credentials. It has NO `x-robots-tag`
noindex header, so it can be indexed by Google as duplicate content.
Real buyers could land on it and pay through the old checkout code.

### SKZ-02 (P1 recap) — og:image hosts

293 of skillzy.ai's pages serve `og:image` / `twitter:image` URLs
pointing at the current preview deployment host
(`skillzyai-git-claude-build-…vercel.app`). If that preview gets
garbage-collected, every shared social link breaks. Once NEW-03 is
fixed (skillzy.ai served from a production-target deployment), this
should resolve on the next deploy because `metadataBase` in
`app/layout.tsx` is already pinned to `https://skillzy.ai`.

---

## 3. Pre-flight checklist (before you touch anything)

- **Project:** `skillzyai` (not `cheapwebsite`, not any other).
- **Team:** My AI Workforce.
- **Current production branch:** none set properly (the only
  production-target deployments are from `main`, July 2026).
- **Current live-serving branch:** `claude/build-skillzy-website-MIbCF`
  (bound to skillzy.ai as a preview).
- **DO NOT delete the `main` branch or its deployments.** They're the
  fallback.
- **DO NOT change any env var.** All 24 were confirmed correct on
  14 Dec; this doc doesn't touch them.
- **DO NOT touch any other Vercel project** on this account.

---

## 4. Step 1 — Set the production branch (3 min)

1. Open <https://vercel.com>. Sign in.
2. Navigate to project **`skillzyai`** (My AI Workforce team).
3. Top nav → **Settings**.
4. Left sidebar → **Git**.
5. Find the **Production Branch** field.
6. Current value: probably `main` (default).
7. **Change it to:** `claude/build-skillzy-website-MIbCF`
8. Click **Save**.

**Verify:** The Production Branch field now reads
`claude/build-skillzy-website-MIbCF`. A yellow/blue banner may appear
saying "Redeploy required for changes to take effect." That's expected
— handled in Step 2.

---

## 5. Step 2 — Trigger a Production redeploy (2 min)

1. Still in project `skillzyai`, top nav → **Deployments**.
2. Find the latest deployment on branch
   `claude/build-skillzy-website-MIbCF`. Its commit SHA should start
   with `7569eb7` (latest as of 21 Dec).
3. On that row, click the **…** (three-dot menu) → **Redeploy**.
4. In the dialog:
   - **Use existing Build Cache:** ON
   - **Target:** Production (if the dropdown appears — it may or may
     not depending on Vercel's UI version)
5. Click **Redeploy**.

Wait ~90 seconds for the build to finish. Status flips from
**Building** → **Ready**.

**Verify:** The new deployment card should now show:
- **Environment:** Production (not Preview)
- **Status:** Ready (green)
- **Domain chip:** `skillzy.ai` labelled as "Current"

---

## 6. Step 3 — Confirm crons are scheduled (1 min)

1. Still in project `skillzyai`, Settings → **Cron Jobs**.
2. You should see **4 crons listed**, all **Enabled**:

   | Path | Schedule |
   |---|---|
   | `/api/cron/review-requests` | `0 10 * * *` |
   | `/api/cron/stripe-nudge` | `0 14 * * *` |
   | `/api/cron/wise-payouts` | `0 2 * * *` |
   | `/api/cron/seo-health` | `0 9 * * 1` |

3. If any are missing or show "Disabled", re-check the Production
   Branch is set correctly (Step 1) and that the latest deployment
   on that branch is marked Production (Step 2). Crons are read from
   `vercel.json` in the Production deployment's source only.

**Verify:** All 4 crons visible and enabled. **Report any missing
cron to Toby — do not try to add it manually from the UI.** Crons on
Vercel are defined in `vercel.json` in the repo; dashboard-added
crons silently diverge from code and cause audit confusion.

---

## 7. Step 4 — Kill the stale preview alias (2 min)

Still in project `skillzyai`.

1. Settings → **Domains**.
2. Find the row for `cheapwebsite-preview-rho.vercel.app`.
3. Click the **…** menu on that row → **Remove**.
4. Confirm the removal.

**Verify:** `cheapwebsite-preview-rho.vercel.app` no longer appears
in the Domains list. **Do NOT** remove `skillzy.ai`,
`www.skillzy.ai`, or the project's primary
`skillzyai.vercel.app`-style domain.

**Why this matters:** This alias was serving the old July `main`
build with the same live Stripe keys as production. Removing it
closes an accidental checkout surface that real buyers could land
on and prevents Google from indexing duplicate content.

---

## 8. What NOT to do

- **Don't** merge any branch to `main`. The `claude/...` branch is
  the real code; merging would create reconciliation work.
- **Don't** change environment variables. All 24 are correct.
- **Don't** add billing changes or plan changes. Pro is already
  active.
- **Don't** delete old deployments (there's useful history there).
- **Don't** touch any project other than `skillzyai`.
- **Don't** interpret silence as approval. If a step doesn't match
  reality (Vercel UI renamed a field, something unexpected shows up),
  pause and ask Toby.

---

## 9. When the bot is done — report back in this exact format

```
Skillzy Vercel setup — <date>

[x] Step 1 — Production Branch set to claude/build-skillzy-website-MIbCF
[x] Step 2 — Production redeploy complete (commit: <sha>)
[x] Step 3 — 4 crons visible and enabled
[x] Step 4 — cheapwebsite-preview-rho.vercel.app alias removed

Verification:
- skillzy.ai currently serves deployment: <dpl_id>
- Environment: Production
- Build status: Ready
- Cron jobs: review-requests, stripe-nudge, wise-payouts, seo-health
  all Enabled
- Preview alias cheapwebsite-preview-rho.vercel.app: removed
```

If any step was escalated to Toby and not yet complete, mark `[ ]`
and name the specific blocker on the next line, prefixed `ESCALATED:`.

Nothing else — no narrative, no congratulations, no "let me know if…".
Status report, not chat message.

---

## 10. After this is done — Toby's follow-ups (for Toby, not the bot)

Within 24 hours of the fix:
- The stripe-nudge email should fire at 14:00 UTC the next day. Check
  that `@harshith29122004` and any other seller with pending sales
  gets an email prompting them to connect Stripe.
- The wise-payouts cron fires at 02:00 UTC. Check Vercel Function
  Logs for `/api/cron/wise-payouts` to confirm execution.
- On skillzy.ai, re-share a listing on X or iMessage and check the
  OG card host — it should now be `skillzy.ai`, not `*.vercel.app`.

---

*For Toby: this doc lives at `VERCEL-PROD-RUNBOOK.md` in the repo
root. If the bot hits a step it can't execute (billing prompt,
unexpected UI, ambiguity), it pauses and escalates to you.*
