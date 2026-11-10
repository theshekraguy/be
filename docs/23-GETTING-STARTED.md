# 23 — Getting Started: How to Build and Ship This

← back to [`PLAN.md`](../PLAN.md) · scope: [`20`](20-MVP-SCOPE.md) · content: [`21`](21-CONTENT-SOURCING.md) · tasks: [`22`](22-MVP-TASKS.md)

> For one developer working with AI agents. Read this once, then live in `22-MVP-TASKS.md`.

---

## 1. Before you write any code — about 2 hours, today

Six of these are time-sensitive because they involve other people's queues.

| # | Do this | Why now |
|---|---|---|
| 1 | **Decide your Google Play account type** — personal or organisation | ⚠️ A **personal** account created after 13 Nov 2023 must run a 12-tester / 14-day closed test before it can even *apply* for production. An **organisation** account appears exempt but needs a D-U-N-S number, which takes days to weeks to obtain. **This single choice moves your launch date by ~3 weeks** (`§5`). |
| 2 | **Buy `boroeilish.com`** (~$12/yr) | Cheap, and names get taken |
| 3 | **Create the Google Play developer account** ($25 one-time) | Verification can take days. Do it before you need it. |
| 4 | **Create the AdMob account** | No bank or tax setup needed to *serve* ads — only to receive money past $100 |
| 5 | **Apply for startup credits** — DigitalOcean Hatch, AWS Activate, Google for Startups, Cloudflare for Startups. GitHub Student Pack if eligible | Weeks to process, far easier before you have revenue. If one lands, hosting is free for a year |
| 6 | **Provision the server** — Oracle Always Free ARM, or Hetzner CX22 (~$4) | Oracle ARM capacity is a lottery; start trying now. See the prior hosting discussion and `20 §5` |
| 7 | **Start recruiting 12+ closed testers** — friends, family, classmates, a Facebook group | They must each stay opted in **14 consecutive days**. Over-recruit to 18. |
| 8 | Create the GitHub repo, commit `PLAN.md` + `docs/` | Your agents read these. This *is* the setup. |

---

## 2. Week 1, concretely

| Day | Do | Outcome |
|---|---|---|
| 1 | §1 above. Then **T-001** (monorepo) and **T-002** (tokens) | `pnpm lint typecheck test build` passes from a clean clone |
| 2 | **T-004** (the whole schema) | `pnpm db:migrate` runs; 125 tables exist locally |
| 3 | **T-005** (API skeleton) + **T-006** (Expo shell, fonts) | `/v1/health` responds; the app opens on your phone with Bangla rendering correctly |
| 4 | **T-007** (UI primitives) + **T-008** (one exercise end-to-end) | You answer a real multiple-choice question on your own phone |
| 5 | **T-010** (deploy) — Terraform, Caddy, Compose, **backups, and one restore drill** | The app talks to your own server over HTTPS. You have restored a backup once. |

**Note:** the admin CMS (M1b, T-070–T-074) lands in weeks 4–6, because **T-071 the word editor is your content review tool** — it has to exist before the 1,500-word review begins.

**End of week 1 you should be able to show someone a working multiple-choice question in your fonts and
colours, served from your own server.** If you can't, stop adding and fix that before anything else.

---

## 3. How to work with agents

### 3.1 Session anatomy — do it this way every time

```
1. Pick exactly ONE task from 22-MVP-TASKS.md.
2. Paste the prompt template from 22 §1 with that task filled in.
3. The agent restates the acceptance criteria. ← READ THIS. If it misunderstood, correct it now,
   not after 400 lines of wrong code.
4. Agent works.
5. You review the diff. Run it. Test on a PHYSICAL phone.
6. Commit. One task, one commit (or one PR).
7. Tick it off. Note anything surprising in the task row.
```

### 3.2 What to delegate, and what you cannot

| Agents are good at | Only you can do |
|---|---|
| Writing a component or endpoint **to a written spec** | Deciding what "good enough" means |
| Migrations, Zod schemas, pipeline scripts | **Judging Bangla quality** — tone, naturalness, whether a mnemonic is funny or cringe |
| Tests, including property tests | Product trade-offs |
| Refactoring inside a file | Testing on a real phone on real mobile data |
| Explaining an error, reading a stack trace | Play Console, AdMob, account and store work |
| Boring mechanical conversion (the `13 §5` error table → JSON) | Recruiting and managing testers |
| Writing the same thing 10 times (exercise components) | **Deciding to cut scope** |

### 3.3 Where agents will waste your time — watch for these

