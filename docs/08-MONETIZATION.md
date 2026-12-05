# 08 — Monetisation, Payments & Compliance

← back to [`PLAN.md`](../PLAN.md) · billing tables in [`06-DATABASE.md §11`](06-DATABASE.md)

> ⚠️ **Store and tax policy changed substantially in 2026.** The figures here were researched on
> **2026-11-04** and carry source links in [`12-RESOURCES.md §7`](12-RESOURCES.md). **Re-verify against
> Apple's and Google's own developer documentation before writing billing code** — third-party summaries of
> these policies conflict with each other, and the rules differ by storefront.

---

## 1. Revenue model

Duolingo-shaped, Bangladesh-priced: a genuinely usable free tier funded by ads, plus a subscription that
removes friction and unlocks the high-value assessment features.

```
                 ┌──────────────────────────────────────────┐
                 │              REVENUE                      │
                 ├──────────────────┬───────────────────────┤
                 │   SUBSCRIPTION   │        ADS            │
                 │   (~75% target)  │     (~25% target)     │
                 └──────────────────┴───────────────────────┘
                          │                     │
          ┌───────────────┴──────┐      ┌───────┴────────────┐
          │ Boro Super           │      │ rewarded (opt-in)  │
          │ Family (5 seats)     │      │ interstitial       │
          │ Student (−40%)       │      │ native in-feed     │
          │ Gift codes           │      └────────────────────┘
          └──────────────────────┘
```

**Why 75/25 and not ad-dominant:** ad ARPDAU in Bangladesh is low (eCPMs are among the lowest globally). An
ad-first model at this ARPU requires enormous scale before it pays for the speech and AI costs. The
subscription must carry the business; ads monetise the long free tail and fund rewarded-video utility.

---

## 2. Tiers and pricing

### 2.1 Free vs Super

