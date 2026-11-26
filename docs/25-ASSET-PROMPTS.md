# 25 · Asset prompts and tools

> The art `04 §1.2`, §1.3 and §10 ask for that code cannot draw: the mascot cast, the rickshaw-art
> achievement badges, the app icon and the sound effects. For each one this file gives the best free
> route, a prompt you can paste, and what to hand back so it goes straight into the app.
>
> Written 2026-11-26. Tool plans and terms change often. **Check each tool's current commercial-use
> terms before you ship anything made with it** (see "Licensing" at the end). Nothing here has been
> run; the prompts are starting points to iterate on.

---

## 0. The workflow that gives the best free result

AI image tools are good at *concepts* and bad at *production assets*. They give you a raster image, the
same character drifts between images, and Bangla lettering comes out garbled. So split the job:

1. **Concept (free, raster).** Generate in one of the tools below until one design is clearly right.
   Keep regenerating the *same* prompt with small edits; don't start a new character each time.
2. **Lock it.** Pick one front view as the canonical reference and reuse it as the image input
   ("use this character") for every expression and pose.
3. **Vectorise.** The app wants flat SVG (`04 §1.3`). Either:
   - drop the PNG into the repo (`packages/assets/_concepts/`) and ask Claude Code to **redraw it as a
     clean SVG** in the brand palette. This works well for flat, few-shape characters, which is exactly
     this style; or
   - use **Inkscape → Path → Trace Bitmap** (free, desktop), then clean up the paths; or
   - use **Recraft**, which generates and vectorises to real SVG (it has a free tier; check its terms).
4. **Hand back** the SVGs (and PNGs @1x/@2x/@3x for badges) and I wire them into `packages/assets`
   and the components.

### Which tool for what

| Need | Best free option | Why | Claude's part |
|---|---|---|---|
| Mascot concepts | **Google Gemini** (image generation in the free app), **Microsoft Designer / Bing Image Creator**, **Ideogram** (free tier) | Strong at cute, flat, consistent characters; accept a reference image | Writes the prompts (below); redraws the chosen concept as SVG |
| Mascot as true vector | **Recraft** (free tier, "Vector art" style) | Outputs editable SVG directly | Cleans up the SVG paths, recolours to tokens |
| Rickshaw-art badge **drafts** | **Ideogram** or **Gemini** | Best at dense folk-art ornament | Composes frame + emblem in code; renders the Bangla name as text |
| Rickshaw-art badge **final** | **A Bangladeshi rickshaw painter** (`04 §1.3` says commission one for the first 12) | Authentic, ownable, culturally right, and marketable ("painted by …") | Writes the artist brief (§3.4) |
| App icon | Any of the above, then **Claude redraws** it | An icon must be a clean vector at 48 px | Builds the adaptive icon layers |
| Sound effects | **Kenney.nl "Interface Sounds" / "UI Audio"** (CC0), **freesound.org** filtered to CC0 | Free, no attribution, commercial use OK under CC0 | Trims, converts to 48 kHz AAC ≤ 40 KB, wires the haptic map |
| Lottie animations | **Not needed for MVP.** The celebrations are built in code (Reanimated + Skia), which is smaller and themeable. LottieFiles and Rive are the free options if a scripted character animation is wanted later | — | Builds the motion |

**Claude itself does not generate raster images.** In Claude (claude.ai or Claude Code), ask for
**SVG code** for flat vector art; it is good at geometric, few-shape drawings like this style, and weak
at painterly detail.

---

## 1. The shared style block

Paste this **at the start of every image prompt** so every asset belongs to one world.

```
STYLE: flat vector mobile-app mascot illustration. Rounded, chunky, few-shape construction.
Thick dark outlines (3–5 px at 1x) that vary slightly in weight. Flat fills with exactly ONE soft
shade and ONE highlight per shape — no gradients inside the character. Single soft light from the
upper left. Saturated but not neon. Palette: river teal #00B3A0 and #008174, hilsa silver #EDF2F4 and
#9DAEB8, mustard gold #FFB300, water-lily pink #F0397A as a small accent, deep river blue #0B2E44 for
outlines and shadows. Faces: two dot eyes and a simple mouth; expression carried by eye shape and body
tilt. Plain white background, character centred, full body visible, generous margin.
NO text, NO letters, NO watermark, NO 3D render, NO photorealism, NO gradient background, NO extra
characters.
```

