# 04 — Brand, Design System & Motion

← back to [`PLAN.md`](../PLAN.md)

> **Design thesis:** Duolingo's *warmth and legibility*, Apple's *material restraint and spring physics*,
> Bangladesh's *colour courage*. Playful illustration inside a calm, confident shell.

---

## 1. Brand

### 1.1 Name & wordmark

| | |
|---|---|
| Name | **Boro Eilish** / **বড় ইলিশ** |
| Meaning | "Big hilsha" — the prized fish of the Padma; a national symbol of value and abundance |
| Pronunciation | *BO-ro EE-lish* |
| Wordmark | Custom lettering derived from **Baloo 2** (Latin) and **Baloo Da 2** (Bangla), with the `o` of "Boro" containing a stylised fish eye. Bilingual lockups: stacked (bn over en) and horizontal. |
| **Tagline (bn)** ⭐ | **ইলিশ করো বড়, ইংলিশ স্কিল গড়ো** |
| Tagline (en) | Grow your hilsha, build your English *(functional translation only — see §1.1.1)* |
| Short mark | A single hilsha silhouette in a circle — app icon, favicon, avatar fallback |

#### 1.1.1 How the tagline works — do not "fix" it

**ইলিশ করো বড়, ইংলিশ স্কিল গড়ো**

| Mechanic | Rule it implies |
|---|---|
| **Double rhyme.** The nouns rhyme with each other (ই-লিশ / ইং-লিশ are near-homophones) *and* the verbs rhyme with each other (বড় / গড়ো). Eight syllables carrying two rhymes is the whole reason the line sticks. | ⚠️ **It must be ইংলিশ, never ইংরেজি.** ইংরেজি is the correct standard word and a copy editor will want to change it — doing so destroys the pun and the line becomes ordinary. This is a tagline-only exception; everywhere else in the product, ইংরেজি is correct. |
| **তুমি register**, consistently: করো and গড়ো are both তুমি-imperatives. | Do not clip to কর / গড় — that is তুই, and it reads as disrespectful to an adult learner (`01 §9`). |
| **Inverted word order** in clause 1: natural Bangla is "ইলিশ বড় করো", inverted so বড় lands at the clause end for the rhyme. | Deliberate. Do not "correct" the order. |
| **It describes the rank mechanic**: making your hilsha big *is* climbing to the বড় ইলিশ rank (`§1.2.2`), which is the app's own name. | The tagline and the progression system say the same thing, by design. |
| The English version carries none of this. | For English-language marketing, prefer a positioning line — *"Learn in Bangla. Speak in English."* — over a literal translation. |

**Wordmark rules:** never stretch; never recolour the fish eye; minimum clear space = the height of the
"B"; minimum size 88 px wide (digital) / 22 mm (print). Monochrome versions required for single-colour use.

### 1.2 Mascot cast

A cast, not a single mascot — different characters carry different pedagogical jobs, which is what lets the
tone shift from playful to serious without breaking the world.

| Character | Bangla | Role | Visual | Where it appears |
|---|---|---|---|---|
| **Ilu** (ইলু) ⭐ | ইলু | The learner's companion and avatar base | **A cute little hilsha, always the same size and proportions** — a fixed, canonical character in the Duo mould. Silver body, iridescent teal-to-violet sheen along the back, big expressive eyes, dorsal fin that flicks. **Ilu never grows** (`§1.2.1`). The learner personalises *their* Ilu with fin colour, pattern and accessory (cap, glasses, gamcha scarf, headphones) — identity, not progress. | Everywhere. The learner's avatar *is* their Ilu. |
| **Boro Bhai** (বড় ভাই) | বড় ভাই | Teacher. Delivers grammar explanations. | Large, calm elder hilsha with reading glasses and a slight scar. Deliberate, slow movements. | The "বুঝিয়ে দাও" explanation sheets, Grammar Lab |
| **Chingri** (চিংড়ি) | চিংড়ি | Comic relief, mistake softener | A small, anxious, over-eager shrimp. Gets things wrong before you do. | Wrong-answer states, loading states, empty states |
| **Shapla** (শাপলা) | শাপলা | Forest guardian | A water-lily spirit; pale petals, gentle glow. Never speaks, only gestures. | The Forest, tree stage-ups, the Word Journal |
| **Kakra** (কাঁকড়া) | কাঁকড়া | The examiner | A stern but fair crab with a clipboard. Appears only for exams and checkpoints. | Exams, certificates, milestone gates |
| **Majhi** (মাঝি) ⭐ | মাঝি | The race starter | A weathered boatman with a bamboo pole and a brass whistle. Calls the countdown, waves the start, announces the podium. Warm, theatrical, never mocking the loser. | নৌকা বাইচ: lobby, countdown, podium |
| **Jaal** (জাল) | জাল | The gentle antagonist | A drifting fishing net. Never catches anyone; represents the pull of distraction. Appears *behind* Ilu when a streak is at risk, and dissolves when you study. | Streak-at-risk states, win-back notifications |

**Mascot rules**
- Ilu never speaks in English in the Bangla UI.
- Chingri takes the blame for mistakes, never the learner. ("চিংড়ি আবার গুলিয়ে ফেলেছে!")
- Kakra is never cruel. A failed exam gets: *"আবার দেখা হবে। এই তিনটা জিনিস ঠিক করে এসো।"*
- Jaal is never scary and never shames. No red, no urgency colours, no "you're losing everything".
- No character is ever used to sell a subscription aggressively. Paywalls are plainly designed, not emotionally manipulative.

#### 1.2.1 ⭐ Why Ilu never grows — and where hilsha progression lives instead

**Ilu is a fixed character.** Same size, same proportions, every learner, forever — the Duo model. A mascot's
value *is* its recognisability: it has to read at 24 px in a notification tray, on the app icon, on a
billboard, and in a TikTok thumbnail, and it has to be the *same* creature a new learner and a two-year
veteran both talk about. A mascot that varies per user cannot be any of those things.

Three concepts that must stay separate — conflating any two of them breaks both:

| Concept | What it is | Does it change? |
|---|---|---|
| **Ilu, the mascot** | The canonical cute little hilsha. Teaching moments, empty states, celebrations, app icon, marketing. | **Never.** Fixed size and proportions. |
| **The learner's avatar** | *Their* Ilu, personalised: fin colour, pattern, accessory. Profile, leaderboard rows, tournament boats. | Only by the learner's choice. It is **identity, not achievement**. |
| **The hilsha rank** (`§1.2.2`) | A small hilsha **silhouette badge** that grows with the band. | **Yes** — four stages, earned. |

So the tagline (*ইলিশ করো বড়…*) is kept by the **rank**, not by the mascot or the avatar. That is the
better home for it anyway: a rank is a **title you say out loud** — "আমি এখন বড় ইলিশ" — whereas an avatar
that silently got bigger is something only you notice.

#### 1.2.2 ⭐ The hilsha rank insignia

A small hilsha silhouette, band-tinted, shown wherever level is shown. Four stages, with the sub-level as
pips so the badge still moves often enough to feel alive.

| Stage | Bangla | Band | Silhouette |
|---|---|---|---|
| 1 | **জাটকা** (Jatka) | pre-placement, Beginner 1–2 | Slender juvenile outline, short fins. *(জাটকা is the real Bangladeshi term for a juvenile hilsha — the one the seasonal ban protects. Culturally precise, and it reads as "protected, still growing".)* |
| 2 | **কিশোর ইলিশ** (Kishor Ilish) | Beginner 3–5 | Longer body, fins filled out |
| 3 | **পূর্ণ ইলিশ** (Purno Ilish) | Medium | Full adult hilsha proportions, deep body |
| 4 | **বড় ইলিশ** (Boro Ilish) ⭐ | Advanced | Broadest flank, a golden rim at the gill. **The app's own name as a rank** — the ceiling, and the thing worth screenshotting. |

**Badge composition:** `[silhouette] [stage name] · [sub-level pips ●●●○○]`. The silhouette carries rarity
(4 steps, hard-won); the pips carry frequency (15 steps across the journey). Band alone would move too
rarely to feel like progress; pips alone would mean nothing.

