# Skillzy — Operational Status Brief

*State of the site + remaining audit work. Prepared for the Skillzy
ops agent. Last updated: 2026-12-04.*

---

## 1. What this doc is

Toby owns Skillzy (skillzy.ai) — a Next.js marketplace where creators
sell AI agent skills, guides, and MCP servers to buyers who drop them
into their own agents. He received a thorough third-party website
audit on **4 December 2026** (37 issues: 7 P1, 19 P2, 11 P3) and
tasked the engineering agent (Claude Code) with fixes.

This brief covers:

- What the engineering agent has shipped so far
- What's still open from the audit
- Which open items need **Toby's** decision vs. which are the
  **Skillzy agent's** (yours) to action
- A 60-second summary at the end so you can hand this off to Toby if
  you need to escalate

---

## 2. Current site state

**Branch deployed:** `claude/build-skillzy-website-MIbCF`
(pinned as a Vercel Preview build — this is a known architectural
quirk, not a mistake; see SKZ-02 below for why it matters).

**Supabase project:** `pbcfhpemrrxpshxfhhad` (Pro plan since
2026-09-22). Auth, DB and Storage all healthy.

**Stripe account:** `acct_1Tb7o2RV0ws5a7zS` ("Skillzy AI"). Checkout
is live and takes real money. Connect is Standard OAuth, 20% platform
fee, creators connect their OWN existing Stripe.

**Resend:** custom SMTP wired to Supabase Auth, domain verified. All
transactional email (purchase confirmation, reset, magic link) flows
through Resend as `hi@skillzy.ai`.

**Ads tracking:** GA4 + Google Ads + Meta Pixel code pre-wired, env
vars not yet set in Vercel. If the GA/Ads runbook was executed
(`Skillzy-GA-Ads-Setup-Runbook.pdf`), the 8 env vars should now live
in Vercel and tracking is active. Verify in step 7 of that runbook.

---

## 3. Audit progress tracker

**6 of 37 closed this session.** Commits are on
`claude/build-skillzy-website-MIbCF`.

### P1 (blocks sales or broken) — 6 of 7 closed

| ID | What | Status | Commit |
|---|---|---|---|
| SKZ-01 | Fake star ratings on 12 listings (legal risk) | ✅ Closed | `5ac2b6c` |
| SKZ-02 | Production serves Preview branch | ⏳ **Toby** | — |
| SKZ-03 | Grok Bots button broken redirect | ✅ Closed | `5ac2b6c` |
| SKZ-04 | `/platforms/*` slug mismatch bug | ✅ Closed | `5ac2b6c` |
| SKZ-05 | Dead "Build my agent" link (295 pages) | ✅ Closed | `9b6db7d` |
| SKZ-06 | 68 soft-404s from creator free-text tag chips | ⏳ Agent-pickup | — |
| SKZ-07 | 49 sample listings purchasable (fulfilment risk) | ⚠️ **Pending Toby confirm** | `2113c12` |

### P2 (hurts conversion or SEO) — 1 of 19 closed

- **SKZ-18** (Wise FAQ claim) — Closed in `5ac2b6c`
- SKZ-08, SKZ-09, SKZ-10, SKZ-11, SKZ-12, SKZ-13, SKZ-14, SKZ-15,
  SKZ-16, SKZ-17, SKZ-19, SKZ-20, SKZ-21, SKZ-22, SKZ-23, SKZ-24,
  SKZ-25, SKZ-26 — open

### P3 (polish) — 0 of 11 closed

All 11 still open. Nothing urgent.

---

## 4. Three open decisions the Skillzy agent should help Toby make

### Decision 1 — SKZ-07: What to do with the 49 unpublished sample listings

**Context:** The engineering agent unpublished 49 listings flagged
`sample: true` in the static catalog. These were placeholder /
demo content with made-up creator handles (sitebench, ledgerlab,
voltline, brewline, chalkline, etc.) and no real bundle files behind
them. A buyer could previously pay US$179 for "On-site Tradie Ops"
at `/checkout/tradie-agent-setup` and get nothing. That's now a 404.

Toby's real creators from the Supabase DB (Peter van Mourik /
iMonitoring, First Mover Projects, Raghav Sharma, Hill Patel, and
others) are unaffected — they come via `liveDbProducts()`, not the
static catalog.

Toby said *"I don't think [we] have sample listings"* — which sounds
like he wasn't aware the seed data was flagged sample. He hasn't
confirmed whether to keep the unpublish, revert, or partial-rescue.

**Your task:**
1. Open the catalogue data in the repo:
   - `lib/catalog.ts` → 12 baseProducts entries with `sample: true`
   - `lib/catalog-seed.ts` → the `seedSpecs` array (37 entries that
     auto-inherit `sample: true`)
2. Go through each title + creator handle. Ask yourself:
   - Is this a real listing a real creator shipped, or is it demo
     copy written by whoever seeded the site?
   - Did Toby mention this creator by name in any earlier session
     (Peter, Raghav, Hill, First Mover Projects, or similar)?
3. **If you find any that look real** (not demo placeholder), report
   it to Toby with the ID + creator handle and ask if he wants that
   specific one re-published (keep unpublish on the rest).