---

## 2. The mascot cast (`04 §1.2`)

MVP needs **Ilu**, **Chingri**, **Boro Bhai**, **Shapla** and **Kakra**. Majhi and Jaal are for
tournaments and win-back (v0.2), and can wait.

For each character: first the **canonical front view**, then the **expression sheet**, with the
front view attached as a reference image.

### 2.1 Ilu (ইলু) — the companion. The most important asset in the product.

```
[STYLE BLOCK]

CHARACTER: "Ilu", a cute little hilsha fish — the mascot of a Bangladeshi English-learning app.
Hilsa anatomy, simplified: a deep, laterally flattened, oval body; a forked tail; a small dorsal fin
that is slightly raised as if mid-flick; a small pectoral fin used like a hand. Silver body
(#EDF2F4) with an iridescent teal-to-violet sheen along the back shown as two or three FLAT bands
(teal #00B3A0 blending to a soft violet), not a gradient. Big, expressive, friendly eyes (larger than a
real fish's), a small smile. Proportions like a toy: head about 40% of the body. Friendly, curious,
a little brave. Must read clearly at 24 px. Facing three-quarters to the right, floating, neutral happy
expression.

Make it as iconic and simple as the world's best app mascots: one silhouette you could recognise
filled solid black.
```

**Expression sheet** (attach the chosen Ilu):

```
[STYLE BLOCK]
Using exactly this character (same shape, colours, proportions, outline weight), draw a character
expression sheet: six poses in a 3×2 grid, evenly spaced, each the same size, white background, no
labels: 1 neutral, 2 happy (fins up, eyes closed in a smile), 3 surprised (eyes wide, small "o"
mouth), 4 worried (eyes tilted, fin to cheek), 5 proud (chest out, chin up, a tiny sparkle),
6 thinking (one fin on chin, eyes looking up).
```

**Hard rules for Ilu:** never a dead, cooked or caught fish; never in a net; always the same size and
proportions (`04 §1.2.1`: Ilu never grows); no English text.

### 2.2 Chingri (চিংড়ি) — comic relief; takes the blame for mistakes

```
[STYLE BLOCK]

CHARACTER: "Chingri", a small, anxious, over-eager river prawn — the comic sidekick who gets things
wrong before the learner does, and laughs it off. Curled body in segments, a fan tail, two very long
wavy antennae, small legs, big worried round eyes, an embarrassed little grin. Colour: soft coral
(#FF82AE blended toward warm gold #FFC94D in flat bands), outlines deep river blue. Endearing, clumsy,
never gross, never a cooked prawn. Must read at 32 px.
```

**Pose sheet:** `1 "oops" (scratching head with antenna, sheepish grin), 2 over-eager (leaning forward,
antennae up), 3 confused (antennae tangled in a knot), 4 sheepish wave, 5 doing something useless and
funny while waiting (juggling three bubbles), 6 tiny victory hop.` Poses 1 and 3 go on the wrong-answer
state, and 5 on loading over 800 ms (`04 §5.3`).

### 2.3 Boro Bhai (বড় ভাই) — the teacher in "বুঝিয়ে দাও"

```
[STYLE BLOCK]

CHARACTER: "Boro Bhai", a large, calm, elder hilsha — a kind teacher. Same species and style as Ilu
(attached) but about twice the size, a deeper body, a slightly faded silver, small round reading
glasses on the nose, and one faint healed scar on the side. A gentle, patient, slightly amused
expression. Pose: half-turned, one fin raised as if explaining a point. Wise, warm, never stern.
```

**Pose sheet:** `explaining (fin raised), nodding, pointing to the side (where the rule card sits),
reading from a small leaf-book, proud of you (soft smile, eyes closed).`

### 2.4 Shapla (শাপলা) — the forest guardian

```
[STYLE BLOCK — but allow ONE soft glow around the character]

CHARACTER: "Shapla", a small water-lily spirit, guardian of an underwater forest. Built from pale
pink water-lily petals (#FFD9E6 with #F0397A tips) like a little dress or cape, a round pale face with
closed, serene eyes, two tiny leaf hands, floating, with a gentle halo of light behind. Never speaks;
expresses through gesture. Calm, magical, kind.
```