| Failure | What it looks like | Prevention |
|---|---|---|
| **Inventing unspecified behaviour** | Plausible code for a feature you never defined | The prompt says *stop and ask*. Enforce it. Reject the diff. |
| **Drive-by refactoring** | A 1-file task returns a 14-file diff | Rule R3 in `11 §1`. Reject and re-ask narrowly. |
| **Confident wrongness on native builds** | Three "fixes" for a Gradle error, none tested | Native build problems need *your* device and *real* logs. Give it the actual error text, not a description. |
| **Over-polishing** | Hour three on the forest water shader | Timebox visually. `04 §7` has the perf budget; `22` has the sizes. |
| **Losing the thread on long tasks** | Quality degrades late in a big task | Split anything marked **L** into two sessions. |
| **Accepting unrun code** | *Your* failure, not the agent's | Never commit code you have not executed. |

### 3.4 Three rules for yourself

1. **Commit between every task.** A clean checkpoint before each agent session makes a bad session a
   `git reset` instead of an afternoon of archaeology.
2. **One hour of content review every single day, from week 2.** It is 35 hours of irreducible work
   (`21 §12`). Daily, it is invisible. Saved to the end, it delays your launch by a month.
3. **Keep a `DECISIONS.md`.** Every time you answer an agent's question, write the answer down. Otherwise
   you will answer it again in three weeks, differently, and the codebase will contain both answers.

---

## 4. Time estimates — honest ones

The work is **~259 hours of your time** and **~187 agent sessions** (`22 §10`). Those hours do not
convert to calendar time cleanly, so here are three scenarios with the overhead included.

| Scenario | Your hours/week | Pure work | **+40% real-world overhead** | **Calendar to launch** |
|---|---|---|---|---|
| **Full-time** | 40 | 6.5 weeks | 9 weeks | **11–13 weeks** (~3 months) |
| **Serious part-time** ⭐ *most likely* | 15 (evenings + weekends) | 17 weeks | 24 weeks | **25–29 weeks** (~6–7 months) |
| **Light part-time** | 8 | 32 weeks | 45 weeks | **11 months** ⚠️ |

**The 40% overhead is not padding.** It is: waiting on builds and store review, debugging native issues,
re-doing work an agent got wrong, context-switching back into a task after three days away, and the things
nobody plans for.

### 4.1 If you only have 8 hours a week, cut scope instead

Ten months is long enough to lose momentum, and a half-finished app earns nothing. Cut to **"minimum viable
interesting"** — roughly **150 hours, ~5 months at 8 h/week**:

| Cut | Keep |
|---|---|
| Reading Lab (T-050), Vocabulary Lab (T-049), Reports + radar (T-051) | **The Forest (T-041–T-044) — never cut this.** It is the only reason to choose you over Duolingo. |
| Achievements (T-039), Shop + pearls (T-037) | Core loop, SRS, streaks, hearts, daily quests |
| 20 reading passages | Mistake Ledger + error-targeted drills — cheap and differentiating |
| **1,500 words → 800 words; 8 units → 5** | Grammar Lab (24 topics) |
| Grammar topics 24 → 15 | Ads, push, offline, Play release |
| **Admin CMS 5 screens → 2** — keep the word editor and learner support; drop the quality dashboard, publish controls and audit viewer | The **word editor** — it is your review tool, so cutting it costs more than it saves |

**Do not cut:** the Forest, FSRS, Bangla input tolerance, offline, account deletion, ad consent.

### 4.2 Where the hours actually go

| | Hours | Share |
|---|---|---|
| **Content review** (`T-062`) | **35** | 14% |
| Core loop (M2) | 58 | 22% |
| Foundations (M0) | 30 | 12% |
| Forest + gamification (M3) | 30 | 12% |
| Store, listing, testers, launch (M6 minus content) | 25 | 10% |
| Money + polish (M5) | 23 | 9% |
| Content pipeline (M1) | 22 | 8% |
| Supporting features (M4) | 20 | 8% |
| **Admin CMS (M1b)** | **16** | **6%** |

Most people assume the Forest is the expensive part. **It isn't — the core loop and the content are.**

---

## 5. ⚠️ The Play Store gate — the schedule trap

If your developer account is **personal and created after 13 Nov 2023**:

```
Closed test with ≥12 testers, each opted in ≥14 CONSECUTIVE days
          ↓
Apply for production access (3 Play Console sections)
          ↓
Google review — usually ≤7 days, sometimes longer
          ↓
Production release
```

**That is a minimum of ~3 weeks of wall-clock time after your build is testable.**

### The mitigation, and it matters

**Start the closed test at around week 7, when you have an installable build worth testing — not when you
feel finished.** The 14 days then run in parallel with M4 and M5. You can keep shipping updates to the
closed track throughout; the clock counts tester opt-in days, not feature-completeness.

Done right, the gate costs you **zero** calendar time. Done wrong — waiting until everything is perfect —
it adds **three weeks** to your launch.

**Tester rules that catch people out:**
- A tester who opts out on day 10 **does not count**, and re-opting-in restarts their 14 days
- You need 12 *simultaneously* opted-in testers, so recruit **18**
- Google looks at engagement, not just opt-ins — ask testers to actually open the app a few times
- Organisation accounts appear exempt from this, but need a D-U-N-S number (see `§1`, item 1)