**It tracks `band`, not XP.** XP is volume and is grindable, so an XP-derived rank is a participation
trophy. Band is gated by ability (θ thresholds, exam passes, pathway requirements in `02 §3`), so "বড় ইলিশ"
is a claim that survives scrutiny — which is the entire reason it is worth having.

**Where it appears**

| Surface | Treatment |
|---|---|
| Me tab | Inside `BandRing`, with the stage name beside it — the headline progress read |
| Next to the XP total | Small silhouette + pips, at `num-stat` scale |
| Every leaderboard row (league, friends, forest) | 16 px silhouette before the display name |
| Tournament lobby + results (`03 TN-5`) | Beside each player's boat, so the race shows who is who |
| Share cards (`§9`) | Alongside the avatar — a বড় ইলিশ badge needs no explanation |
| Certificates (`02 §9.3`) | Printed with the CEFR level |
| Band-promotion celebration (`§5.3`) | The badge transforms; this is the reveal moment |

**Rules**

| Rule | Why |
|---|---|
| **Derived from `band` + `sub_level`, never stored.** `hilshaRank()` is a pure function (`07 §4.7`); there is **no** `rank` column. | A stored copy drifts out of sync with the band. Deriving it makes that impossible. |
| **The rank never goes down.** If a band could ever drop, the badge holds the highest stage reached. | Invariant I4. |
| It is a **silhouette**, not a character. No face, no expressions, no accessories. | Keeps it legible at 16 px, keeps it unmistakable from the avatar, and keeps the art cost to four drawings. |
| It is **tinted by band**, not by the learner's cosmetics. | A rank you can recolour is not a rank. |

**Art deliverable:** 4 silhouettes + 1 pip treatment, in `packages/assets/ranks/`. **5 drawings** — against
the ~18 that a growing, expression-sheeted avatar would have needed. The cost of this redesign is negative.

### 1.3 Illustration style

| Axis | Direction |
|---|---|
| Form | Rounded, chunky, few-shape construction. Thick (3–5 px at 1×) outlines that vary in weight. No gradients inside characters — flat fills plus one soft shade and one highlight. |
| Colour | Saturated but not neon. Teal/silver base with mustard and shapla-pink accents. |
| Light | Single soft light from above-left; underwater caustic ripples as a *background* texture, never on characters. |
| Faces | Two dot eyes + a simple mouth. Expression carried by eye shape and body tilt. Max 6 canonical expressions per character (neutral, happy, surprised, worried, proud, thinking). |
| Format | **SVG** for UI illustration (crisp, themeable, tiny); **Lottie** for scripted celebration animations; **Skia** for the procedural forest scene; **sprite atlas PNG @2x/@3x** for forest tree stages (pre-baked, cheap to draw). |
| Rank insignia | Flat **silhouette** only — one fill, one optional rim light, no face and no interior detail, so it survives 16 px. Deliberately a different visual language from both the mascot cast and the rickshaw-art achievement badges, so the three are never confused (`§1.2.2`). |
| Badges ⭐ | Achievement badges use **Bangladeshi rickshaw-art** conventions: bold black outlines, flat saturated fills, floral/geometric borders, hand-lettered Bangla, small mirror-foil highlights. This is the most culturally distinctive visual asset in the product — commission a local rickshaw artist for the first 12 and derive the rest. |
| Forbidden | Stock-illustration gradients; 3D renders; photorealistic fish; any imagery of dead/cooked fish (the brand is a *living* hilsha); cartoon violence; religious iconography. |

---

## 2. Design language: the seven rules

| Rule | How it shows up |
|---|---|
| **1. Content first, chrome recedes** | Surfaces are near-neutral; colour is reserved for state, progress and brand moments. No decorative chrome on learning screens. |
| **2. One primary action per screen** | Exactly one filled primary button. Everything else is tinted, plain or icon-only. The lesson "CHECK" button is the archetype. |
| **3. Spring, not duration** | Interactive motion uses spring physics and is always interruptible. A learner tapping twice fast must never see a queue of animations. See §5. |
| **4. Depth by material, not shadow stacks** | Elevation comes from a translucent material layer + a single soft shadow + a 1 px hairline. Never three stacked shadows. |
| **5. Continuous curvature** | Squircle corners (`borderCurve: 'continuous'` on iOS; Skia/`react-native-squircle` elsewhere). A 16 px continuous radius reads calmer than a 16 px circular one — this is a large part of what "feels Apple". |
| **6. Celebrate briefly, then get out of the way** | Celebrations are ≤ 1.2 s, skippable by tap, and never block the next action. |
| **7. Earn every pixel of animation** | Animation communicates state change or spatial relationship. Decorative looping motion is only allowed in the Forest and on empty states. |

### 2.1 The three visual zones

The app has three distinct visual registers. Mixing them is the most common design error.

| Zone | Where | Character |
|---|---|---|
| **Surface** (calm) | Lesson player, exams, Reading/Writing labs, settings, reports | Near-neutral background, minimal colour, generous whitespace, no mascots except in feedback, no looping motion. **Readability is the only goal.** |
| **Dashboard** (warm) | Home, Me, Labs index, Journeys, Shop | Soft tinted cards, brand colour accents, illustrated icons, mascot present, gentle entrance motion. |
| **Deep** (immersive) | The Forest, celebrations, onboarding, certificate reveal | Full underwater scene, dark teal depth, caustics, particles, Shapla, ambient motion. **Never contains dense text.** |
| **Surface-race** (kinetic) ⭐ | নৌকা বাইচ: lobby, countdown, live standings, podium | The *water's surface* seen from slightly above — bright daylight teal, sun glitter, wake trails, boats. Energetic and loud where the Deep zone is calm. Deliberately the brand's only high-energy register, and it sits visually **above** the Forest, which grows below it. Text is minimal: names, numbers, positions. |

---

## 3. Colour

### 3.1 Palette concept

**শর্ষে ইলিশ** — hilsha in mustard sauce. The most iconic colour pairing in Bengali food: silver-teal fish
against golden mustard. That pairing *is* the brand palette.

| Role | Name | Bangla | Why |
|---|---|---|---|
| Primary | **Padma Teal** | পদ্মা | River water, the hilsha's iridescence. Distinct from Duolingo green. |
| Accent / reward | **Shorshe Gold** | শর্ষে | Mustard. XP, streaks, celebration, pearls. |
| Growth | **Kelp Green** | শৈবাল | Trees, forest, success states. |
| Celebration / premium | **Shapla Pink** | শাপলা | Water lily (national flower). Super tier, milestones. |
| Error / hearts | **Korai Red** | কোরাই | Hearts, errors. Used sparingly. |
| Depth / dark | **Meghna Deep** | মেঘনা | Dark theme base, the Forest, immersive zone. |
| Neutral | **Ilish Silver** | ইলিশ রুপালি | Cool-tinted greys (not pure grey — the whole product sits in cool light). |

### 3.2 Token ramps

All tokens live in `packages/tokens/src/colors.ts` as the single source of truth, exported to CSS custom
properties (web), a JS object (RN), and a Figma Tokens JSON.