**Pose sheet:** `blessing gesture (hands open over a sapling), clapping softly, pointing to a tree,
bowing, floating asleep.` These are for tree stage-ups and the Word Journal.

### 2.5 Kakra (কাঁকড়া) — the examiner

```
[STYLE BLOCK]

CHARACTER: "Kakra", a mud crab who is the examiner — stern but completely fair, a little pompous,
secretly proud of you. Round shell in muted teal-green (#0A6836 → #15B05C bands), one claw holding a
small clipboard, the other raised like a referee, small spectacles, eyebrows on eye-stalks. Never
cruel, never scary.
```

**Pose sheet:** `checking the clipboard, "you passed" (claw thumbs-up, a small proud smile),
"try again soon" (kind, encouraging, claw on your shoulder), waiting (tapping a claw).`

### 2.6 What to hand back

- One SVG per pose: `packages/assets/mascots/<name>/<pose>.svg`, artboard 512 × 512, transparent,
  character centred with about 10% margin.
- Keep the outlines as strokes or merged shapes, whichever is cleaner; no embedded raster.
- The canonical front view of each at `.../<name>/canonical.svg`.

---

## 3. Rickshaw-art achievement badges (`03 §6`, `04 §1.3`)

**The rule that makes this work:** do not ask any AI tool for the Bangla title on the badge. Generators
mangle Bangla conjuncts. The app already renders the name in the right font under the badge. Generate
**no text at all**.

Build badges in two layers that the app composes, so 20 badges need only 3 frames + 20 emblems:

### 3.1 The frame (three tiers)

```
Bangladeshi rickshaw-painting folk art style (the hand-painted art on the back of Dhaka cycle
rickshaws): bold black outlines, flat saturated fills, ornamental floral and geometric border, small
mirror-foil sparkle highlights, symmetrical. Create a CIRCULAR BADGE FRAME ONLY — an ornate round
border with an EMPTY plain cream circle in the middle (the centre will hold a separate emblem). Border
motifs: lotus petals, small birds, dots and scallops, painted-tin look. Colour scheme: {TIER}.
Flat, front-on, centred on a plain white background, no text, no letters, no numbers.
```

`{TIER}`:
- **bronze:** `deep red, warm brown and bronze-orange with green accents`
- **silver:** `royal blue, silver-white and teal with pink accents`
- **gold:** `bright mustard gold, crimson red and emerald green, the richest of the three`

### 3.2 The emblems (one per achievement)

```
Bangladeshi rickshaw-painting folk art style: bold black outlines, flat saturated fills, small
mirror-foil highlights. A single EMBLEM ICON, centred, that will sit inside a circular badge. Simple
enough to read at 64 px. Plain white background, no frame, no border, no text, no letters, no numbers.
Subject: {SUBJECT}.
```

| Achievement | `{SUBJECT}` |
|---|---|
| প্রথম ধরা · first-catch | a small happy hilsha leaping out of a ripple |
| জাল ভরা · net-full (10 lessons) | a fisherman's net full of shining fish |
| নদীর মাঝি · river-runner (50 lessons) | a wooden country boat with a bamboo oar on the river |
| ১০০ শব্দ · words-100 | an open book with one leaf-shaped page lifting off |
| ৫০০ শব্দ · words-500 | a stack of three books with a lotus on top |
| ১,০০০ শব্দ · words-1000 | a tall book tower crowned with a shining star |
| নিখুঁত · flawless | a perfect pearl in an open shell |
| তীক্ষ্ণ চোখ · sharp-eye | a stylised eye with a fish-shaped pupil |
| ইউনিট শেষ · unit-complete | a garland of marigolds in a ring |
| স্মৃতির রক্ষক · memory-keeper | an old brass lantern glowing |
| এক সপ্তাহ · streak-7 | a small flame on an earthen oil lamp (prodip) |
| এক মাস · streak-30 | a larger prodip with three flames |
| একশো দিন · streak-100 | a blazing sun with a face, folk style |
| লক্ষ্য পূরণ · goal-getter | an arrow hitting the centre of a round target |
| প্রথম অঙ্কুর · first-sprout | a two-leaf sprout rising from a seed |
| বেড়ে ওঠা · growing-tall | a young tree with red pendant flowers (hijol) |
| প্রথম গাছ · first-tree | a full round tree with birds in it |
| দ্বিতীয় সুযোগ · second-chance | a fish swimming through a broken net, free |
| বইপোকা · bookworm | a smiling bookworm wearing tiny glasses on a book |
| ব্যাকরণ অভিযাত্রী · grammar-explorer | a compass rose with a small magnifying glass at its centre |