---

## 6. The recommended schedule (15 h/week, ~28 weeks)

| Weeks | Focus | Milestone |
|---|---|---|
| 1–3 | Foundations, deployed early, backups verified | **M0 done** |
| 3–4 | Content pipeline through AI enrichment | **M1 done** |
| 4–6 | **Admin CMS (5 screens).** Word editor first — it *is* your review tool. | **M1b done** |
| 6 | First 300 words reviewed in the browser. **Daily content hour starts now and never stops.** | — |
| 6–13 | Core loop: auth, lesson player, 10 exercise types, SRS, offline sync, the Path | **M2 done** |
| **7** | ⚠️ **Build the internal test track, then open the closed test (T-066, T-067)** | **Gate clock starts** |
| 13–17 | Gamification + the Forest | **M3 done** |
| 17–20 | Supporting features | **M4 done** |
| 20–23 | Ads, push, settings, deletion, perf | **M5 done** |
| 23–26 | Content completion to 1,500; store listing; apply for production | **M6 mostly** |
| 26–28 | Review wait, staged rollout 20% → 100%, hotfix standby | **Launched** |

Content review runs as a **daily hour from week 6 to week 26**, in the admin word editor (T-071). That is the only way 35 hours disappears
without becoming a crisis.

---

## 7. What will actually slow you down (ranked)

| # | Risk | Mitigation |
|---|---|---|
| 1 | **Content review fatigue** — reviewing word 700 of 1,500 is genuinely boring | 1 hour/day, never more. Batch by topic so it feels like progress. Allow yourself to reject freely. |
| 2 | **Offline sync bugs (T-032)** | The hardest task in the MVP. Property tests from `11 §8.2`, and test by actually using airplane mode on a real phone. |
| 3 | **Native build friction** — Gradle, signing, EAS, SDK versions | Budget a full day for T-063 alone. Use EAS Build rather than fighting local Gradle. |
| 4 | **Scope creep from your own good ideas** | Write them in a `BACKLOG.md` and keep going. The plan already has v0.2–v0.4 — that's where ideas live. |
| 5 | **Forest polish rabbit hole (T-042)** | Timebox. Sprite atlases, not procedural art. |
| 6 | **The 14-day gate, discovered late** | `§5`. Start at week 7. |
| 7 | **Oracle ARM capacity** | Try daily; upgrade to Pay As You Go (still $0) to unlock more shapes; fall back to the $4 Hetzner box without hesitation. |
| 8 | **Motivation at week 15** | You will be past the fun part and not yet near launch. This is normal. The daily content hour gives you visible progress on the days when code goes badly. |

---

## 8. When you're stuck

| Situation | Do this |
|---|---|
| Agent produced code you don't understand | Make it explain the diff line by line before you commit. If it can't, reject it. Unexplained code is tomorrow's bug. |
| Native/build error you can't shift | Paste the **actual full log**, not a summary. Then search the Expo changelog for your SDK — SDK 58 moved several APIs (`12 §13`). |
| Two docs disagree | `20-MVP-SCOPE.md` wins for MVP. Then `PLAN.md` invariants. Then the specific doc. |
| A behaviour isn't specified anywhere | **You decide**, write it in `DECISIONS.md`, and add it to the relevant doc's Open Questions table. Don't let an agent guess. |
| Behind schedule | Cut from `§4.1`, in that order. Never cut the Forest, FSRS, Bangla input tolerance, offline, account deletion or ad consent. |

---

## 9. Definition of shipped

v0.1 is shipped when all of these are true:

- [ ] Live on Google Play production, Android, available in Bangladesh
- [ ] 8 units, 40 lessons, **1,500 reviewed words** with audio, 24 grammar topics, 250 error patterns
- [ ] A learner can: sign up → place → complete a lesson **offline** → review the next day → grow a tree → share it
- [ ] The Forest works: tree grows visibly, Word Journal browsable, share card renders a real forest
- [ ] Ads serve, with working UMP consent and non-personalised fallback
- [ ] Push notifications respect preferences, quiet hours and frequency caps
- [ ] Account deletion and data export work self-serve
- [ ] Crash-free sessions **≥ 99%** on the internal + closed tracks
- [ ] 60 fps on a **2 GB Android device**
- [ ] Privacy policy and terms published and linked
- [ ] **You have restored from a database backup at least once**
- [ ] Sentry and PostHog reporting; the dead-man's-switch backup alert is live
- [ ] Monthly server cost **≤ $5**

---

## 10. The first thing to do after launch

Not features. **Watch D1 and D7 for two weeks and fix the loop.**

`20 §9` has the kill/continue rule: if D7 is under 10% after 500 installs and two tuning passes, the core
loop is wrong and no amount of new features will rescue it. If D7 clears 18%, build **tournaments** next
(`20 §10`) — the schema is already there, and it's the acquisition loop.

Ship the thing. Then learn from real Bangladeshi learners instead of from this plan.