```ts
// packages/tokens/src/colors.ts  — DO NOT hardcode hex anywhere else
export const palette = {
  teal: {
     50:'#E8FAF7', 100:'#C4F2EC', 200:'#8FE6DB', 300:'#52D5C5',
    400:'#1BBFAB', 500:'#00B3A0', 600:'#008174', 700:'#006156',
    800:'#00463E', 900:'#06302B',
  },
  gold: {
     50:'#FFF8E6', 100:'#FFEDBF', 200:'#FFDC85', 300:'#FFC94D',
    400:'#FFBB1F', 500:'#FFB300', 600:'#D18E00', 700:'#9A6800',
    800:'#6B4800', 900:'#452F00',
  },
  kelp: {
     50:'#E9FBF0', 100:'#C6F4D8', 200:'#8DE8B2', 300:'#4FD98A',
    400:'#28C76F', 500:'#15B05C', 600:'#0E8A47', 700:'#0A6836',
    800:'#064A26', 900:'#04311A',
  },
  shapla: {
     50:'#FFF0F5', 100:'#FFD9E6', 200:'#FFB0CC', 300:'#FF82AE',
    400:'#FF5C94', 500:'#F0397A', 600:'#C92260', 700:'#981748',
    800:'#6B0F33', 900:'#470A22',
  },
  korai: {
     50:'#FFEDEF', 100:'#FFD2D7', 200:'#FFA6B0', 300:'#FF7383',
    400:'#F74A5E', 500:'#E62E45', 600:'#C21E33', 700:'#941626',
    800:'#660F1A', 900:'#430A11',
  },
  meghna: {   // cool dark – the depth scale
    400:'#2A6B92', 500:'#1C5276', 600:'#123F5C', 700:'#0B2E44',
    800:'#061E2E', 900:'#03131E',
  },
  silver: {   // cool-tinted neutrals
     0:'#FFFFFF',  50:'#F7FAFB', 100:'#EDF2F4', 200:'#DCE5E9',
   300:'#C2CFD6', 400:'#9DAEB8', 500:'#788B97', 600:'#5A6B76',
   700:'#424F58', 800:'#2B343A', 900:'#171D21', 1000:'#0B0E10',
  },
} as const;
```

### 3.3 Semantic tokens

```ts
export const semantic = {
  light: {
    'bg/page':            palette.silver[50],
    'bg/surface':         palette.silver[0],
    'bg/surface-sunken':  palette.silver[100],
    'bg/surface-raised':  palette.silver[0],
    'bg/immersive':       palette.meghna[800],
    'border/hairline':    palette.silver[200],
    'border/strong':      palette.silver[300],
    'text/primary':       palette.silver[900],
    'text/secondary':     palette.silver[600],
    'text/tertiary':      palette.silver[600],   // DSQ3 — AA on white; same step as secondary in light
    'text/on-brand':      palette.silver[0],
    'text/on-gold':       palette.silver[900],   // gold ALWAYS takes dark text
    'brand/fill':         palette.teal[600],     // button fill, white label
    'brand/fill-hover':   palette.teal[700],
    'brand/tint':         palette.teal[50],      // tinted container
    'brand/text':         palette.teal[700],     // brand-coloured text on light bg
    'brand/vivid':        palette.teal[500],     // illustration/accent only, not text
    'reward/fill':        palette.gold[500],
    'reward/text':        palette.gold[700],
    'success/fill':       palette.kelp[700],     // DSQ4 — white-text step
    'success/text':       palette.kelp[700],
    'success/tint':       palette.kelp[50],
    'danger/fill':        palette.korai[600],
    'danger/text':        palette.korai[700],
    'danger/tint':        palette.korai[50],
    'premium/fill':       palette.shapla[500],
    'premium/text':       palette.shapla[600],
    'focus/ring':         palette.teal[600],     // DSQ2 — ≥ 3:1 on bg/page
  },
  dark: {
    'bg/page':            palette.meghna[900],
    'bg/surface':         palette.meghna[800],
    'bg/surface-sunken':  palette.meghna[900],
    'bg/surface-raised':  palette.meghna[700],
    'bg/immersive':       palette.meghna[900],
    'border/hairline':    '#1B3141',
    'border/strong':      '#2A4A5F',
    'text/primary':       '#EAF2F5',
    'text/secondary':     '#A6BCC8',
    'text/tertiary':      '#7D95A3',
    'text/on-brand':      palette.meghna[900],
    'text/on-gold':       palette.silver[900],
    'brand/fill':         palette.teal[400],     // dark bg → lighter fill, dark label
    'brand/fill-hover':   palette.teal[300],
    'brand/tint':         'rgba(0,179,160,0.14)',
    'brand/text':         palette.teal[300],
    'brand/vivid':        palette.teal[300],
    'reward/fill':        palette.gold[400],
    'reward/text':        palette.gold[300],
    'success/fill':       palette.kelp[400],
    'success/text':       palette.kelp[300],
    'success/tint':       'rgba(40,199,111,0.14)',
    'danger/fill':        palette.korai[400],
    'danger/text':        palette.korai[300],
    'danger/tint':        'rgba(246,74,94,0.14)',
    'premium/fill':       palette.shapla[400],
    'premium/text':       palette.shapla[300],
    'focus/ring':         palette.teal[300],
  },
} as const;
```

### 3.4 Verified contrast pairs

Computed with the WCAG 2.1 relative-luminance formula. **A CI check (`pnpm tokens:contrast`) must fail the
build if any pair in `packages/tokens/src/contrast/matrix.ts` drops below its stated minimum.** Ratios below
are that gate's figures (`Math.round(ratio × 100) / 100`), and `contrast.test.ts` asserts each one.
`border/hairline` is not in the matrix: DSQ1 keeps it quieter than a border that carries meaning, and the
test asserts it stays visible (> 1:1) and strictly below `border/strong`.