4. **If they all look like demo content** (which the engineering
   agent's read is), report back: *"Confirmed — all 49 are
   placeholder content with no real creator Stripe account. Keep
   unpublish."*

Do NOT revert the unpublish on your own — route the decision to Toby.

### Decision 2 — SKZ-02: Production deploys a Preview build

**Context:** `skillzy.ai` (apex domain) is pinned in Vercel to the
branch `claude/build-skillzy-website-MIbCF` and serves it as a
**Preview** build, not a Production build. Side effects:

- `og:image` and `twitter:image` on 150 pages point at the Preview
  URL (`skillzyai-git-claude-build-...vercel.app`). If that Preview
  deployment is garbage-collected, every social share image breaks.
- Env vars have to be scoped to BOTH Production AND Preview or
  they don't reach the live site. This has caused confusion before.

**Toby's two options:**

**A. Keep the Preview-build arrangement.** Just ensure
`metadataBase: new URL("https://skillzy.ai")` is set in the root
layout so OG URLs are absolute on the real domain; and turn on
Deployment Protection for Previews so random Preview URLs don't
leak.

**B. Properly promote the branch to Production.** Merge
`claude/build-skillzy-website-MIbCF` into `main`, and in Vercel
(Settings → Git → Production Branch) point production at `main`.
Cleaner long-term, but requires a merge Toby hasn't done.

**Your task:**
1. Ask Toby which option he wants (A or B).
2. If A: tell him to turn on Deployment Protection in Vercel →
   Settings → Deployment Protection → "Standard Protection"
   (free). The code change for `metadataBase` was already made in
   root layout.tsx.
3. If B: tell him this needs human action (git merge + a Vercel
   click). You can't do either.

Do NOT make the decision for him. Option B is a one-way door —
rolling back if the merge breaks something is painful.

### Decision 3 — Which P2 to prioritise next

Open P2 list, ranked by the engineering agent's conversion / SEO
leverage impression:

| ID | What | Code effort | Decision risk |
|---|---|---|---|
| SKZ-20 | Zero listing media/screenshots | Needs real media uploads (creator work) | — |
| SKZ-19 | No business name / ABN / address anywhere | **Toby decision** — does he want to add his identity? | ⚠️ |
| SKZ-17 | /refunds leads with "All sales are final" | Copy only, safe code fix | Low |
| SKZ-14 | OG images missing on 35 pages | Code fix | Low |
| SKZ-13 | Product JSON-LD missing image/sku/seller | Code fix | Low |
| SKZ-11 | UUID + slug URLs both return 200 (duplicate content) | Code fix | Low |
| SKZ-16 | Mobile LCP 7.2–7.5s on home/marketplace | Code fix (ISR + regions) | Medium |

**Your task:**
1. Ask Toby if he wants to bundle any of these for the next
   engineering commit.
2. Pre-check SKZ-19 with him specifically: Toby has said earlier
   *"just have Skillzy.ai"* on business identity — he does not
   want his personal name on the site. If he confirms that again,
   mark SKZ-19 as "won't fix (by owner request)" rather than open.

---

## 5. What the Skillzy agent CAN do right now (without Toby)

Low-risk, information-gathering tasks:

- **Audit the 49 unpublished listings** (decision 1 above) — read
  each title + creator, form an opinion, report back.
- **Check Vercel deployment status** — if you have Vercel access,
  confirm the latest deploy on
  `claude/build-skillzy-website-MIbCF` is green. Latest commit to
  verify: `2113c12` (the SKZ-07 unpublish).
- **Check that `/marketplace/tradie-agent-setup` returns 404** on
  the live site. If it still returns 200, the deploy hasn't landed
  yet or SKZ-07 didn't take.
- **Check that `/platforms/grok-bots` now shows listings** (not
  "Nothing here yet"). This verifies SKZ-04 took.
- **Check that the Google Tag Assistant + Meta Pixel Helper fire
  on `/grok-bots`.** Only works if the ads env vars are in place.

Do each check and report in a single status report, not one message
per check.

## 6. What the Skillzy agent should NOT do

- **Do not** commit code to the repo. Engineering fixes route
  through Claude Code only.
- **Do not** modify Supabase data (`listings` table, `profiles`,
  etc.) without explicit Toby sign-off per row.
- **Do not** change Vercel env vars without explicit Toby sign-off.
- **Do not** approve or reject any seller onboarding on Toby's
  behalf.
- **Do not** email creators or buyers from the Skillzy address.
- **Do not** post on skillzy.ai social accounts.
- **Do not** make any claim on the live site about reviews, ratings,
  or buyer counts that isn't backed by Supabase data.
- **Do not** interpret silence as approval. If Toby doesn't reply
  within 24 hours on a routed decision, re-prompt once, then stop.

---

## 7. 60-second escalation summary (for Toby if needed)

If you need to get Toby's attention on something, use this template:

```
Skillzy status — <date>

Done since last check:
- [1-2 lines]

Decisions waiting on you:
- [1 line each, max 3]

Nothing else outstanding.
— Skillzy ops bot
```

Short. No narrative. He reads status like he reads diffs.

---

## 8. Repo files worth knowing

- `CLAUDE.md` — engineering-side project memory for Claude Code
- `HANDOFF.md` — dated engineering session log
- `LAUNCH-MORNING.md` — launch day runbook
- `BACKEND-SETUP.md`, `README.md` — environment + setup
- `SOCIAL-MEDIA-HANDOVER.md` — what the social manager needs
- `INVESTOR-MEMO.md` — one-pager for investor conversations
- `GA-ADS-SETUP-RUNBOOK.md` — the GA4/Ads/Meta Pixel setup doc
- `Skillzy_Website_Audit_2026-12-04.docx` (not in repo — Toby's
  inbox) — the audit that drove this session's work

---

*For Toby: this doc lives at `SKILLZY-OPS-BRIEF.md` in the repo root.
If the Skillzy agent reports anything surprising, cross-reference
against the audit and the dated HANDOFF.md section before acting.*