| Capability | Free | Boro Super |
|---|---|---|
| The Path, all units | ✅ | ✅ |
| All six Skill Labs | ✅ | ✅ |
| SRS review, Mistake Ledger, My Words, Notebook | ✅ unlimited | ✅ unlimited |
| **The Underwater Forest** | ✅ **full** | ✅ + exclusive cosmetics |
| Streaks, leagues, achievements, social | ✅ | ✅ |
| Hearts | 5, refill 1 / 2.5 h | **unlimited** |
| Ads | interstitial between sessions + native | **none** |
| Active Journeys | 1 | 2 |
| **Tournaments hosted** ⭐ | **3 ad-free per rolling 7 days**, then **unlimited via a rewarded ad per race** (capped +3/week) | **unlimited, no ads** |
| **Tournaments joined** | **unlimited, never ad-gated** | **unlimited** |
| Ads around a tournament | 1 interstitial **after** the report screen | **none** |
| Return Race (free rematch on the group's misses) | ✅ never costs a slot, never shows an ad | ✅ |
| Scored speaking attempts | **20 / day** | **200 / day** |
| Writing AI feedback | **2 / day** | **20 / day** |
| Adda Mode (AI conversation) | 2 sessions / day | 20 / day |
| IELTS full mocks | **1 lifetime** | **unlimited** (6 per 90-day journey) |
| IELTS practice sections | 3 / day | unlimited |
| Offline lesson packs | ✗ — a Super feature (founder, 2026-12-05, `05 §16` AQ32; was 2 units at a time) | unlimited |
| Milestone exams & certificates | ✅ (the certificate is **never** paywalled) | ✅ |
| Detailed reports & θ history | last 7 days | full history + exports |
| Streak freezes | earn 1 per 10 streak days, hold 2 | 2 / month granted, hold 4 |
| Vacation mode | ✗ | ✅ up to 14 days/year |
| Priority content support | ✗ | ✅ |

**Deliberate decisions**

| Decision | Reason |
|---|---|
| **The Forest is free and complete.** | It is the retention engine. Paywalling it would cost more in churn than it could ever earn. Monetise it with cosmetics only. |
| **Certificates are free.** | A certificate is the proof the product works. Paywalling it converts a few and destroys the credibility story with everyone else. The *exam* is free; the *standard* is what's hard. |
| **Tournament hosting is metered; joining never is.** | An invitation is the product's best acquisition channel (`03 TN-3`): a code shared into a Messenger group is how new learners arrive. Metering *joins* would tax exactly the behaviour we want. Metering *hosting* puts the paywall on the organiser — the person getting the most value — at the moment they most want to run another race. |
| **Metered, not locked.** | Free users get 20 speaking attempts/day, not zero. They experience the best feature and hit a ceiling on a good day — that is a far better conversion trigger than a locked door. It also directly caps our variable cost. |
| **Hearts are generous on free.** | Aggressive hearts drive uninstalls in this market (`02 §5.4`). |

### 2.2 Price points (BDT)

| SKU | Price | Per month | Discount | Rationale |
|---|---|---|---|---|
| Super — monthly | **৳149** | ৳149 | — | ≈ a cinema ticket or two cups of coffee; roughly 1/100th of a coaching-centre course |
| Super — quarterly | **৳349** | ৳116 | 22% | The IELTS candidate's natural window (`01 P3`) |
| Super — annual | **৳1,099** | ৳92 | 39% | The retention and cash-flow SKU; push hard at the 30-day streak moment |
| Family — annual (5 seats) | **৳2,499** | ৳42/seat | 72% | BD households are large and share spend |
| Student — annual | **৳659** | ৳55 | 63% | Verified .edu.bd / institution code; the core persona (`01 P1`) |
| Lifetime | **not offered** | — | — | Unbounded speech/AI cost liability against a one-off payment |

**Diaspora / international pricing:** detect storefront, not IP. Non-BD storefronts get a separate price
tier (≈ US$4.99/month, US$29.99/year) — expats paying for family in BD would otherwise arbitrage, and
diaspora learners have far higher willingness to pay.

### 2.3 Trial

- **7-day free trial** of Super, once per account lifetime.
- **Card/IAP rails:** payment method required up front (standard, higher conversion to paid).
- **bKash/Nagad rail:** payment method **not** required — mobile-wallet pre-authorisation is poor UX in BD
  and the drop-off is severe. We take the risk and convert with an in-app reminder on day 5 and day 7.
- Trial abuse control: one trial per `users.id`, per verified phone, and per device `install_id` family.

### 2.4 Family plan mechanics

One payer (`subscriptions.owner_user_id`), up to 5 seats (`subscription_members`). Invite by link or phone
number. Members see each other's streaks and appear in a private family leaderboard. Removing a member frees
the seat after 7 days (prevents seat-cycling).

### 2.5 Conversion triggers (where the paywall appears)

Ranked by expected conversion. **None of these interrupts a lesson in progress.**

| # | Trigger | Paywall variant |
|---|---|---|
| 1 | Speaking quota exhausted after a good session | "তুমি আজ ২০টা বাক্য বলেছো — আরও বলতে চাও?" |
| 1= | **Ad-free host allowance used up** ⭐ — fired when the learner taps "আরেকটা বাইচ" right after a race their friends enjoyed | Offers **both**: watch an ad and race now, or Super for no ads and no limit. The ad option must be the *equal* visual option, not a grudging footnote — a learner who takes the ad is a learner who keeps hosting, keeps inviting, and converts later. Shows the real `nextSlotAt` for the next ad-free slot. Never blocks *joining*, so friends are unaffected. |
| 2 | 30-day streak milestone | "৩০ দিন! বছরের প্ল্যানে ৩৯% ছাড়" → annual |
| 3 | 2 nearest unmet pathway requirements shown, both quota-limited | "সার্টিফিকেটের আর ২ ধাপ বাকি" |
| 4 | IELTS mock finished (free lifetime mock used) | band-estimate chart + "unlimited mocks" |
| 5 | Hearts depleted twice in one day | offers practice-to-heal **first**, then Super |
| 6 | Writing feedback quota exhausted | shows the band delta from the previous rewrite |
| 7 | Tree stage up | cosmetics upsell (pearls or Super) |
| 8 | Day 7 of a Journey | "২ টা journey একসাথে চালাও" |

**Never paywall:** a lesson in progress · an exam · a certificate · the Forest · the streak repair · the
first 3 days of a new account.

---

## 3. Advertising

### 3.1 Formats and rules

| Format | Placement | Rules |
|---|---|---|
| **Rewarded video** | heart refill, pearl bonus, extra Adda session, extra speaking attempt, **+1 tournament host slot** (max +2 per 7-day window) | Always opt-in with the reward stated before the ad. Server-side verification (SSV) required before granting. |
| **Interstitial** | between completed sessions only | Max 1 per 2 completed lessons · max 6/day · **never** mid-lesson, mid-exam, or during a speaking attempt · none in the first 3 days of a new account · none for Super |
| **Native in-feed** | Vocabulary pack browser; post-session summary | Clearly labelled "বিজ্ঞাপন"; never styled as a lesson card |
| **Banner** | **not used** | Destroys the design language for negligible revenue |

### 3.2 Network and mediation

- **Primary:** Google AdMob (best BD fill rate and demand).
- **Mediation:** add Meta Audience Network and one more as fill improves — BD eCPMs are low enough that
  mediation competition is worth the SDK weight.
- **Weight budget:** ad SDKs must not push the APK past the 45 MB budget (`04 §7.1`) or add > 400 ms to
  cold start. Ad SDK init is deferred until after first interactive frame.

### 3.3 Policy and ethics

| Requirement | Implementation |
|---|---|
| Under-18 and non-consenting users | **Non-personalised ads only**; AdMob configured per user via a server-provided flag derived from `users.is_minor` and consent state |
| Consent | A real consent flow (Google UMP / TCF where applicable); refusing personalisation must not degrade the app |
| Ad content filtering | Block gambling, dating, alcohol, political and "get rich" categories in AdMob settings — these are both a brand and a cultural problem in this market |
| Transparency | Settings shows "কেন বিজ্ঞাপন দেখি?" with an honest explanation and the Super alternative |
| **Guardrail** | If ad-attributable session abandonment rises > 2 pp after any placement change, roll it back (`01 §8.3`) |

### 3.4 ⭐ Ads in tournaments — where they go, and where they must not

The founder's intent is that the free tier is **ad-supported for tournaments** and Super is **ad-free and
unlimited**. That intent is implemented below. One placement had to be ruled out, and the reasoning is
recorded here because it is the kind of thing a future agent would otherwise "fix".

#### What we do

| Placement | Who sees it | Why it is safe here |
|---|---|---|
| **Rewarded ad to host beyond the free allowance** | free hosts, opt-in | The host *chooses* it, in exchange for a stated reward, at a moment when they want something. This is the textbook-correct use of rewarded video, and it is how the free tier stays genuinely unlimited. |
| **One interstitial after the learner leaves the report screen** | free participants | A tournament is a completed session, so this is the existing "between sessions" rule (`§3.1`), counting toward the same 6/day cap. It lands *after* the learning payoff, so it costs nothing pedagogically. |

#### What we deliberately do **not** do, and why

**A mandatory ad before joining or entering a race.** Four independent reasons:

1. **It breaks the synchronised event.** A Live Race lobby counts down for everyone at once. If eight friends
   each have to sit through a 30-second rewarded video first, they enter staggered, some miss the countdown,
   and the host is left starting a race with half the roster.
2. **Ad fill is not 100%.** When an ad fails to serve — routine in Bangladesh — the gate either locks a
   player out of their friends' race or silently waves them through. A gate that leaks is not a gate; it is
   just an occasional insult.
3. **It poisons the acquisition loop.** The single highest-value moment in this feature is a brand-new user
   tapping an invite link from a Messenger group. Making an advertisement their first-ever interaction with
   the product is the worst possible first impression, and tournament-invite installs are targeted at ≥ 15%
   of all installs by month 6 (`01 §8.2`).
4. **It is the coercion pattern the plan already forbids.** `§3.3`: *"rewards must be genuinely optional;
   never gate required content behind an ad."* A compulsory ad to enter a game mode is also a store-policy
   risk, not merely a taste question.

**Net effect:** a free learner who races a lot still sees plenty of advertising — one interstitial per race
they finish, plus a rewarded video for every race they host past the third in a week. The revenue intent is
fully served. What changes is that **no ad ever stands between a learner and a race their friends are
already in.**

#### Placement order on the report screen

```
podium  →  REPORT (what I missed · what the GROUP missed · "practise these 7 words")
                │
                ├─ CTA tapped → practice session        ← no ad, ever (it is the learning half)
                ├─ "আরেকটা বাইচ" → Return Race          ← no ad, no quota
                └─ exit / back → ▸ interstitial (free tier, within the 6/day cap)
```

The interstitial sits on the **exit** path, never between the podium and the report, because the report's
practice CTA is the metric that makes this a learning feature rather than a quiz (`01 §8.2`, target ≥ 35%).
Interrupting the path to it would trade that metric for a fraction of a taka.

### 3.5 Expected ad economics (model, to be validated)

| Input | Conservative | Base |
|---|---|---|
| Interstitial eCPM (BD) | $0.25 | $0.45 |
| Rewarded eCPM (BD) | $1.20 | $2.20 |
| Interstitials / free DAU / day | 1.4 | 2.0 |
| Rewarded / free DAU / day | 0.25 | 0.45 |
| **ARPDAU (free users)** | **≈ $0.0006** | **≈ $0.0019** |
| **BDT / free DAU / month** | **≈ ৳2.2** | **≈ ৳7.0** |

**Read this carefully: ads yield single-digit taka per free user per month.** At the base case, 100,000 free
DAU produces roughly ৳700k/month (~$5.8k) — real, but it does not cover speech and AI costs on its own.
**The subscription is the business.** Ads subsidise the free tier and power rewarded utility; they are not
the plan.

---

## 4. Bangladesh payments

### 4.1 The rails that matter

| Rail | Share of BD digital payments | Priority | Notes |
|---|---|---|---|
| **bKash** | dominant MFS wallet | **P0** | Must be first on the checkout screen. Highest trust. |
| **Nagad** | second MFS wallet, strong growth | **P0** | |
| **Cards (Visa/Mastercard local)** | meaningful in urban/professional segment | **P1** | Needed for recurring billing and for diaspora |
| **Internet banking / EFT** | smaller, higher-value | **P2** | Good for family/annual plans |
| **Rocket, Upay, other MFS** | smaller | **P2** | Comes free with an aggregator |
| **Play Billing / App Store IAP** | whatever the store requires | **P0** | Policy-driven, not preference-driven (§5) |

### 4.2 Integration strategy: aggregator first

**Decision (`PLAN.md` D8): integrate one aggregator for v1, add direct bKash later.**

| Option | Verdict |
|---|---|
| **SSLCOMMERZ** | ✅ **Recommended primary.** The most established BD gateway; one integration covers cards, bKash, Nagad, Rocket, banks. Mature docs and sandbox. |
| **ShurjoPay** | ✅ Strong alternative / secondary. Good developer experience. |
| **aamarPay** | ✅ Viable alternative. |
| **Direct bKash PGW (Tokenized Checkout)** | Add in v2 for the dominant rail, to cut aggregator fees and to enable tokenised repeat payments. Requires its own merchant onboarding. |
| **Direct Nagad merchant API** | v2, same reasoning. |
| Stripe / Paddle / Lemon Squeezy | ✗ for BD-domestic (do not serve BD merchants for local rails). **Paddle or similar is worth considering as merchant-of-record for the international/diaspora SKU**, which also solves foreign VAT. |

**Fees:** BD gateways typically charge in the ~1.8–2.5% range for cards and higher for MFS wallets, plus
settlement timing that varies by rail. **Get written, current rates from each provider during onboarding and
record them in `payments.fee_minor` per transaction** — model the business on actual settled amounts, not on
quoted headline rates.

### 4.3 Recurring billing reality

This is the part most plans get wrong.

| Rail | Recurring support | Our approach |
|---|---|---|
| Cards via aggregator | Usually supported via tokenisation / standing instruction | True auto-renew |
| **bKash / Nagad** | Agreement-based tokenised payments exist but merchant support varies; **do not assume auto-debit works** | **Design for manual renewal as the default MFS path**: notify at T−3 days, T−1, and on expiry; one-tap re-pay from the notification; 3-day grace period with full access |
| Play / App Store | Native auto-renew | Store handles it; we consume notifications |

**Architectural consequence:** `subscriptions.auto_renew` must be a real per-subscription boolean, and the
entire renewal/grace/dunning flow must work *without* auto-debit. A plan that assumes card-style auto-renewal
will fail for the majority of Bangladeshi subscribers.

**Dunning sequence (manual-renewal rails):** T−3 push + T−1 push + expiry push + T+1 email + T+3 final push,
then downgrade to free with all progress intact and a one-tap resubscribe. **Never** delete or hide progress
on downgrade.

### 4.4 Payment flow and reconciliation

```
1. Client: POST /v1/billing/checkout { planId, interval, rail, promoCode? }
2. Server: create `payments` row (status=created, merchant_ref = our order id),
           call the provider, return redirectUrl / providerPayload
3. Client: completes payment in the provider's flow (webview / app switch / deep link)
4. Provider: POSTs a webhook → store in `provider_webhooks` FIRST (signature verified),
           then process in a transaction:
             payments.status → succeeded
             subscriptions   → created/extended
             entitlements    → recomputed      ← the ONLY thing clients read
5. Client: returns to the app and polls GET /v1/billing/entitlements
           ⚠️ NEVER trust the client's redirect/return URL as proof of payment
6. Reconciliation job (hourly): for every `payments` row still pending/authorized
   and unreconciled after 15 minutes, QUERY THE PROVIDER'S status API and repair state.
   This catches every dropped webhook — and webhooks WILL be dropped.
```

**The reconciliation job is not optional.** In Bangladesh, app-switch payment flows are regularly
interrupted by network drops, and a learner who paid but was not granted access is the single worst support
experience the product can produce.

### 4.5 Failure-mode checklist

| Failure | Handling |
|---|---|
| Learner pays, webhook never arrives | Reconciliation job repairs within the hour. Support tool lets an admin grant entitlement from a `merchant_ref`. |
| Learner pays twice (double tap) | `Idempotency-Key` on checkout + unique `merchant_ref`; second charge auto-refunded by the reconciliation job and the learner is notified. |
| Payment succeeds after the app was killed | Entitlement is granted server-side; the learner sees Super on next launch, plus a push: "তোমার Boro Super চালু হয়েছে ✅". |
| Partial/failed MFS debit | Provider status API is authoritative; never grant on an ambiguous state. |
| Refund request | Self-serve within 48 h of purchase if < 3 lessons consumed; otherwise support-reviewed. Refund → entitlement revoked at period end, not instantly (goodwill). |
| Chargeback | Revoke entitlement; flag the account; require a different rail for re-purchase. |
| Currency/locale mismatch | Price is resolved server-side from the storefront/region; the client never computes price. |

---

## 5. App-store policy (2026) — researched, verify before coding

Store rules changed materially in 2026 and now differ sharply by storefront. **This is a business-model
risk, not a detail.**

### 5.1 Google Play (as researched, 2026-11-04)

Following the Epic settlement, Google opened Play to alternative billing and external checkout, with a
revised fee structure rolling out by region:

| Item | Figure (as reported) |
|---|---|
| Developers may use their own billing and link to external web checkout | Yes |
| Play Billing "billing fee" (US/UK/EEA) | 5% |
| IAP service fee — new installs | 20% |
| IAP service fee — reduced, for developers in certain Google programs | 15% |
| **Subscriptions service fee** | **10%** |
| Rollout: US/UK/EEA | June 30, 2026 |
| Rollout: Australia | Sept 30, 2026 |
| Rollout: South Korea, Japan | Dec 31, 2026 |
| **Rollout: rest of world (incl. Bangladesh)** | **Sept 30, 2027** |

**The decisive implication:** Bangladesh is in the "rest of world" cohort until **September 2027**. For
launch, assume **the old rules apply in our primary market** — Play Billing for digital subscriptions
purchased in the Android app, at the standard subscription service fee. Build for both and switch by region
flag when the new terms reach BD.

### 5.2 Apple App Store (as researched, 2026-11-04)

| Storefront | External purchase link | Apple's commission (as reported) |
|---|---|---|
| **US** | Allowed; no entitlement required for in-app links; "scare screens" barred | **0%**, temporarily, pending a court-set rate |
| **EU** | Allowed with the External Purchase Link Entitlement; cannot mix IAP and external for digital goods on the same storefront | Tier 1 ≈ 12% total (5% store services + 2% initial acquisition + 5% Core Technology Commission); Tier 2 ≈ 20% |
| **South Korea** | StoreKit External Purchase Entitlement; cannot combine with IAP | ~26% of user price incl. VAT; monthly reporting within 15 days of fiscal month end |
| **Japan** | Allowed | ~15% for a link to your website (7-day rule) / ~21% for in-app alternative payment (sources conflict — verify) |
| **Other regions, incl. Bangladesh** | **Prohibited** | **IAP only, 30%** (or 15% under the Small Business Program) |

**The decisive implication:** on iOS in Bangladesh, we must use **IAP**. Apply to the **Small Business
Program** (under US$1M annual proceeds → reduced commission) immediately — it is the single highest-ROI
30-minute task in the monetisation workstream.

> **Reported figures above conflict between sources in places (notably Japan).** Treat this section as a
> map of *where to look*, not as the final word. Before implementing billing, read Apple's and Google's own
> current developer documentation and record what you find, with dates, in this file.

### 5.3 Our dual-rail strategy

```
                    Where did the purchase START?
                               │
        ┌──────────────────────┼──────────────────────┐
        ▼                      ▼                      ▼
  Android app            iOS app                Web (any device)
        │                      │                      │
  Play Billing            StoreKit IAP          bKash / Nagad /
  (policy-required         (policy-required       card / bank
   in BD until 2027)        in BD)               via aggregator
        │                      │                      │
        └──────────────────────┴──────────────────────┘
                               ▼
                 ONE server-side `entitlements` row
                 (invariant I8 — identical access,
                  whatever the learner paid through)
```

**Price differentiation (legal and standard):** the web price is the headline price; store prices are set
higher to absorb the store commission, so our net is similar across rails.

| SKU | Web (bKash/Nagad/card) | Play / App Store |
|---|---|---|
| Monthly | ৳149 | ৳199 |
| Quarterly | ৳349 | ৳449 |
| Annual | ৳1,099 | ৳1,399 |

**Compliance discipline (this keeps us in the stores):**
- Inside the iOS app in BD, **never** link to, mention, or hint at web checkout. No "cheaper on our site",
  no browser button on the paywall, no price comparison.
- Web acquisition is driven by **marketing outside the app** (Facebook, TikTok, email, the OG share pages) —
  which is where our traffic largely comes from anyway, given Facebook's 64M BD reach.
- The web checkout page must work well on mobile browsers; this is the highest-margin rail and most of its
  traffic is mobile.
- Keep a region-flagged billing config so the Play/Apple rules can be switched per storefront as policy
  changes, without a client release.

### 5.4 Store-review risks to pre-empt

| Risk | Mitigation |
|---|---|
| "Account deletion not offered" rejection | Self-serve deletion is in v1 scope (`03 ON-10`) |
| Sign-in with Apple missing | Required when any third-party sign-in exists — ship it |
| Privacy manifest / data-use disclosures incomplete | Complete, accurate App Privacy and Play Data Safety forms; audio recording and its retention must be disclosed |
| Kids-category misclassification | Rate 12+/13+; do **not** opt into child-directed programmes |
| Subscription metadata | Price, period, trial terms and a link to Terms/Privacy must appear on the paywall itself |
| Rewarded-ad coercion | Rewards must be genuinely optional; never gate required content behind an ad |
| "Minimum functionality" | The free tier is a complete product — not a risk here, but keep it that way |

---

## 6. Entitlements (invariant I8)

```ts
// packages/schemas/src/entitlements.ts
export const FEATURES = {
  adsFree:              'ads_free',
  unlimitedHearts:      'unlimited_hearts',
  speechQuotaPerDay:    'speech_quota',        // numeric
  writingQuotaPerDay:   'writing_quota',       // numeric
  addaQuotaPerDay:      'adda_quota',          // numeric
  ieltsMocksUnlimited:  'ielts_mocks_unlimited',
  ieltsPracticePerDay:  'ielts_practice_quota',// numeric
  activeJourneys:       'active_journeys',     // numeric
  tournamentHostPerWeek:'tournament_host_per_week',     // numeric — AD-FREE hosts, rolling 7-day window
  tournamentHostAdGrants:'tournament_host_ad_grants_per_week', // numeric — extra hosts funded by rewarded ads
  offlinePacks:         'offline_packs',       // numeric or 'unlimited'
  fullHistory:          'full_history',
  vacationMode:         'vacation_mode',
  exclusiveCosmetics:   'exclusive_cosmetics',
  monthlyFreezes:       'monthly_freezes',     // numeric
} as const;

export const FREE_ENTITLEMENTS = {
  ads_free: false, unlimited_hearts: false,
  speech_quota: 20, writing_quota: 2, adda_quota: 2,
  ielts_mocks_unlimited: false, ielts_practice_quota: 3,
  active_journeys: 1, offline_packs: 0,   // 2026-12-05, AQ32: Super only (was 2)
  tournament_host_per_week: 3, tournament_host_ad_grants_per_week: 3,
  full_history: false, vacation_mode: false,
  exclusive_cosmetics: false, monthly_freezes: 0,
} as const;

export const SUPER_ENTITLEMENTS = {
  ads_free: true, unlimited_hearts: true,
  speech_quota: 200, writing_quota: 20, adda_quota: 20,
  ielts_mocks_unlimited: true, ielts_practice_quota: 9999,
  active_journeys: 2, offline_packs: 9999,
  tournament_host_per_week: 9999, tournament_host_ad_grants_per_week: 0,
  full_history: true, vacation_mode: true,
  exclusive_cosmetics: true, monthly_freezes: 2,
} as const;
```

**Rules**
1. `GET /v1/billing/entitlements` is the **only** source of truth. Clients cache it for 60 s and always
   re-check before a metered action.
2. The server enforces every quota. A client that asks for a 21st speaking attempt gets `403` with
   `code: QUOTA_EXCEEDED` and a paywall hint — it is never allowed to self-grant.
3. Entitlements are **recomputed, never incrementally patched**, from `subscriptions` + `payments` +
   promos + comps. A pure recompute function means a bug can always be fixed by re-running it.
4. Grace: 3 days of full access after a failed/missed renewal, then downgrade. Progress is never affected.
5. Comps (`source: 'comp'`) are admin-granted, audit-logged, and time-boxed.

**Offline packs — founder decision, 2026-12-05 (`05 §16` AQ32).** Offline download is a **Super feature**:
free `offline_packs` is **0** (it was 2). The founder first chose one unit at a time, then Super only, the
same day: "I don't want the user to download every section offline… at least without subscription they
need to watch ads." The server refuses a free learner the pack **body** with `402 ENTITLEMENT_REQUIRED`
(the manifest, which only states the size, is still served); a pack already on a device keeps working
offline, and leaving Super deletes nothing (`24 §5` P142–P143). Offline remains in the MVP (`20` PA-6), behind
Super. Where the offline upsell appears is open (MQ11).

---

## 7. Tax and regulatory

> **Not legal advice. Confirm all of this with a Bangladeshi chartered accountant before launch.**

| Topic | What we found / what to do |
|---|---|
| **Bangladesh VAT** | Standard rate 15%. Digital/SaaS services supplied in Bangladesh are generally within scope. **Action: engage a local CA to confirm the registration threshold, the correct Service Code for an e-learning subscription, and filing cadence (monthly VAT returns are standard).** |
| Price display | Show VAT-inclusive prices to BD consumers. Store `payments.vat_minor` per transaction from day one — retrofitting tax breakdowns is painful. |
| Store-collected tax | Where Apple/Google act as collector/remitter for a storefront, do not double-remit. Record the rail on every payment so the accounting split is unambiguous. |
| Income tax / corporate | Standard BD corporate rates; an e-learning entity may qualify for IT/ITES incentives — **ask the CA, the answer is worth real money.** |
| Entity | A Bangladeshi private limited company is needed for bKash/Nagad/SSLCOMMERZ merchant accounts. **Onboarding takes weeks — start in Phase 0** (`PLAN.md` Q4). |
| Foreign currency inflow | Diaspora revenue arriving via an international merchant-of-record needs a compliant inward-remittance path. A merchant-of-record (Paddle-style) for the international SKU simplifies both this and foreign VAT. |
| Consumer protection | Clear subscription terms, visible cancellation path, honest trial disclosure. Required by the stores and simply correct. |
| Data protection | Bangladesh's data-protection framework has been evolving; design to GDPR-grade defaults (`05 §10`) and we are very likely compliant with whatever lands. |
| Refund policy | Publish it. Honour it. Cheaper than disputes. |
| **IELTS trademark** | ⚠️ "IELTS" is a trademark of the British Council, IDP and Cambridge. **Do not** use the IELTS logo, claim affiliation, accreditation or official preparation status. Describe the product as *"IELTS-format practice"* and always label score output as our own estimate (`02 §8.4`). Have a lawyer review all IELTS-adjacent marketing copy. |

---

## 8. Unit economics model

### 8.1 Variable cost per paying learner per month (estimates — instrument and replace with real numbers)

| Cost | Estimate | Note |
|---|---|---|
| Speech scoring (Azure) | ৳8–22 | The dominant variable cost. Heavy users approach the 200/day quota. |
| AI (writing + Adda) | ৳4–12 | Capped by quota |
| CDN / storage | ৳1–3 | R2 has no egress fee; lesson packs amortise |
| Push / email | ৳0.3 | |
| Compute share | ৳2–4 | |
| **Total** | **≈ ৳15–41** | |
| Payment processing | ৳3–5 (web) / ৳20–60 (store) | Store commission dominates where it applies |

### 8.2 Contribution margin

| SKU | Gross | Processing | Variable | **Contribution** | Margin |
|---|---|---|---|---|---|
| Monthly, web (bKash) | ৳149 | ৳4 | ৳28 | **৳117** | 79% |
| Monthly, Play/App Store | ৳199 | ৳60 (30%) | ৳28 | **৳111** | 56% |
| Annual, web | ৳1,099 | ৳25 | ৳336 | **৳738** | 67% |
| Annual, Play/App Store | ৳1,399 | ৳420 | ৳336 | **৳643** | 46% |
| Family annual, web | ৳2,499 | ৳55 | ৳1,100 (5 seats, lower avg use) | **৳1,344** | 54% |

**Conclusions that should drive product decisions:**
1. **Web checkout is worth ~23 percentage points of margin on iOS.** Driving acquisition to web (legally,
   from outside the app) is the single biggest margin lever in the business.
2. **Annual plans are the goal**: better cash flow, better retention, and the variable cost is spread.
3. **Speech quota is the cost dial.** If margin compresses, reduce the Super quota from 200 to 120 (almost
   nobody is affected) before touching price.
4. A free user costs roughly ৳3–8/month in variable cost (speech quota + CDN) and returns ৳2–7 in ads.
   **The free tier is approximately break-even, by design** — it is an acquisition and credibility engine,
   not a loss leader to be minimised.

### 8.3 Break-even sketch

| Assumption | Value |
|---|---|
| Fixed monthly cost (infra + tools + 1 part-time content editor) | ≈ ৳95,000 (~$780) |
| Blended contribution per paying user | ≈ ৳110/month |
| **Paying users to cover fixed cost** | **≈ 870** |
| At 2% conversion, MAU needed | **≈ 43,500** |

That is the number that matters: **~44k MAU to cover costs**, with founder time unpaid. Add a founder salary
of ৳60,000/month and it becomes ~71k MAU. Both are reachable in a 83-million-internet-user market with a
Facebook-and-TikTok-led distribution strategy — but only if retention holds, which is why the Forest and the
pathway system get as much design attention as the lessons.

---

## 9. Metrics to instrument from day one

| Metric | Why |
|---|---|
| Conversion by trigger (§2.5) | Tells you which paywall to invest in |
| **`tournament.host_allowance_used` → ad watched vs → paid** ⭐ | Both outcomes are wins; track the split. If ad-take is very high and conversion very low, the ad path is too comfortable — consider lowering the +3/week cap rather than raising the price |
| **Interstitial-after-report → next-race rate** | The guardrail on `§3.5`. If showing the exit interstitial measurably reduces the rate at which learners start another race, move or drop it |
| **Tournament invite → install → first lesson** | The acquisition loop. Below 15% install-to-lesson means the OG page or onboarding is leaking (`03 TN-3`) |
| Conversion by rail | If bKash converts 3× better than cards, the checkout order changes |
| **Payment success rate by rail** | Below 92% means a broken integration, not reluctant users. Alarm on it. |
| Trial → paid, by rail (card-required vs not) | Validates the §2.3 decision |
| Churn by SKU and by cohort month | Annual vs monthly retention |
| Involuntary churn (failed renewal) | The dunning sequence's score |
| Revenue per rail, net of fees | The real number — use `payments.net_minor` |
| **Speech/AI cost per paying user** | Guard the margin; alarm at ৳25 |
| ARPDAU from ads, by placement | Catch a placement that earns little and costs retention |
| Refund and chargeback rate | |
| Family-plan seat utilisation | If seats go unused, the price is wrong |

---

## 10. Open questions

| # | Question |
|---|---|
| MQ1 | Confirm price points with 20–30 real BD learners before launch (a simple van Westendorp survey). ৳149 is reasoned, not validated. |
| MQ2 | SSLCOMMERZ or ShurjoPay as primary? Decide on: actual fee schedule in writing, sandbox quality, recurring/tokenisation support for bKash, and settlement speed. |
| MQ3 | Merchant-of-record (Paddle-style) for the international/diaspora SKU — worth the fee to solve foreign VAT and inward remittance? Leaning yes. |
| MQ4 | Does bKash tokenised agreement-based auto-debit actually work reliably for our merchant category? **Test it in sandbox before promising auto-renew on MFS.** |
| MQ5 | Should the Student discount be verified by institution code (easier to abuse, higher reach) or by document upload (ops cost)? Leaning institution code + anomaly monitoring. |
| MQ7 | Is 3 hosted tournaments / 7 days the right free allowance? It is the one number that trades acquisition reach directly against conversion pressure. Instrument `tournament.host_quota_blocked` from launch and revisit at 5,000 MAU (`PLAN.md` Q9). |
| MQ9 | Confirm AdMob rewarded-video **fill rate and median load time in Bangladesh** before launch. The ad-funded hosting model assumes an ad is usually available within a few seconds; if fill is poor, raise the ad-free allowance instead of leaving hosts stuck behind an ad that never loads. |
| MQ8 | Should a Super subscriber be able to *gift* a host slot to a free friend? It would deepen the social loop at negligible cost, but adds a gifting surface to build and abuse-check. Leaning yes for v1.5. |
| MQ11 | **Where does offline download sell Super, and what does it say?** Offline is Super only (AQ32, 2026-12-05), but `§2.5` lists no offline conversion trigger, and v0.1 has no way to buy Super (`20 §4`). Today a free learner who taps "download" gets a sheet that explains offline is part of Super, and nothing to tap but "got it" (`24 §5` P144). Before payments ship: is this a `§2.5` trigger (rank, copy, the variant offered), should a rewarded ad unlock a download, as hosting does (D15)? And `§2.5` says never to paywall the first 3 days of a new account: the server refuses a new free learner's download the same as anyone's — is the explanation sheet a paywall in that sense? |
| MQ6 | Re-verify every figure in §5 against Apple's and Google's own documentation, and record the verification date here. |
| MQ10 | **The entitlements contract disagrees with `§6`.** `§6` defines 15 feature keys (`speech_quota: 20`, `offline_packs: 2`, `tournament_host_per_week: 3`, …); `packages/schemas` `Entitlements.features` has 7 different ones (`offlineDownloads: boolean`, `personalisedRetention`, `speechDailyQuota`, …) and none of the tournament quotas. `Entitlements.source` is `none|play|appstore|web|comp`; `06`'s `entitlements.source` is `subscription|promo|comp|family|trial`. Changing the schema is an API-contract change (`CLAUDE.md §3.5`). Which shape is right? **Blocks T-056.** ✅ **Decided 2026-11-17 (founder):** **`§6` is canonical.** `packages/schemas` `Entitlements` is rewritten to `§6`'s keys and `06`'s `entitlements.source` enum (contract change). Unblocks `T-056`. **Done (FU-6):** `EntitlementFeatures` / `EntitlementSource` in `packages/schemas` (camelCase keys per `05 §4.3`); the per-tier values and the pure recompute `entitlementsFor` live in `learning-engine` (`CLAUDE.md §3.3`: "Does this user have Super?" is the engine's); an `apps/api` parity test ties the two — delegated to Claude. |