| Pair | Ratio | Requirement | Verdict |
|---|---|---|---|
| `silver.900` on `silver.0` (body text, light) | 17.02:1 | ≥ 4.5 | ✅ |
| `silver.600` on `silver.0` (secondary text) | 5.53:1 | ≥ 4.5 | ✅ |
| `text/tertiary` (`silver.600`) on `silver.0` | 5.53:1 | ≥ 4.5 | ✅ |
| white on `teal.600` (#008174) — primary button | 4.78:1 | ≥ 4.5 | ✅ |
| white on `teal.500` (#00B3A0) | 2.64:1 | ≥ 4.5 | ❌ **illustration only** |
| `teal.700` on `silver.0` (brand text) | 7.38:1 | ≥ 4.5 | ✅ |
| `silver.900` on `gold.500` (#FFB300) — reward chip | 9.48:1 | ≥ 4.5 | ✅ |
| white on `gold.500` | 1.79:1 | ≥ 4.5 | ❌ **never do this** |
| white on `korai.600` (#C21E33) | 5.95:1 | ≥ 4.5 | ✅ |
| white on `kelp.500` (#15B05C) | 2.84:1 | ≥ 4.5 | ❌ **illustration only** |
| white on `kelp.600` (#0E8A47) | 4.43:1 | ≥ 4.5 | ❌ not a white-text step |
| white on `kelp.700` (#0A6836) — `success/fill` | 6.89:1 | ≥ 4.5 | ✅ white text on success |
| `#EAF2F5` on `meghna.900` (dark body) | 16.6:1 | ≥ 4.5 | ✅ |
| `#A6BCC8` on `meghna.900` (dark secondary) | 9.54:1 | ≥ 4.5 | ✅ |
| `teal.300` on `meghna.800` (dark brand text) | 9.48:1 | ≥ 4.5 | ✅ |
| `focus/ring` (`teal.600`) on `bg/page` (`silver.50`), light | 4.56:1 | ≥ 3:1 | ✅ |
| `border/hairline` vs `bg/surface` (both themes) | 1.28:1 light / 1.27:1 dark | quieter than a meaningful border, by design (DSQ1) | ✅ visible (> 1:1) and strictly below `border/strong`. The 1.4:1 floor applies to borders that carry meaning, not to the hairline. |

### 3.5 Colour usage law

| Law | Reason |
|---|---|
| **Never colour-alone for meaning.** Correct = kelp fill **+ check icon + "ঠিক!"**. Wrong = korai fill **+ x icon + "আবার দেখো"**. | Colour-blind safety, invariant in `01 §7` |
| Gold is for *reward*, never for *status* or *warning*. | Prevents the "everything is gold" dilution |
| Korai red appears on at most one element per screen. | Red fatigue destroys its signal |
| Shapla pink means *premium or milestone*, nothing else. | Keeps the upsell legible without being shouty |
| The immersive zone is the only place with saturated backgrounds. | §2.1 |
| Charts use the dedicated 8-colour categorical sequence (§3.6), not semantic tokens. | Semantic colours in a chart lie |

### 3.6 Data-visualisation palette

Ordered, perceptually distinct in both themes, and distinguishable in deuteranopia:

```
1 #008174 teal-600     5 #8C5BD1 violet
2 #FFB300 gold-500     6 #0E8A47 kelp-600
3 #F0397A shapla-500   7 #B26B00 bronze
4 #1C5276 meghna-500   8 #E62E45 korai-500
```
Sequential (for heatmaps, e.g. the phoneme strip): `teal.50 → teal.200 → teal.400 → teal.600 → teal.800`.
Diverging (for "below/above target"): `korai.500 ← silver.200 → kelp.600`.

---

## 4. Typography

### 4.1 Families

| Role | Latin | Bangla | Licence | Notes |
|---|---|---|---|---|
| **Display** (headings, numbers-as-hero, wordmark, celebrations) | **Baloo 2** | **Baloo Da 2** | OFL | Same superfamily, designed together → perfect bilingual pairing. Rounded, friendly, high x-height. Use 600/700 weights only. |
| **UI / body** | **Inter** (variable) | **Hind Siliguri** | OFL | Inter for its UI-grade metrics and tabular figures; Hind Siliguri is the clearest Bangla UI face at small sizes. Weights 400/500/600/700. |
| **Reading** (long passages, stories, certificates) | **Source Serif 4** | **Noto Serif Bengali** | OFL | Serif improves sustained reading and signals "this is a text, not an interface". |
| **IPA / phonetics** | **Charis SIL** | — | OFL | Full IPA coverage with correct diacritic positioning. Inter's IPA coverage is incomplete. |
| **Mono** (admin, code, IDs) | **JetBrains Mono** | — | OFL | Admin only. |

**Loading strategy**
- Mobile: all families bundled as static assets via `expo-font` (no network, no FOUT). Subset Latin to
  `latin` + `latin-ext`; Bangla must ship **full** (conjunct coverage — do not subset Bangla by codepoint).
- Web: `next/font/local` with the same subsets, `font-display: swap`, preloaded for the two UI families only.
- Variable fonts where available (Inter, Noto Serif Bengali) to cut payload.
- **Bangla must never fall back to a Latin family.** Always declare the Bangla family explicitly first in
  the stack for Bangla text runs; mixed-script runs use `fontFamily: 'Inter, HindSiliguri'` so Bangla
  glyphs resolve correctly.

### 4.2 Type scale

A 1.2-ish modular scale, snapped to even numbers, with per-step line heights and letter-spacing. Bangla
needs **more line height** than Latin (conjuncts and reph/matra stack vertically): the Bangla line-height
multiplier is 1.12× the Latin one at the same size.

| Token | Size / LH (Latin) | LH (Bangla) | Weight | Tracking | Use |
|---|---|---|---|---|---|
| `display-xl` | 40 / 44 | 49 | Baloo 700 | −0.02em | Celebration numbers, onboarding hero |
| `display-l` | 32 / 38 | 43 | Baloo 700 | −0.02em | Screen titles in the Deep zone |
| `display-m` | 26 / 32 | 36 | Baloo 600 | −0.01em | Section heroes, certificate name |
| `title-l` | 22 / 28 | 31 | Inter 700 | −0.01em | Screen title (Surface zone) |
| `title-m` | 19 / 25 | 28 | Inter 600 | 0 | Card titles |
| `title-s` | 17 / 23 | 26 | Inter 600 | 0 | List row titles |
| `body-l` | 17 / 26 | 29 | Inter 400 | 0 | **Exercise prompt text — the most-read style in the app** |
| `body-m` | 15 / 23 | 26 | Inter 400 | 0 | Body, descriptions |
| `body-s` | 13 / 19 | 21 | Inter 400 | 0.01em | Captions, meta |
| `label-l` | 16 / 20 | 22 | Inter 600 | 0.01em | Button labels |
| `label-m` | 14 / 18 | 20 | Inter 600 | 0.02em | Chips, tabs |
| `label-s` | 11 / 14 | 16 | Inter 700 | 0.06em | Overline, all-caps badges |
| `read-l` | 18 / 30 | 34 | Source Serif 400 | 0 | Reading passages |
| `read-m` | 16 / 28 | 31 | Source Serif 400 | 0 | Story lines |
| `ipa` | 15 / 22 | — | Charis 400 | 0 | Phonetic transcriptions |
| `num-hero` | 56 / 56 | — | Baloo 700, tabular | −0.03em | Streak count, XP total |
| `num-stat` | 24 / 28 | — | Inter 700, tabular | −0.01em | Stat tiles |

**Rules**
- **Maximum 3 type styles per screen** (one title, one body, one label). More than that reads as a template.
- Always `fontVariantNumeric: 'tabular-nums'` for any number that changes (XP, timers, counts) — otherwise
  digits jitter.
- Exercise prompts use `body-l` at minimum. Never shrink the prompt to fit; wrap or scroll.
- Dynamic type: scale all tokens with the OS setting up to 200%. Test at 200% — `title-l` + `body-l` must
  not clip on a 360 dp screen.
- Line length: 60–75 Latin characters max for reading; Bangla ~45–55 characters.

### 4.3 Bangla typesetting specifics

| Issue | Rule |
|---|---|
| Conjuncts (যুক্তাক্ষর) | Must render as ligatures, not decomposed. Verify: ক্ষ, ঙ্গ, ষ্ট, হ্ম, ন্ত্র, স্ত্র, ক্ত, দ্ধ |
| Reph & hasanta | Verify positioning at all sizes: র্ক, ক্‌, ব্‌ |
| Numerals | Bangla ০–৯ available via a setting; **money is always Latin digits with ৳** |
| Punctuation | Bangla full stop is **দাড়ি (।)**, not a period, in Bangla prose. Use `.` only in English runs |
| Justification | Never justify Bangla — ragged right only (justification creates rivers with conjuncts) |
| Hyphenation | Off for Bangla |
| ZWNJ/ZWJ | Normalise on input (`07 §3.4`); never store stray joiners |
| Testing | Golden-image snapshot tests for a fixed conjunct string on each target OS version (`11 §8.3`) |

---

## 5. Motion

### 5.1 Principles

1. **Springs for anything the finger touched.** Durations for anything the system initiated.
2. **Interruptible always.** A new gesture retargets the running animation; it never queues or waits.
3. **Transform and opacity only** on the UI thread. Never animate layout, width/height, or colour on the JS
   thread. Use Reanimated worklets; `useNativeDriver` is implicit.
4. **Motion has a direction that matches the mental model.** Forward navigation enters from the right/below;
   dismissal exits the way it came.
5. **Reduced motion is a first-class mode**, not a degradation — it cross-fades, keeps all state changes
   legible, and removes nothing informational.

### 5.2 Spring presets

```ts
// packages/tokens/src/motion.ts  (Reanimated withSpring configs)
export const spring = {
  /** Default for taps, toggles, chips, card press. Snappy, no visible overshoot. */
  snap:    { damping: 26, stiffness: 420, mass: 1,   overshootClamping: false },
  /** Sheets, modals, drawers. Settles with a hint of weight. */
  sheet:   { damping: 30, stiffness: 260, mass: 1.1 },
  /** Celebration pops (XP burst, badge reveal). Deliberate overshoot. */
  pop:     { damping: 12, stiffness: 320, mass: 0.9 },
  /** Large layout moves, tree growth, forest pan. Slow and smooth. */
  flow:    { damping: 34, stiffness: 150, mass: 1.3 },
  /** Gesture-driven follow (drag, scroll-linked). Critically damped. */
  track:   { damping: 50, stiffness: 600, mass: 1,   overshootClamping: true },
} as const;

export const duration = {
  instant: 90,   // state colour change, ripple
  fast:    160,  // fade, hairline reveal
  base:    240,  // cross-fade between content
  slow:    400,  // screen transition fallback
  ambient: 2400, // forest sway loop period
} as const;

export const easing = {
  // Apple-like asymmetric curve for system-initiated motion
  standard:  'cubic-bezier(0.32, 0.72, 0, 1)',
  decelerate:'cubic-bezier(0.16, 1, 0.3, 1)',
  accelerate:'cubic-bezier(0.7, 0, 0.84, 0)',
} as const;
```

### 5.3 Signature motion moments

| Moment | Spec |
|---|---|
| **Answer correct** | Option chip fills `success/tint` → scales 1.0→1.04→1.0 (`spring.snap`) · check icon draws in 160 ms · a 3-particle gold burst (skipped in lite/reduced) · success haptic · the "CHECK" button morphs to "CONTINUE" by width spring, no cross-fade |
| **Answer wrong** | Chip fills `danger/tint` · **no shake** (shake reads as scolding; we use a single 6 px horizontal settle instead) · Chingri peeks in from the bottom-left · explanation sheet slides up with `spring.sheet` · warning haptic |
| **XP award** | Number counts up over 420 ms with `decelerate`, tabular digits · gold ring sweeps the progress arc · `spring.pop` on the final value |
| **Streak tick** | Flame scales with `spring.pop`, warm radial glow fades in over 240 ms and out over 600 ms, one strong haptic. At milestone days, full-screen celebration (≤ 1.2 s, tap to skip) |
| **Tree growth** ⭐ | On session end, the tree's `scale`/`leafCount` lerps from previous to new value over 1,100 ms with `spring.flow`; 2–4 new leaves unfurl with staggered 80 ms delays; a light shaft brightens; Shapla drifts past once. **This is the single most important animation in the product** — it is the daily payoff for a 45-day commitment. Budget real craft here. |
| **Forest** | No pan or zoom (`03 §7.7`, P82): every tree fits on screen and stands still. Ambient only: breathing light rays and slow bubbles; off with reduced motion |
| **Race countdown** ⭐ | Majhi raises the pole · `CountdownRing` sweeps 3→2→1 with one `spring.pop` and one haptic per digit · on "বাইচ শুরু!" the boats lurch forward together and the first item slides in. ≤ 1.4 s, and **not skippable** — it is the synchronisation moment. |
| **Boat advance** | Each standings update lerps boat `translateX` with `spring.flow` over 600 ms. **Never animate a boat backwards** — if a player is overtaken, the *others* move forward past them. Being visibly dragged backwards reads as punishment, against the spirit of invariant I4. |
| **Overtake** | A brief wake splash + light haptic, only when **your own** boat passes or is passed. Not for other players' overtakes, or a 10-boat race becomes a haptic storm. |
| **Per-item timer** | A thin arc draining around the item card; turns `reward/fill` at 50% and `danger/fill` at 80% — colour **plus** the arc's own geometry, never colour alone. No ticking sound. |
| **Podium** | Three boats glide in bottom-to-top (3rd, 2nd, 1st) with staggered `spring.pop`; the winner gets a sun-glitter burst (1 particle in `lite` mode). ≤ 2 s, skippable after the first beat. |
| **Level / band promotion** | Deep-zone takeover: camera dives, light blooms, **the rank insignia transforms into its next stage** (old silhouette cross-dissolves into the new one over 700 ms with a `spring.pop` and a gold rim sweep, the new stage name typing in beneath it), new tree species silhouette revealed, achievement badge `spring.pop`. 2.2 s, skippable after the rank beat. |
| **Screen transitions** | Expo Router native stack. iOS: default slide + the SDK-55 Apple zoom transition for card-like pushes. Android: Material shared-axis X. |
| **Bottom sheets** | Native sheet (iOS form sheet / Android) with detents `[0.4, 0.9]`, `spring.sheet`, backdrop blur (expo-blur, stable on Android 12+) |
| **Loading** | **Never a spinner on a learning screen.** Skeletons matching final layout. If > 800 ms, Chingri appears doing something useless and funny. |
| **Tab change** | Icon `spring.snap` scale 1.0→0.92→1.0, label weight 400→600, selection pill slides with `spring.snap` |

### 5.4 Haptics map

| Event | iOS | Android |
|---|---|---|
| Correct answer | `impactLight` | `EFFECT_TICK` |
| Wrong answer | `notificationWarning` | `EFFECT_DOUBLE_CLICK` |
| Lesson complete | `notificationSuccess` | `EFFECT_HEAVY_CLICK` |
| Streak milestone | `notificationSuccess` ×2, 120 ms apart | pattern |
| Tree stage up | `impactMedium` then `impactHeavy` | pattern |
| Race countdown digit | `impactLight` ×3 | `EFFECT_TICK` ×3 |
| Your boat overtakes / is overtaken | `selection` | `EFFECT_TICK` |
| Race won | `notificationSuccess` ×2 | pattern |
| Button press | `selection` | `EFFECT_TICK` |
| Error / blocked | `notificationError` | `EFFECT_DOUBLE_CLICK` |

Respect the OS haptics setting and the in-app toggle. Never haptic on scroll or on every keystroke.

---

## 6. Layout & components

### 6.1 Space scale (8 pt grid, with 4 pt half-steps)

```
space: 0, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96
```
Screen gutter: **16** (mobile), **24** (tablet ≥ 744 dp), **auto-centred max 680** (web content column).
Vertical rhythm between sections: **24**. Inside a card: **16**. Between related items: **8**.

### 6.2 Radii (continuous curvature)

```
radius: { xs: 6, sm: 10, md: 14, lg: 20, xl: 28, pill: 999 }
// RN: borderCurve: 'continuous' (iOS 13+). Android/web: squircle path via Skia for lg+ surfaces.
```
Buttons `pill` (primary CTA) or `md`. Cards `lg`. Sheets `xl` top-only. Chips `pill`. Inputs `md`.
Avatars `pill`. Images `md`. **Never mix more than two radii on one card.**

### 6.3 Elevation (material, not shadow stacks)

| Level | Light | Dark |
|---|---|---|
| `flat` | no shadow, `border/hairline` 1 px | hairline only |
| `raised` | `0 1px 2px rgba(11,46,68,0.06)` + `0 4px 12px rgba(11,46,68,0.06)` + hairline | hairline + `bg/surface-raised` |
| `overlay` | `0 8px 28px rgba(11,46,68,0.12)` + hairline | `0 8px 28px rgba(0,0,0,0.5)` |
| `material` | `expo-blur` intensity 40, tint `light`, + hairline | intensity 50, tint `dark` |

In dark theme, elevation is expressed by **surface lightness**, not by shadow. Use `material` for tab bars,
nav bars, and sheet headers — this is a large part of the Apple feel. Disable blur in `lite` mode (fall back
to a 94%-opacity solid).

### 6.4 Breakpoints & responsive behaviour

| Breakpoint | Width | Behaviour |
|---|---|---|
| `xs` | < 360 dp | 6-tab bar collapses Social into Me; `display-*` drops one step; forest pinch-zoom defaults further out |
| `sm` | 360–599 | Base mobile layout |
| `md` | 600–743 | Larger type, 2-column Lab grid |
| `lg` | 744–1023 (tablet) | Sidebar nav replaces tab bar, 2-pane (list + detail) in Labs/Review |
| `xl` | ≥ 1024 (web) | Persistent left sidebar, centred 680 px content column, right rail for streak/league |

### 6.5 Core component inventory

`packages/ui` must export these. Each needs: all states (default/hover/pressed/focus/disabled/loading),
both themes, RTL-safe layout (future-proofing), and a Storybook story.

**Primitives** — `Text` (token-typed) · `Box` · `Stack`/`HStack` · `Pressable` (with haptic prop) ·
`Icon` (SVG set) · `Image` (with blurhash placeholder) · `Divider` · `Spacer` · `Skeleton` · `Portal`

**Controls** — `Button` (variants: `primary` `secondary` `tinted` `plain` `danger`; sizes `sm` `md` `lg`;
`loading`; the **3-D "pressable slab"** variant used for the lesson CTA, with a 4 px bottom edge that
compresses on press) · `IconButton` · `Chip` / `ToggleChip` · `Switch` · `Slider` · `SegmentedControl` ·
`TextField` (with Bangla/Latin input mode) · `TextArea` (with live word count) · `OtpInput` ·
`SearchField` · `Stepper`

**Containers** — `Card` · `ListRow` · `Accordion` · `BottomSheet` · `Modal` · `Toast` · `Banner` ·
`EmptyState` (always: illustration + one line + one action) · `Tabs` · `TabBar` · `NavBar` · `Sidebar`

**Learning-specific** ⭐ — `ExerciseShell` (prompt + body + footer CTA + hearts + progress) ·
`OptionChip` · `WordTile` (for `tap_build`) · `BlankInput` · `MatchGrid` · `AudioButton` (with waveform
state) · `MicButton` (idle/recording/processing/scored) · `WaveformCompare` · `ExplainSheet` ·
`WordCard` (gloss, IPA, audio, mnemonic, examples) · `MnemonicCard` · `PassageReader` (with tap-to-gloss) ·
`RubricFeedback` · `ErrorHeatmapText`

**Gamification** — `StreakFlame` · `GoalRing` · `XpBurst` · `HeartRow` · `PearlCount` · `QuestCard` ·
`ChestOpen` · `BadgeTile` (rickshaw-art frame) · `LeagueRow` · `LeaderboardList` · `SkillRadar` ·
`PhonemeHeatStrip` · `ProgressPathNode` · `BandRing` · `RankInsignia` (silhouette + stage name + pips;
sizes `xs` 16 px for list rows, `sm` for stat lines, `lg` for the Me tab and the promotion reveal)

**Forest** — `ForestCanvas` (Skia) · `TreeSprite` · `TreeStageMeter` · `WordJournalLeaf` ·
`ForestScoreBadge` · `ShareCardPreview`

**Tournaments** ⭐ — `RaceCanvas` (Skia: water surface, boats, wakes) · `BoatAvatar` (the learner's Ilu in a
boat, colour-keyed per player) · `LobbyRoster` · `JoinCodeDisplay` (large, tap-to-copy, unambiguous glyphs) ·
`JoinCodeInput` (6-cell, auto-advance, paste-aware) · `CountdownRing` · `RaceHud` (item progress, per-item
timer arc, your position) · `LiveStandingsStrip` (compact, always visible during the race) · `PodiumBoats` ·
`ResultRow` · `GroupMissBadge` ("৮ জনের ৬ জন ভুল") · `MissedItemCard` · `PracticeCtaButton` (the report's
primary action) · `HeadToHeadRecord` · `HostQuotaMeter`

### 6.6 App shell — the tab bar (MVP)

Founder review of the first phone build (2026-11-21): settings, achievements and account sat as a stack of
buttons at the bottom of Home — undiscoverable, inconsistent (one bordered, the rest plain) and growing with
every feature. `01 §5` already defines the information architecture; v0.1 builds it, minus Social (deferred to
v0.2 with tournaments, `20 §2`).

| Tab | Label (bn / en) | Icon | Root screen holds |
|---|---|---|---|
| 1 | বাড়ি / Home | `home` | Today: continue, goal, quests, due count, tree glance |
| 2 | শেখো / Learn | `path` | The Path (unit map) |
| 3 | রিভিউ / Review | `review` | Due cards (start session) + ভুল খাতা entry |
| 4 | বন / Forest | `tree` | The forest list → tree journals |
| 5 | আমি / Me | `profile` | Rank + report summary, achievements, settings, account & data |

Rules:

- **Always icon + label.** No icon-only tabs: a label is what makes a destination discoverable (§6.12).
- `material` elevation (§6.3), hairline top edge, safe-area bottom inset. Active tab: icon and label in
  `brand/text`, label `label-m` 600, a `brand/tint` pill behind the icon that slides with `spring.snap`
  (§5.3 "Tab change"); inactive `text/secondary`. Selection haptic.
- **Visible on the five roots only.** Full-screen flows (lesson, review session, mistakes retry, placement,
  onboarding) and pushed detail screens (settings, account, a tree's journal, report) hide it — a flow has its
  own exit (✕), a detail screen has a back arrow.
- A tab re-tap scrolls its root to the top. Tab state survives switching (each tab is its own stack).
- `xs` widths (< 360 dp): labels drop to `label-s`; never truncate to icon-only.

### 6.7 Screen anatomy — three templates

Every screen is one of three templates. Do not invent a fourth.

| Template | Used by | Top | Body | Bottom |
|---|---|---|---|---|
| **Tab root** | the five roots | `TopBar`: screen title left, at most two status/actions right | scroll, gutter 16, section rhythm 24, **section headers** (`title-s`) group cards | tab bar |
| **Flow** | lesson, review session, retry, placement, onboarding | `FlowBar`: ✕ (asks before quitting a lesson), progress, hearts | content block **vertically centred** in the space between bar and dock; scrolls only when taller than that space | **action dock** pinned to the bottom (safe area + keyboard aware) holding the one primary button |
| **Detail** | settings, account, report, achievements, tree journal | `NavBar`: back arrow + title (`title-m`) | scroll, grouped `ListRow`s / cards with section headers | nothing (or one pinned primary action when the screen has one) |

A screen never ends with its primary action stranded mid-screen above empty space: if a screen has one primary
action, it lives in the bottom dock (Flow) or in the first card (Tab root), never floating after the content.

### 6.8 Home (tab root)

Order, top to bottom — the first screenful answers "what do I do now?" without scrolling:

1. **Status strip** (part of the `TopBar`, right side, at most two items — §6.7): the streak flame + days and
   the pearls. Each is a button with a visible number and opens a small sheet that **says what it is and how
   to grow it** — nothing in the strip is decoration (§6.12).
2. **Hero "continue" card** — the screen's single primary action: the unit and lesson name, a mini path of the
   next 3 nodes, and the slab button "চালিয়ে যাও". Brand-tinted (`brand/tint` surface), the only tinted card.
3. **আজ (Today)**: the daily goal ring with "২০ / ৫০ XP" beside it and the hilsha rank insignia (tap: what
   the rank means), then the day's quests (hidden when none).
4. **রিভিউ**: due count with a secondary "রিভিউ শুরু করো" when > 0, otherwise the calm "nothing due" line.
5. **বন glance**: the growing tree, its stage and progress — tapping opens the Forest tab.

No settings/achievements/account links on Home — they live in **আমি** (§6.6). No card has a different border
treatment from its siblings: all cards are `raised` (§6.3) except the hero.

### 6.9 The lesson (Flow template)

```
┌──────────────────────────────────┐
│ ✕   [══════════🐟───────]   ♥ 5  │  FlowBar
│                                  │
│                                  │
│      prompt (title-m)            │
│      exercise body               │  centred block
│                                  │
│                                  │
├──────────────────────────────────┤
│  [        মিলিয়ে দেখো        ]   │  action dock
└──────────────────────────────────┘
```

**The answer dock.** After "মিলিয়ে দেখো" the dock itself becomes the feedback panel: it grows upward with
`spring.sheet`, tinted `success/tint` or `danger/tint`, with the icon, the verdict line, the correct answer (on a
miss), the next-review line, the ℹ️ "বুঝিয়ে দাও" button when an explanation exists, and the slab button
"চালিয়ে যাও" in the same place the check button was — the thumb never moves. The exercise above stays visible
(answered state). Reduced motion / lite: the panel appears without the slide.

**The progress bar — "স্রোত" (the current).** Not a thin line: a 14 dp pill track (`bg/surface-sunken`) whose
fill (`brand/fill`) carries a lighter highlight band along its top third (the water's sheen) and a small hilsha
silhouette riding at the fill's leading edge.

- Advancing: the fill grows and the fish swims forward with `spring.flow`; it settles with a tiny tail-flick
  (rotate ±6°, `spring.pop`). Transforms only (`scaleX` on the fill, `translateX` on the fish).
- **টানা (run) state:** after 3 consecutive first-try correct answers in the session, the fill turns
  `reward/fill` (mustard — শর্ষে ইলিশ) and a small "৩ টানা!" label floats up from the fish for ≤ 1.2 s (§2 rule 6).
  A miss returns the fill to brand colour — calmly, no red, nothing taken away (I4). Purely visual: it
  awards nothing.
- Reduced motion / lite: no swim, sheen or float — the fill and fish jump to the new position.
- The bar's accessible value is the percentage; the run label is announced politely.

**Quitting.** ✕ opens a sheet: "পাঠ ছেড়ে যাবে? এখন পর্যন্ত যা শিখেছ তা থাকবে।" with "চালিয়ে যাও" (primary) and
"ছেড়ে যাও" (plain). Android back does the same.

### 6.10 আমি — Me (tab root)

The home of everything about *you*, as grouped rows: a header with the rank insignia (`lg`) and stage name; a
**report** card (this week's XP, lessons, minutes — tap for the full report); **অর্জন** (achievements, with the
unlocked count); then a settings group (**সেটিংস**, **অ্যাকাউন্ট ও ডেটা**). Every row is a `ListRow`: icon,
label, optional value, chevron — the same treatment for all of them.

### 6.11 Errors and offline — one voice

- **Offline is one banner, not N cards.** When a request fails with a network error or timeout, the app shows a
  single `Banner` under the top bar of the current screen — "ইন্টারনেট নেই। যা আছে তা দেখাচ্ছি।" with one
  "আবার চেষ্টা" action that refetches everything that failed. Sections keep their last data, or their
  skeleton if they never loaded; they never each render their own "try again" card for a network failure.
  The banner leaves on its own as soon as any request succeeds.
- A **server** error (5xx / a stable problem code) on one section shows that section's inline error with its
  own retry — one per screen at most; if several sections fail the same way, one card for the screen.
- A failed **answer** in a lesson shows in the action dock (retry + a way to leave), never as a card that
  stacks under the exercise.

### 6.12 Discoverability — no hidden features

1. Every tappable thing looks tappable (a button, a row with a chevron, a card with a visible affordance).
   No gesture-only actions; a long-press or swipe always has a visible equivalent.
2. Every number on screen has a label, and tapping a status number explains it.
3. Icons in navigation always carry a text label.
4. Empty states say what will appear here and how to make it appear (`EmptyState`: illustration + one line +
   one action).
5. A disabled control says why when tapped (a short toast), rather than doing nothing.

---

## 7. Performance budget (invariant I7)

### 7.1 Targets on the floor device (Android 10, 2 GB RAM, Snapdragon 4-series class)

| Metric | Budget |
|---|---|
| Cold start → interactive home | ≤ 3.5 s |
| Warm start | ≤ 1.2 s |
| Time to first exercise from "Continue" tap | ≤ 700 ms (content cached) |
| Scroll & animation | 60 fps, ≤ 1% dropped frames over a 10 s unit-map scroll |
| Lesson screen JS bundle (mobile, after code-split) | ≤ 420 KB |
| Web: LCP / INP / CLS | ≤ 2.5 s / ≤ 200 ms / ≤ 0.1 (p75, 4G Dhaka) |
| Memory high-water during a lesson | ≤ 280 MB |
| Forest scene | ≤ 350 draw calls, ≤ 16 ms/frame |
| Race canvas (10 boats) | ≤ 200 draw calls, ≤ 16 ms/frame. Boats are sprites and wakes are one instanced quad strip — **no per-boat particle system** |
| APK/AAB download size | ≤ 45 MB (excluding downloadable lesson packs) |
| Audio per lesson (standard quality) | ≤ 1.2 MB |

### 7.2 Rules that keep the budget

- **No JS-thread animation.** Reanimated worklets only; verified by a lint rule banning `Animated` from
  `react-native` in app code.
- Images: WebP/AVIF, exact-size variants from the CDN, `blurhash` placeholders, `expo-image` with
  `recyclingKey` in lists.
- Lists: `FlashList`, stable keys, `estimatedItemSize` set, no closures created in render.
- Forest: **pre-baked sprite atlases per tree stage**, not procedural geometry. One Skia canvas, one
  `useFrameCallback`. Particles pooled, never allocated per frame.
- Lottie only for discrete celebrations, never looping in the background, max 140 KB per file, no raster
  layers inside.
- Code-split by route (Expo Router lazy) and by feature (`Forest`, `IELTS`, `Admin` are separate chunks).
- Fonts bundled, no runtime font fetch.
- A **CI performance gate**: bundle size, a Maestro/Detox flow measuring TTI and frame drops on an emulator
  profile matching the floor device. Regression > 10% fails the build. See `11 §8.4`.

### 7.3 `lite` mode (auto-detected)

```ts
// packages/ui/src/perf/liteMode.ts
export function detectLiteMode(d: DeviceInfo): boolean {
  if (d.userOverride !== 'auto') return d.userOverride === 'on';
  return (
    d.totalMemoryMB   <  3072 ||
    d.androidApiLevel <  29   ||
    d.isLowRamDevice  === true ||
    d.reduceMotion    === true ||
    d.recentAvgFps    <  48
  );
}
```

| In `lite` mode | Change |
|---|---|
| Particles | 220 → 60 max; XP burst 3 → 1 |
| Blur (`material`) | replaced with 94% opaque solid |
| Caustics shader | off |
| Forest parallax | 3 layers → 2 |
| Light-ray breathing | off (rays stay at rest; the bubbles keep rising) |
| Race water glitter + wakes | off; boats still advance, because position is informational |
| Lottie celebrations | replaced with a static illustration + `spring.pop` |
| Shadows | `raised` collapses to hairline only |
| Audio prefetch | current item only, not lesson-ahead |

The learner is **never told** they are in lite mode unless they open Settings — no second-class messaging.

---

## 8. Dark mode

Not an inversion. The dark theme is the **river at depth**: cool, deep, slightly blue, with the same warm
gold rewards so celebrations still feel warm.

| Rule | Detail |
|---|---|
| Base | `meghna.900` page, `meghna.800` surface, `meghna.700` raised |
| No pure black | OLED black makes the brand feel cold and the forest incoherent |
| Brand flips lightness | Light theme uses `teal.600` fill + white label; dark uses `teal.400` fill + dark label |
| Reward stays warm | `gold.400`, never desaturated |
| Illustration | Characters get a dark-theme variant with a cooler shade and a brighter rim light. **Do not just reduce opacity.** |
| Forest | Already dark — the Deep zone is identical in both themes, which makes theme switching feel natural |
| Images/photos | 92% opacity overlay to prevent glare |
| Default | Follow system; manual override in Settings |

---

## 9. Share-card design spec

| Property | Spec |
|---|---|
| Renderer | `satori` (JSX → SVG) + `resvg-js` (SVG → PNG) in a BullMQ worker. Fonts embedded from the same files the apps bundle. |
| Safe area | 72 px padding; nothing important in the outer 10% (platform crops) |
| Mandatory elements | the learner's Ilu avatar · **their hilsha rank insignia** (`§1.2.2`) · one large **real number** · a Bangla headline (`display-l`) · an English subline (`body-m`) · the wordmark + `boroeilish.com` |
| Forbidden | the learner's phone/email · follower counts · anything implying IELTS affiliation · empty superlatives |
| Backgrounds | per card type, from a set of 6 pre-designed underwater gradients + caustics texture |
| Forest card ⭐ | renders the learner's **actual** forest silhouette (tree species, count, stages) — unique per user, which is what makes it worth posting |
| Race-result card ⭐ | the real finishing order as boats on the water, with names, scores and accuracy. The winner's card is visually distinct. **Everyone can share it, not only the winner** — a 3rd-of-5 card still carries the join code and short link, which is exactly what makes this the acquisition surface (`03 TN-3`). |
| Sizes | `1080×1080` (square), `1080×1350` (FB/IG feed — primary), `1080×1920` (story), `1200×630` (OG) |
| Caching | Deterministic cache key `{type}:{userId}:{statsHash}:{size}`; stored on R2, CDN-cached, regenerated only on stat change |
| Localisation | Bangla headline by default; English variant available via a toggle before sharing |

---

## 10. Design assets & handoff

| Asset | Owner | Format | Location |
|---|---|---|---|
| Figma library | Designer | Figma, variables bound to `packages/tokens` via Figma Tokens plugin | Figma project `Boro Eilish / DS` |
| Icon set (~180 icons) | Designer | SVG 24×24 grid, 2 px stroke, exported to `packages/ui/src/icons` via SVGR | repo |
| Mascot expression sheets | Illustrator | SVG + Lottie | `packages/assets/mascots` |
| Rickshaw-art badges | Commissioned artist | 1024×1024 PNG + SVG frame | `packages/assets/badges` |
| Tree sprite atlases | Illustrator | PNG @1x/@2x/@3x, 6 stages × 4 species | `packages/assets/forest` |
| Sound design (≤ 14 SFX) | Contractor | 48 kHz AAC, ≤ 40 KB each | `packages/assets/sfx` |
| Token export | Automated | `pnpm tokens:build` → CSS vars, RN object, Figma JSON, Tailwind preset | CI |

**Prompts, free tools and the artist brief for the mascots, badges, app icon and SFX:**
`25-ASSET-PROMPTS.md`.

**Handoff rule:** a design is "done" when its tokens exist in `packages/tokens`, its component exists in
`packages/ui` with a Storybook story, and its contrast pairs are in the CI matrix. A Figma file alone is
not a deliverable.

---

## 11. Open questions

| # | Question |
|---|---|
| DQ1 | Commission a custom display typeface for the wordmark, or stay with Baloo-derived lettering? (Cost vs distinctiveness.) |
| DQ2 | Rickshaw-art badges: commission a named local artist (authentic, PR-worthy, slower) or an in-house illustrator working in the style (faster, cheaper)? Recommendation: commission 12, derive the rest. |
| DQ3 | Is `teal.600` distinctive enough against Duolingo green at app-icon scale? Test icon recognition at 48 px against a tray of competitor icons. |
| DQ5 | The race zone is the brand's only loud register (`§2.1`). Does daylight-surface teal with sun glitter sit coherently beside the dark Deep zone, or read as a different app? Mock both side by side before building `RaceCanvas`. |
| DQ6 | Join-code glyphs: Crockford base32 already drops I/L/O/U. Should `JoinCodeDisplay` also use a numeral style that visually separates 0/O and 1/I? A mistyped code is a lost player. |
| DQ7 | Mascots, rickshaw badges and the app icon: commission people for the finals (Ilu and the 12+ badges, as `§1.3` says), or ship AI-assisted art for v0.1? AI-made art is weakly protectable and every tool's free-tier terms differ. Prompts, tools and the artist brief: `25-ASSET-PROMPTS.md`. |
| DQ4 | Ambient forest audio: ship at launch, or does it risk feeling cheap without proper sound design? Recommendation: ship silent, add in v1.5 with a real sound designer. |

### 11.1 Raised by the contrast gate (`pnpm tokens:contrast`, 2026-11-10)

`§3.4` says its ratios were computed by hand and that the CI check is the real gate. The check
(`packages/tokens/src/contrast/check.ts`) contradicted five figures in `§3.4`. Each was tracked as a
`knownIssue` in `packages/tokens/src/contrast/matrix.ts` so it printed on every run and did not silently
pass. Fixing one meant changing a token, which is a founder decision (`CLAUDE.md §12`). The decisions
below are applied (FU-3): no row sets a `knownIssue`, and `§3.4` / `§3.6` match the gate.

**Independently re-verified** with the WCAG 2.1 relative-luminance formula in a second implementation.
`white on teal.600 = 4.78:1` was confirmed exactly as the doc stated; these five were not. The measured
column is the figure the gate reported when the question was opened.

| # | Question | Measured | `§3.4` claims |
|---|---|---|---|
| **DSQ4** ⚠️ | **`white on kelp.600` fails AA.** `§3.4` records 5.0:1 ✅ and instructs "use `kelp.600`+ for white text". The real figure is **4.43:1**, so that instruction produces failing text. Either darken `success/fill`'s white-text step to ~`kelp.700` (#0A6836, 7.0:1) or switch success buttons to dark-on-light like gold. **This one is actively misleading and should be answered first.** ✅ **Decided 2026-11-17 (founder):** white text on success uses **`kelp.700`** (#0A6836, 7.0:1). `§3.4` updated; Done (FU-3). | **4.43:1** | 5.0:1 ✅ |
| **DSQ3** | **`text/tertiary` (`silver.500`) fails AA on white at 3.54:1.** `§3.4` never measured it. It is a real text token offered to feature code. `silver.600` (5.6:1) already exists and passes — is `text/tertiary` meant to be large-text-only, or should it become `silver.600` and `text/secondary` move darker? ✅ **Decided 2026-11-17 (founder):** `text/tertiary` → **`silver.600`** (5.6:1). Done (FU-3). | **3.54:1** | not measured |
| **DSQ1** | **`border/hairline` vs `bg/surface` is 1.28:1 light / 1.27:1 dark**, under the 1.4:1 floor `§3.4` asserts. Visually this may well be the intent — a hairline is meant to be quiet. Is the floor wrong, or the token? ✅ **Decided 2026-11-17 (founder):** the hairline stays quiet by design; the 1.4:1 floor applies to borders that carry meaning (inputs, separators between content), not to `border/hairline`. Done (FU-3). | 1.28 / 1.27:1 | ≥ 1.4:1 ✅ |
| **DSQ2** | **`focus/ring` vs `bg/page` is 2.52:1 in light theme**, under the 3:1 WCAG 2.1 SC 1.4.11 requires of a focus indicator. `§3.4` sets no figure for it. `teal.600` would give 4.3:1. Keyboard focus matters for `apps/admin` and for switch-access users on Android. ✅ **Decided 2026-11-17 (founder):** `focus/ring` → **`teal.600`** (4.3:1). Done (FU-3). | **2.52:1** | not measured |
| **DSQ5** | **Dataviz series 1 (`teal.600`) and 8 (`silver.600`) are indistinguishable in deuteranopia** — ΔE*ab **3.6**, against ~2.3 for a just-noticeable difference. `§3.6` claims the sequence is "distinguishable in deuteranopia"; for this one pair it is not. Every other pair of the 28 clears ΔE 10 comfortably. Reorder so 1 and 8 are never adjacent in a legend, or replace series 8. ✅ **Decided 2026-11-17 (founder):** replace series 8 with a hue clearly distinct from series 1 in deuteranopia (ΔE ≥ 10, re-run the gate). Done (FU-3). | ΔE 3.6 | "distinguishable" |

**Six further figures in `§3.4` were mis-stated with no behavioural consequence** — the ✅/❌ verdict is
unchanged in each case, only the number was wrong. One was already correct. `§3.4` now uses the measured
column (FU-3); `packages/tokens/src/__tests__/contrast.test.ts` asserts the measured value for every row,
so the table and the code cannot drift again.

| Pair | `§3.4` used to say | Measured | Verdict |
|---|---|---|---|
| `white on teal.600` | 4.78:1 | **4.78:1** | ✅ correct as written |
| `silver.900 on silver.0` | 16.9:1 | 17.02:1 | ✅ unchanged |
| `teal.700 on silver.0` | 7.0:1 | 7.38:1 | ✅ unchanged |
| `white on korai.600` | 5.9:1 | 5.95:1 | ✅ unchanged |
| `silver.900 on gold.500` | 11.7:1 | 9.48:1 | ✅ unchanged |
| `white on teal.500` | 2.9:1 | 2.64:1 | ❌ unchanged — but now also under the 3:1 large-text floor, so `brand/vivid` is illustration-only, not "large-text only" |
| `white on kelp.500` | 3.2:1 | 2.84:1 | ❌ unchanged — likewise now under the 3:1 large-text floor |

The two ❌ rows were above 3:1 as `§3.4` used to state them and are below it as measured, so the caveat
on `teal.500` and `kelp.500` reads **illustration only**.

Three dark-theme rows in the old table were also off (`#EAF2F5` 16.6:1, `#A6BCC8` 9.54:1, `teal.300` on
`meghna.800` 9.48:1), as were `silver.600` on white (5.53:1, not 5.6), white on `kelp.700` (6.89:1, not
7.0) and `teal.600` on `silver.50` (4.56:1, not the 4.3 the decision estimated). `§3.4` uses these measured
figures. The decision sentences above keep the figures the founder was shown.