### 3.3 Hand back

`packages/assets/badges/frame-{bronze|silver|gold}.png` and `emblem-<slug>.png`, 1024 × 1024,
transparent background (remove the white with any free background remover, or ask Claude Code), plus
SVG if you vectorise. I compose them in `AchievementBadge` (the beaded placeholder ring goes away), and
the locked state stays a grey silhouette made in code.

### 3.4 The artist brief, for the commissioned finals (`04 §1.3`)

> We are a Bangladeshi English-learning app. We would like 3 circular rickshaw-art badge frames
> (bronze, silver, gold colourways) and 20 small centre emblems (list attached), painted in your style
> on paper or tin, or digitally. No lettering on the badges. We will photograph or scan them and credit
> you by name in the app and on social media. Size: each about 15 cm across. Please quote a price for
> all 23 pieces and the right to use them in the app and its marketing.

The AI drafts from §3.1–3.2 make a good mood board for this brief.

---

## 4. App icon and short mark (`04 §1.1`: "a single hilsha silhouette in a circle")

```
[STYLE BLOCK]
An app icon: a single bold hilsha silhouette swimming right, in silver-white (#F7FAFB) with one
teal sheen band, inside a filled circle of river teal (#008174), on a square of deep river blue
(#0B2E44). Ultra-simple, recognisable at 48 px, perfectly centred, no text, no outline glow,
no gradient.
```

Hand back one concept PNG. I redraw it as SVG and build the Android adaptive-icon layers
(foreground, background, monochrome) at the right safe zone. Generators cannot get that geometry exactly
right.

---

## 5. Sound effects (`04 §10`: ≤ 14 SFX, 48 kHz AAC, ≤ 40 KB each)

From **Kenney.nl** (all CC0: "Interface Sounds", "UI Audio", "Digital Audio") or **freesound.org**
with the licence filter set to **Creative Commons 0**. Pick soft, rounded, water-ish sounds, not
arcade beeps.

| # | Moment | Character |
|---|---|---|
| 1 | Correct answer | short bright pluck, rising |
| 2 | Wrong answer | soft low "bloop", never a buzzer |
| 3 | Lesson complete | warm three-note chime |
| 4 | XP count-up tick | very quiet tick (played sparsely) |
| 5 | Streak tick | crackle + soft whoosh |
| 6 | Tree stage up | gentle rising harp / kalimba run |
| 7 | Pearl collected | tiny glassy "ting" |
| 8 | Chest open | wooden creak + sparkle |
| 9 | Achievement unlocked | short brass-ish flourish |
| 10 | Button tap | barely audible soft click |
| 11 | Bubble (forest ambience, optional) | single underwater bubble |
| 12 | Sheet open / close | soft paper swish |

Hand back WAVs in `packages/assets/sfx/_source/`. I convert, trim, normalise and wire them to the
haptics map (`04 §5.4`), off by default when the phone is silent.

---

## 6. Licensing — read before shipping (escalated per CLAUDE.md §12)

- **Every tool has its own terms, and free tiers often differ from paid ones** (public generations,
  non-commercial use, attribution). Read the current terms of the tool you pick before an asset ships.
  This file does not vouch for any tool's terms.
- **AI-generated images are generally not protected by copyright on their own** (that is the US
  Copyright Office's position; Bangladesh's is untested). A competitor could copy a purely
  AI-made mascot. The SVG redraw in step 3, edited by a person, and above all a commissioned artist's
  work, give you something you own. Ilu is the brand: it deserves the human-made final.
- **Do not prompt in the style of a named living artist**, and do not upload anyone else's mascot as
  a reference.
- CC0 sounds need no credit; keep a list of the source URLs in `packages/assets/sfx/SOURCES.md` anyway.
- Open question for the founder: **commission the rickshaw badges and Ilu's final from people, or ship
  the AI-assisted versions for v0.1?** Recorded in `04 §11` (DQ7).
