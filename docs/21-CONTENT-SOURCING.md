# 21 — Content Sourcing & Build Pipeline (MVP)

← back to [`PLAN.md`](../PLAN.md) · scope: [`20`](20-MVP-SCOPE.md) · tasks: [`22`](22-MVP-TASKS.md)

> **This is the doc you execute, not just read.** It names exact sources, exact licences, and gives
> runnable script skeletons that turn open word lists into the rows your app queries.
>
> **Content is the critical path.** Code is fast with AI agents; vocabulary review is not. Start the
> pipeline in week 2, not week 8.

---

## 1. What v0.1 needs

| Asset | Count | Source strategy |
|---|---|---|
| Word records (lemma, POS, CEFR, frequency, IPA, EN definition) | **1,500** | **Derived from open lists** — mechanical, no authoring |
| Bangla glosses (2 per sense) | ~1,800 senses | **AI-drafted, you review** |
| Example sentences (EN + BN) | ~3,000 | **AI-drafted, you review** |
| Mnemonics (Bangla) | **600** | **AI-drafted (3 candidates each), you pick/edit** |
| Audio clips | ~4,500 | **Generated locally with Piper TTS — free** |
| Grammar topics + Bangla explanations | **24** | **AI-drafted from the `02 §7.2` priority list, you review** |
| BD error patterns | **250** | ✅ **already written** in `13 §5` — just load it |
| Phoneme interference rows | 18 | ✅ **already written** in `13 §6` — load it even though unused (v0.2 hook) |
| Units + lessons | 8 units, 40 lessons | **You author the structure**, agents assemble items |
| Reading passages | 20 short | **AI-drafted originals**, you review |
| Exercises | ~900 | **Generated deterministically** from word records (`09 §5`) |

**What this means:** roughly **80% of the vocabulary data is mechanical** (join three open CSVs), and the
expensive 20% is the Bangla side, which only you can judge.

---

## 2. Sources — exact, with licences

| # | Source | What you take | Format | Licence | Obligation |
|---|---|---|---|---|---|
| S1 | **[NGSL 1.2 — "with basic statistics"](https://newgeneralservicelist.com/our-wordlists-1)** | 2,809 lemmas + frequency rank | **CSV** | **CC BY-SA 4.0** | Credit Browne, Culligan & Phillips; publish the derived list share-alike (`§10`) |
| S2 | **[NGSL 1.2 — "list with definitions in easy English"](https://newgeneralservicelist.com/our-wordlists-1)** ⭐ | **Simple English definitions** | **XLSX** | CC BY-SA 4.0 | Same. ⭐ **This is the find — you do not need to write or generate English definitions.** |
| S3 | [NGSL Supplementary Words](https://newgeneralservicelist.com/our-wordlists-1) | 52 items (days, months, numbers) | CSV | CC BY-SA 4.0 | Same |
| S4 | **[CEFR-J Vocabulary Profile 1.5](https://github.com/openlanguageprofiles/olp-en-cefrj)** | CEFR level per lemma (A1–B2) | CSV | **Free for commercial use with citation**, © Tono Laboratory TUFS | Cite in-app credits |
| S5 | [Octanove Vocabulary Profile C1/C2](https://github.com/openlanguageprofiles/olp-en-cefrj) | C1/C2 tags (not needed for v0.1 — grab anyway) | CSV | CC BY-SA 4.0 | Credit Octanove Labs |
| S6 | [CEFR-J Grammar Profile](https://github.com/openlanguageprofiles/olp-en-cefrj) | Grammar item inventory + levels | CSV | As S4 | Cite |
| S7 | **[CMUdict](https://github.com/cmusphinx/cmudict)** | US pronunciation + **stress pattern** | text | BSD-style, free | — |
| S8 | **[Piper TTS](https://github.com/rhasspy/piper)** + an en_GB voice model | All audio, generated on your laptop | ONNX models | MIT (check the voice model's own licence) | Per-model |
| S9 | Your own AI pipeline (`§6`) | Bangla glosses, examples, mnemonics, passages | — | **Your IP** (you are the author/editor) | None |
| S10 | `13 §5` + `13 §6` of this plan | 250 error patterns, 18 phoneme rows | — | Your IP | None |

### 2.1 Do NOT use

| Avoid | Why |
|---|---|
| Oxford 3000/5000 lists or OUP definitions | Proprietary. Private coverage cross-check only; never in the DB, never shipped (`09 §9`). |
| Community `BengaliDictionary` GitHub repos | Licences unclear or absent. I flagged these in `12 §3` — do not ship any of them wholesale. Fine as a *private sanity check* on your own glosses. |
| Scraped dictionary definitions (Cambridge, Collins, Google Translate output used verbatim) | Copyright, and quality you can't defend |
| Any IELTS past paper or Cambridge item | Not in v0.1 scope anyway |
| Tatoeba sentences verbatim | CC BY 2.0 FR needs per-sentence attribution. Use as *inspiration*, rewrite. Simpler and safer. |

---

## 3. Pipeline overview

```
tools/content/
├── 00-fetch.ts        download S1–S7 into data/raw/        (idempotent, cached)
├── 01-normalise.ts    each raw file → data/stage/*.jsonl    (one canonical shape)
├── 02-join.ts         lemma-keyed merge → data/stage/lexicon.jsonl
├── 03-select.ts       pick the v0.1 1,500 → data/stage/selected.jsonl
├── 04-enrich-ai.ts    batch LLM → data/draft/enriched.jsonl   (§6)
│   (05-review)        ⟶ the ADMIN WORD EDITOR, task T-071 — writes to Postgres (§7)
├── 05b-export.ts      approved words in Postgres → data/final/words.jsonl  (CSQ10)
├── 06-audio.ts        Piper → data/audio/*.mp3 + upload to R2  (§8)
├── 07-generate-ex.ts  word records → data/final/exercises.jsonl
├── 08-validate.ts     the content linter — BLOCKING            (§9)
├── 09-load.ts         → Postgres via Drizzle                   (§10)
└── 10-attribute.ts    → ATTRIBUTIONS.md + data/public/         (§11)
```

**Rules for the whole pipeline**

1. **Every stage is idempotent and re-runnable.** Re-running `00-fetch` must not re-download; re-running
   `09-load` must upsert, not duplicate.
2. **Raw files are never edited.** If a source is wrong, fix it in `01-normalise` so the fix is recorded.
3. **`data/raw/` is gitignored** (licence hygiene + repo size). `data/final/` **is committed** — it is
   your content, it is reviewed, and it must be diffable.
4. **Untrusted input discipline:** downloads land in their own directory; parsing scripts live in
   `tools/content/` and take paths as arguments. Never run an interpreter from inside `data/raw/`.
5. Each stage writes a `data/stage/<name>.report.json` with counts in/out and rejects, so you can see
   where rows disappeared.

> **As built (T-011, 2026-11-17):** raw downloads live in `tools/content/.cache/raw/` and stage output in
> `tools/content/out/stage/`, both already gitignored — `data/raw` and `data/stage` above mean those. Where
> the committed `data/final/` lives is settled when `T-016` first writes to it. **Settled (T-016, P106):**
> `tools/content/data/final/`, beside the gitignored `data/draft/`; it stays ignored (by `*.jsonl`) while every record
> is unreviewed, and is un-ignored by the PR whose output first passes `08-validate`. Run the stages with
> `pnpm --filter @boro/content-pipeline run fetch-sources | normalise | join` (`fetch` alone is pnpm's own
> command).
>
> **As built (CSQ10, PR #248):** `05b-export` (`DATABASE_URL=… pnpm --filter @boro/content-pipeline run export-words`) writes
> every word that is `live` and whose newest review is an approval to `data/final/words.jsonl`, rewritten
> whole each run. When that file exists, `07-generate-ex` and `08-validate` read it instead of the drafts
> (`mvp-words.jsonl` + `enriched.jsonl`), and their reports say `source: reviewed`. Read-only on the database.

---

## 4. Stage 0–2: fetch, normalise, join

```ts
// tools/content/00-fetch.ts
import { mkdir, writeFile, access } from 'node:fs/promises';

const RAW = 'data/raw';

const SOURCES = [
  // ⚠️ Verify these URLs in a browser before first run — the NGSL site serves files
  // from a CDN path that changes between versions. Record the resolved URL here.
  { id: 'ngsl-stats',      file: 'ngsl-1.2-stats.csv',        url: 'https://newgeneralservicelist.com/s/NGSL_12_stats.csv' },
  { id: 'ngsl-defs',       file: 'ngsl-1.2-definitions.xlsx', url: 'https://newgeneralservicelist.com/s/NGSL_12_with_English_definitions.xlsx' },
  { id: 'ngsl-supp',       file: 'ngsl-supplementary.csv',    url: 'https://newgeneralservicelist.com/s/SUP_lemmatized.csv' },
  { id: 'cefrj-vocab',     file: 'cefrj-vocab-1.5.csv',
    url: 'https://raw.githubusercontent.com/openlanguageprofiles/olp-en-cefrj/master/cefrj-vocabulary-profile-1.5.csv' },
  { id: 'cefrj-grammar',   file: 'cefrj-grammar.csv',
    url: 'https://raw.githubusercontent.com/openlanguageprofiles/olp-en-cefrj/master/cefrj-grammar-profile-20180315.csv' },
  { id: 'cmudict',         file: 'cmudict.dict',
    url: 'https://raw.githubusercontent.com/cmusphinx/cmudict/master/cmudict.dict' },
] as const;

async function exists(p: string) {
  try { await access(p); return true; } catch { return false; }
}

export async function fetchAll() {
  await mkdir(RAW, { recursive: true });
  for (const s of SOURCES) {
    const dest = `${RAW}/${s.file}`;
    if (await exists(dest)) { console.log(`cached  ${s.file}`); continue; }
    if (s.url.startsWith('TODO')) { console.warn(`MANUAL  ${s.file} — download by hand into ${dest}`); continue; }
    const res = await fetch(s.url);
    if (!res.ok) throw new Error(`${s.id}: HTTP ${res.status}`);
    await writeFile(dest, Buffer.from(await res.arrayBuffer()));
    console.log(`fetched ${s.file}`);
  }
}
```

> **Resolved 2026-11-17:** the NGSL `/s/…` links above are stable and redirect to a Squarespace CDN path,
> so all seven sources download automatically. The final URL, byte count and sha256 of each are recorded in
> `fetch.report.json`. The grammar profile's file name is dated (`…-20180315.csv`); the undated name 404s.
> The sources' code lives in `tools/content/src/sources.ts`.

```ts
// tools/content/02-join.ts  — the canonical lexicon row
export interface LexiconRow {
  lemma: string;
  pos: string[];              // from CEFR-J + CMUdict heuristics
  frequencyRank: number | null;   // NGSL
  ngslRank: number | null;        // provenance (06 §4.3)
  cefrjLevel: string | null;      // 'A1' | 'A2' | 'B1' | 'B2'
  defSimpleEn: string | null;     // ⭐ NGSL S2 — already written for us
  ipaUs: string | null;           // from CMUdict ARPAbet → IPA
  stressPattern: string | null;   // '0100'
  syllabification: string | null;
}

/** ARPAbet (CMUdict) → IPA, plus the stress digits CMUdict carries on vowels. */
export function arpabetToIpa(arpa: string[]): { ipa: string; stress: string } {
  const MAP: Record<string, string> = {
    AA:'ɑ', AE:'æ', AH:'ʌ', AO:'ɔ', AW:'aʊ', AY:'aɪ', B:'b', CH:'tʃ', D:'d', DH:'ð',
    EH:'ɛ', ER:'ɜr', EY:'eɪ', F:'f', G:'ɡ', HH:'h', IH:'ɪ', IY:'i', JH:'dʒ', K:'k',
    L:'l', M:'m', N:'n', NG:'ŋ', OW:'oʊ', OY:'ɔɪ', P:'p', R:'ɹ', S:'s', SH:'ʃ',
    T:'t', TH:'θ', UH:'ʊ', UW:'u', V:'v', W:'w', Y:'j', Z:'z', ZH:'ʒ',
  };
  let ipa = '', stress = '';
  for (const raw of arpa) {
    const m = raw.match(/^([A-Z]+)([0-2])?$/);
    if (!m) continue;
    const [, phone, digit] = m;
    ipa += MAP[phone] ?? '';
    if (digit !== undefined) stress += digit;      // 1 = primary, 2 = secondary, 0 = unstressed
  }
  return { ipa, stress };
}
```

**Join key is the lowercased lemma.** Expect imperfect overlap — NGSL and CEFR-J disagree on
lemmatisation for some entries. `02-join.ts` must emit a report of unmatched lemmas; anything over ~15%
unmatched means your normalisation is wrong, not the sources.

> **IPA, as built (CSQ5, decided 2026-11-17):** the sketch above maps every `AH` to `ʌ` and `ER` to `ɜr`,
> which printed "beautiful" as `bjutʌfʌl`. `tools/content/src/arpabet.ts` uses the standard conversion
> instead: unstressed `AH0` → `ə` and `ER0` → `ər`, `R` → `r` (one symbol per sound), and a primary-stress
> mark `ˈ` at the start of the stressed syllable (longest legal English onset), none on one-vowel words —
> `ðə`, `ˈwɔtər`, `ˈbjutəfəl`, `strɔŋ`.

---

## 5. Stage 3: selecting the v0.1 1,500

```ts
// tools/content/03-select.ts
/**
 * v0.1 target: 1,500 words that make 8 Beginner units teachable.
 *  - 1,100 from the frequency spine, A1 first then A2
 *  - 400 from the BD-context packs (13 §3), which are the differentiator
 * A word must have defSimpleEn to qualify — no definition, no card.
 */
export function selectMvpWords(rows: LexiconRow[], bdContextLemmas: string[]) {
  const usable = rows.filter(r => r.defSimpleEn && r.lemma.length > 1 && /^[a-z-]+$/.test(r.lemma));

  const a1 = usable.filter(r => r.cefrjLevel === 'A1')
                   .sort((a, b) => (a.frequencyRank ?? 1e9) - (b.frequencyRank ?? 1e9));
  const a2 = usable.filter(r => r.cefrjLevel === 'A2')
                   .sort((a, b) => (a.frequencyRank ?? 1e9) - (b.frequencyRank ?? 1e9));

  const spine = [...a1, ...a2].slice(0, 1100);
  const spineSet = new Set(spine.map(r => r.lemma));

  // BD-context words are hand-listed, so some will be outside NGSL — keep them anyway
  // and mark them for the AI to supply a definition.
  const bd = bdContextLemmas
    .filter(l => !spineSet.has(l))
    .map(l => usable.find(r => r.lemma === l) ?? { lemma: l, needsDefinition: true } as const)
    .slice(0, 400);

  return [...spine, ...bd];
}
```

**Priority order if you fall behind:** the first 600 A1 words plus the Bazaar, Transport and Interview
BD-packs will carry units 1–4. Ship those and keep authoring.

---

## 6. Stage 4: AI enrichment — the prompt

One batch script, run on your machine, writing JSONL. **This is the only place AI touches content, and
nothing it produces reaches a learner without your review (`§7`).**

```ts
// tools/content/04-enrich-ai.ts
export const ENRICH_PROMPT = `
You are helping build a vocabulary database for a Bangladeshi app that teaches English to Bangla speakers.

For the English word given, return STRICT JSON matching the schema. No prose, no markdown fence.

WORD: {{lemma}}
PART(S) OF SPEECH: {{pos}}
CEFR LEVEL: {{cefr}}
SIMPLE ENGLISH DEFINITION (authoritative — do not contradict it): {{defSimpleEn}}

Schema:
{
  "senses": [{
    "pos": "noun|verb|adj|adv|prep|conj|pron|det",
    "glossBn": ["<primary Bangla meaning>", "<second Bangla meaning or near-synonym>"],
    "examples": [
      { "en": "<natural sentence, max 12 words, CEFR {{cefr}} or easier>", "bn": "<natural Bangla translation>" },
      { "en": "<second sentence, different context>", "bn": "<Bangla>" }
    ],
    "collocations": ["<2-4 common partners>"],
    "mnemonic": {
      "needed": true|false,
      "technique": "sound_alike|story|word_family|direct_map|contrast",
      "candidates": ["<candidate 1>", "<candidate 2>", "<candidate 3>"]
    },
    "bdErrorNote": "<one line in Bangla about the mistake Bangladeshi learners typically make with this word, or null>"
  }],
  "wordFamily": ["<another form of this word: form (pos)>"]
}

RULES — these are not suggestions:

BANGLA GLOSSES
- Use the Bangla a Bangladeshi actually speaks. Keep English loanwords that are normal in Bangladesh
  (স্কুল, অফিস, ব্যাংক, মোবাইল). Do not force literary Bangla nobody says.
- Use দাড়ি (।) not a period to end Bangla sentences.
- Register: তুমি. Never তুই, never আপনি.

EXAMPLE SENTENCES
- Bangladeshi context where it fits naturally: bazaar, CNG, Eid, bank, village, exam, interview, office.
- Never about: politics, religion, communal topics, alcohol, dating, violence, illness of a named person.
- Max 12 words. Use only vocabulary at the stated CEFR level or easier.

MNEMONICS — the house style
- Set "needed": false and technique "direct_map" when the word is already a Bangla loanword or an obvious
  cognate (hospital, doctor, school, bus, ticket, mobile, office). For those, the candidates array should
  contain ONE pronunciation tip instead, e.g.
  "হসপিটাল নয় — /ˈhɒs.pɪ.təl/, 'হস্-পি-টল', প্রথমে জোর।"
- Otherwise build a SOUND BRIDGE: break the English word into Bangla-pronounceable chunks that map to a
  real Bangla word or phrase, then land that bridge on the MEANING.
  Good: "concise → কন-সাইজ → কম সাইজ — ছোট করে বলা"
  Good: "hamper → হাম্প-আর → রাস্তার হাম্প গাড়িকে বাধা দেয়"
  Bad:  "concise → সংক্ষিপ্ত মানে ছোট"  (no bridge, just a translation)
  Bad:  "discard → ডিস মানে থালা"        (sound only, meaning lost)
- Maximum 2 lines each.
- FORBIDDEN in mnemonics: vulgarity, religion, politics, caste or regional mockery, body-shaming,
  gender stereotyping, alcohol, drugs.
- Give exactly 3 candidates so a human can choose.

WORD FAMILY
- List the other common forms of the word: its inflections (decides, decided, deciding) and the words
  made from it (decision, decisive). Write each as "form (pos)", with pos from the list above, e.g.
  "decision (noun)". At most 8.
- Never the word itself, and never a rare or invented form. Use [] when there is no other form.

OUTPUT: JSON only.
`;
```

> **CSQ11 (decided 2026-12-05, PR #248):** the `WORD FAMILY` rules and the `wordFamily` field are new; `PROMPT_VERSION` is `enrich-v2`, so
> rows enriched at `enrich-v1` are re-enriched. The family is **word-level**, like `06 §4.3`'s
> `words.word_family` (`02 §6.3` shows it per sense). The prompt in `tools/content/src/enrich.ts` is held
> identical to this block by a test — change both or neither.

### 6.1 Running it

| Setting | Value |
|---|---|
| Batch size | 20 words per request (keeps responses parseable, limits blast radius of a bad response). *As built (`24 §5` P57): the `§6` prompt takes one `WORD`, so a batch is 20 single-word requests in parallel — ~1,500 requests for the whole set, not ~75.* |
| Model | A strong model — mnemonics need genuine wordplay ability. Do **not** economise here; this is a one-off cost. **Superseded by the founder's decision of 2026-12-05 (CSQ6):** Google's open **Gemma 4** (`@cf/google/gemma-4-26b-a4b-it`) on **Cloudflare Workers AI's free allocation**, after a 20-word pilot the founder judges (`§6.3`). The founder accepted the trade: a smaller open model than this row asks for, because the budget is $0; every item still passes the human review in `§7` (I6), and the pilot is the check on Bangla and mnemonic quality. |
| Temperature | 0.4 (needs creativity for mnemonics, not for glosses) |
| Validation | Parse with the **Zod schema** immediately; on failure retry that batch once, then quarantine it to `data/draft/failed.jsonl` |
| Determinism | Record `model`, `promptVersion`, `timestamp` on **every** row (`09 §6.3`) |
| Resumability | Keyed by lemma — re-running skips lemmas already in `enriched.jsonl`. You will run this more than once. |

### 6.2 One-off cost estimate

1,500 words × ~700 output tokens ≈ **1.05M output tokens**, plus ~450k input. At frontier-model rates
that is roughly **$15–40, once.** Grammar explanations and reading passages add a few dollars.

**Budget $50 for the entire content generation run.** It is the best-value spend in the project — compare
it against 1,500 words × 8 minutes of hand-authoring ≈ **200 hours**.

> **Superseded 2026-12-05 (CSQ6): the budget is $0.** The founder cannot spend money on this run, so it
> uses Cloudflare Workers AI's **free allocation: 10,000 Neurons a day, reset at 00:00 UTC; on the free
> plan a request past it fails with an error, so there is no surprise bill** ([pricing][cf-pricing]). Gemma 4
> 26B costs 9,091 Neurons per million input tokens and 27,273 per million output tokens (same page). One
> word is ~800 input tokens (the prompt is 3,134 characters) and ~700 output, so **~26 Neurons a word, ~380
> words a day, and the ~1,500 words take about 4–5 days** of one run a day — an estimate until the pilot's
> `enrich.report.json` shows real token counts. `04-enrich-ai` stops each run at `--max-requests` (default
> 350) or at Cloudflare's daily-limit error, whichever comes first, and the next run resumes by lemma.
> Gemma 4's reasoning mode is **off** by default (`--thinking` turns it on): its tokens are billed as output
> and would roughly double the cost of a word.
>
> [cf-pricing]: https://developers.cloudflare.com/workers-ai/platform/pricing/

### 6.3 How to run the pilot (CSQ6) — what the founder does

The full batch never starts until you have judged a 20-word pilot. Everything below is free.

1. **Create a free Cloudflare account** at <https://dash.cloudflare.com/sign-up> (whether it asks for a
   card is not confirmed; the Workers AI free allocation does not need the paid plan).
2. In the dashboard open **AI → Workers AI**, choose **Use REST API**, then **Create a Workers AI API
   Token**; the template is prefilled (Workers AI Read + Edit) — review it and choose **Create API Token**.
   Copy the token once; Cloudflare will not show it again. On the same page copy your **Account ID**
   ([Cloudflare's guide][cf-rest]).
3. Create the file `tools/content/.env` (it is gitignored — never commit it, never paste the token into
   a chat, an issue or a PR) with exactly two lines:

   ```
   CLOUDFLARE_ACCOUNT_ID=<your account id>
   CLOUDFLARE_API_TOKEN=<your token>
   ```

4. If `tools/content/out/stage/mvp-words.jsonl` does not exist yet, build it (downloads the open word lists;
   a few minutes):

   ```
   pnpm --filter @boro/content-pipeline run fetch-sources
   pnpm --filter @boro/content-pipeline run normalise
   pnpm --filter @boro/content-pipeline run join
   pnpm --filter @boro/content-pipeline run select
   ```

5. **Run the pilot:**

   ```
   pnpm --filter @boro/content-pipeline run enrich-ai --pilot 20
   ```

   It enriches a fixed sample of 20 words (spine A1/A2 and BD packs in proportion, the same 20 every
   time) into `tools/content/data/draft/pilot/` — about 520 Neurons, ~5% of one day — and writes
   **`tools/content/data/draft/pilot/review-sheet.md`**: each word's Bangla glosses, examples, mnemonic
   candidates and word family. Rerunning it only sends words that are not done yet.
6. **Judge the sheet** as a native speaker (`§7.1`): natural Bangla in তুমি, real sound bridges, nothing
   forbidden. Then tell Claude: run the batch, change the prompt (a new `PROMPT_VERSION`), or try another
   model (`--thinking` is the cheapest thing to try first).
7. Only then, the **full batch**, once a day until done (about 4–5 days):

   ```
   pnpm --filter @boro/content-pipeline run enrich-ai
   ```

   Each run stops by itself at the day's budget and says how many words are left.

[cf-rest]: https://developers.cloudflare.com/workers-ai/get-started/rest-api/

---

## 7. Stage 5: review — the part only you can do

AI output is a **draft**. `20 §1` invariant I6 still holds: a human approves everything a learner sees.

> **The review tool is now the admin CMS word editor (task T-071, `20 §5.3`), not a terminal script.**
> A browser gives you inline audio playback and the three mnemonic candidates side by side, which a
> terminal cannot. The shape below documents what the screen must show; build it as a web screen.

```ts
// REFERENCE ONLY — build this as the admin word editor (T-071), not as a CLI
/**
 * Shows one word at a time:
 *
 *   [412/1500]  reluctant   (adj)  B2  freq 4211
 *   EN  not wanting to do something
 *   BN  ১) অনিচ্ছুক   ২) রাজি নয়
 *   EX  She was reluctant to speak in English.
 *       সে ইংরেজিতে কথা বলতে অনিচ্ছুক ছিল।
 *   MN  1) রি-লাক্ট্যান্ট → 'রিল্যাক্স' করতে চায়, কাজ করতে চায় না
 *       2) ...
 *       3) ...
 *
 *   [1/2/3] pick mnemonic   [e] edit field   [a] approve   [s] skip
 *   [x] reject word         [q] save & quit
 *
 * Writes data/final/words.jsonl on every approval — never lose a session's work.
 * Tracks reviewedAt + reviewerNote per row.
 */
export interface ReviewState { index: number; approved: number; rejected: number; skipped: number; }
```

**Target: 45 seconds per word**, which T-071's keyboard shortcuts make achievable. That is ~19 hours for 1,500 words of pure review time; realistically
**30–35 hours** with breaks and the ones you rewrite. Plan it as **1 hour/day for 5 weeks**, running in
parallel with development — not as a block at the end.

### 7.1 Your review checklist (from `09 §4.3`, condensed)

- Is the Bangla gloss what a Bangladeshi would actually say?
- Does the example sentence use the word in *that* sense, and is it natural?
- Does the mnemonic's sound bridge actually sound like the word **to a Bangla ear**?
- Does the bridge land on the **meaning**, not just the sound?
- Is it free of vulgarity, religion, politics, regional mockery, body-shaming?
- For a loanword: is it `direct_map` with a pronunciation tip, not a forced mnemonic?

**Reject freely.** A rejected word costs you nothing; a bad mnemonic shipped to 1,000 learners costs trust.

---

## 8. Stage 6: audio, free, on your laptop

```bash
# One-time setup
pip install piper-tts
# Download an en_GB voice (check each model's own licence before shipping)
#   e.g. a medium-quality en_GB voice + its .onnx.json config

# Per clip
echo "reluctant" | piper --model en_GB-xxx-medium.onnx --output_file reluctant.wav
ffmpeg -i reluctant.wav -c:a aac -b:a 48k -ac 1 reluctant.m4a
```

| Decision | Value |
|---|---|
| Engine | **Piper TTS**, local, free, CPU-only. Runs on your machine in a long batch. |
| Voice | **One** en_GB voice for every word and example. Consistency beats variety (`09 §7.1`). |
| Tiers | Generate **low (24 kbps)** and **standard (48 kbps)** only. Skip high for v0.1. |
| Dedupe | Key on `md5(voice + tier + text)` — the `media_tts_dedupe` unique index in `06 §4.6` already enforces this. Never synthesise the same string twice. |
| Storage | Upload to **Cloudflare R2**. ~4,500 clips × ~2 × 25 KB ≈ **225 MB**, inside the 10 GB free tier. |
| Bundling | Ship unit 1's audio **inside the APK** so the first lesson works before any download. Everything else arrives with the offline lesson pack (`PA-6`). |
| Runtime cost | **Zero.** Generated once, served from R2 with no egress fee. |
| Time | ~4,500 clips on a normal laptop: a few hours unattended. Run it overnight. |

**Quality check:** before generating all 4,500, generate 30 words, listen to them on a phone speaker at
50% volume (how learners will actually hear them), and confirm the final consonants are audible. If Piper's
output is mushy, switch that one voice model rather than the whole approach.

---

## 9. Stage 8: validation (blocking)

`08-validate.ts` must **fail the build**, not warn.

```ts
// tools/content/08-validate.ts
export const CONTENT_RULES = [
  'every word has >=1 sense',
  'every sense has >=2 Bangla glosses',
  'every sense has >=2 examples, each with en AND bn',
  'every example en is <= 14 words',
  'ipaUs present and non-empty',
  'cefr present and in the allowed enum',
  'at least one pack membership',
  'mnemonic present OR technique === "direct_map" OR needed === false',
  'no mnemonic longer than 160 characters',
  'no duplicate mnemonic body across the whole set (exact match)',
  'audio asset exists on R2 for the word and for every example',
  'reviewedAt is set — nothing unreviewed may load',
  'Bangla text is NFC-normalised and contains no stray ZWNJ/ZWJ',
  'Bangla prose ends with দাড়ি, not a period',
  'forbidden-term scan passes on every Bangla and English string',
  'no lemma appears twice',
  'exercise answer_key is non-empty and no option is duplicated',
  'exercise distractors are not valid answers in any sense of the prompt',
] as const;
```

The last rule is the one that catches the worst generated-exercise bug (`09 §5.1`). Check every distractor
against **all** senses of the prompt word, not just the sense being tested.

---

## 10. Stage 9–10: load and attribute

```ts
// tools/content/09-load.ts
/**
 * Upsert order matters — foreign keys. Follow 06-DATABASE.md §14 seed order:
 *   1 reference  (quests, achievements, league_tiers, certificate_types)
 *   2 l1-data    (l1_error_patterns from 13 §5, l1_phoneme_interference from 13 §6)
 *   3 course     (course, units, skills with l1_priority)
 *   4 words      (words → word_senses → word_examples → mnemonics)   ← translations table for glosses
 *   5 packs      (word_packs + membership)
 *   6 lessons    (lessons → lesson_words → lesson_skills → exercises → lesson_versions)
 *   7 passages
 * Idempotent: upsert on slug/lemma. Safe to re-run after every review session.
 */
```

> **Not built yet.** `09-load` does not exist; loading an already-verified word list by script alone (the
> founder's requirement in CSQ10) is scoped in CSQ14.

**Remember `06 §3`:** Bangla glosses go in the **`translations`** table
(`entity_type='word_sense', locale='bn-BD', field='gloss'`), **not** a `gloss_bn` column. That is the
multi-L1 hook and it costs nothing to honour now.

### 10.1 Attribution — non-negotiable

`10-attribute.ts` generates `ATTRIBUTIONS.md` and renders it in-app under **Settings → About → Credits**.
It must contain:

- "The New General Service List 1.2 — Browne, C., Culligan, B. & Phillips, J. — CC BY-SA 4.0"
- "CEFR-J Wordlist Version 1.5 — compiled by Yukio Tono, Tokyo University of Foreign Studies — © Tono Laboratory"
- "Octanove Vocabulary Profile C1/C2 — Octanove Labs — CC BY-SA 4.0"
- CMUdict credit · Piper + the specific voice model credit · every OFL font

**And the ShareAlike obligation:** publish your **derived level-tagged word list** (lemma + CEFR + band +
pack, *not* your glosses/examples/mnemonics) to a public `data/public/wordlist/` under CC BY-SA 4.0. Your
own Bangla content is a separate original work and stays yours. This is open question `CQ1` in `02 §11` —
get a 30-minute legal sanity check, and in the meantime publishing the derived list is the safe path.

---

## 11. Non-vocabulary content

| Asset | How |
|---|---|
| **Grammar topics (24)** | Take the `02 §7.2` priority table — articles, he/she, agreement, do-support, present simple vs continuous, prepositions, question formation, countable/uncountable, present perfect, since/for first. AI-draft tier-1 and tier-2 Bangla explanations + 2 examples + the BD-error warning; you review. **~6 hours of review total.** Cross-reference `cefrj_ref` from S6. |
| **BD error patterns (250)** | ✅ **Already written** — `13 §5` has the table. Convert to the `l1_error_patterns` JSON shape in `13 §8` and load. **~2 hours, mechanical.** |
| **Phoneme rows (18)** | ✅ **Already written** — `13 §6`. Load it even though v0.1 has no speech: it is the v0.2 hook and it costs 20 minutes. |
| **Units & lessons (8 / 40)** | **You author the structure** — `02 §4.4` already gives the 8 unit themes, grammar focus and lemma counts. For each lesson write only: title, objectives, `teachesWords[]`, `teachesSkills[]`. An agent then assembles the 12–18 item queue per the fixed template in `02 §5.1`. |
| **Reading passages (20)** | AI-draft **originals**, 60–200 words, BD settings, A1–A2 vocabulary only, with 4 comprehension questions each. `source_kind='original'`. You review. ~4 hours. |
| **Exercises (~900)** | **Generated**, not authored — `09 §5` generators over approved word records. Spot-check per `09 §5.2`: 5% of mcq/match, **100% of `error_correct`** (subtle answer keys). |
| **Mnemonic illustrations** | **Skip for v0.1.** Text-only mnemonics. The `hook_image_desc` field is populated by the AI for later. |

---

## 12. Realistic effort

| Stage | Machine time | **Your time** |
|---|---|---|
| 00–03 fetch, normalise, join, select | ~1 h (agent writes, you debug) | **4–6 h** |
| 04 AI enrichment (1,500 words) | ~3–5 h unattended | **1 h** to kick off and sanity-check |
| **05 review 1,500 words** | — | **30–35 h** ← the real cost |
| 06 audio (4,500 clips) | ~3–4 h unattended | **1 h** |
| 07 exercise generation | minutes | **4 h** spot-checking |
| Grammar topics (24) | ~1 h | **6 h** |
| Error patterns (250) | minutes | **2 h** |
| Units & lesson structure (40) | — | **8 h** |
| Reading passages (20) | ~30 min | **4 h** |
| 08–10 validate, load, attribute | ~1 h | **3 h** |
| **Total** | | **≈ 65–75 hours of your time** |

At **1.5 hours/day that is about 7 weeks** — which is why this must start in week 2 and run alongside
development, never after it. Content is the critical path, and it is the one part an agent cannot finish
for you.

---

## 13. Open questions

| # | Question |
|---|---|
| CSQ1 | Confirm the two NGSL file URLs resolve and that the XLSX "definitions in easy English" covers enough of the A1/A2 range. If coverage is thin, the AI must write definitions too — add ~8 h of review. **✅ Answered 2026-11-17 (T-011):** all URLs resolve; the XLSX defines **2,808 of the 2,809** NGSL lemmas (the miss is `email`, whose definition sits under `e-mail`). The 52 supplementary items (days, months, numbers) have no easy-English definition; 2 do. Coverage is not thin. |
| CSQ2 | Piper voice choice: audition 3 en_GB models on a cheap Android speaker before committing 4,500 clips. |
| CSQ3 | Does CEFR-J's lemmatisation line up with NGSL's well enough? If the unmatched rate exceeds ~15%, normalisation needs work before selecting. **✅ Answered 2026-11-17 (T-011):** NGSL → CEFR-J unmatched is **65 / 2,809 = 2.3%**, far under 15%. No normalisation rework needed. |
| CSQ4 | Publish the derived wordlist under CC BY-SA now (satisfies ShareAlike cleanly, good ELT-community PR) or wait for legal review? Recommendation: publish — the list is not the moat, the Bangla content is. ✅ **Decided 2026-11-17 (founder):** **publish at launch** (`T-018`, `10-attribute`). |
| CSQ5 | `§4`'s ARPAbet sketch maps unstressed `AH0` to `ʌ`, so learner-visible IPA read `bjutʌfʌl`. **✅ Decided 2026-11-17 (founder): standard conversion** — schwa for unstressed `AH0`/`ER0`, `R` as `r`, and a primary-stress mark at the stressed syllable's onset (none on one-vowel words). Built in T-011. |
| CSQ6 | **Which model vendor runs `04-enrich-ai`?** `§6.1` asks for "a strong model" and budgets $50, but names no vendor; it needs an account and an API key only you can create (a paid vendor, CLAUDE.md §12). Everything except the call is built (T-013): the verbatim prompt, Zod validation, one retry, quarantine, resume by lemma, provenance on every row — the call is an injected `CompleteFn`. ~~**Recommendation:** Anthropic's API with Claude Opus 5.5 (`claude-opus-5-5`), at temperature 0.4, with the key in a local, gitignored `.env`.~~ 2026-12-05: the founder cannot spend money on this; if no free, production-quality option exists, enrichment leaves the MVP. Research (2026-12-05): Cloudflare Workers AI's free allocation with Gemma 4 can finish the batch in about 4–5 days, with no training on prompts; Gemini's free tier is stronger but its terms bar use in an app likely to be used by under-18s and free-tier prompts may be used by Google. ✅ **Decided 2026-12-05 by the founder: Cloudflare Workers AI (free) with Gemma 4, after a 20-word pilot the founder judges.** Implementation: PR #251 — `04-enrich-ai.ts` and the adapter `tools/content/src/workersAi.ts` (timeout, retry with backoff, breaker, `--max-requests`, `--pilot`; `24 §5` P139–P141); steps in `§6.3`. Confirmed on Cloudflare's own pages, 2026-12-05: the model id is **`@cf/google/gemma-4-26b-a4b-it`** (256k context, text generation; [model page](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/)); it is **not** among the models that need a paid plan, and the free allocation is 10,000 Neurons a day, reset 00:00 UTC, with requests failing (no bill) past it ([pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)); "**Cloudflare does not use Customer Content processed by Workers AI to train AI models**", and standard requests' inputs and outputs are not retained after processing ([data usage](https://developers.cloudflare.com/workers-ai/platform/data-usage/)); a spent daily allocation is HTTP 429 with code 3036 ([errors](https://developers.cloudflare.com/workers-ai/platform/errors/)); Gemma 4 is Apache 2.0 (the model page's licence link, [ai.google.dev/gemma/docs/gemma_4_license](https://ai.google.dev/gemma/docs/gemma_4_license), redirects to Google's Apache 2.0 page). Correction: the research's "~75 requests of 20 words" does not match the build — the prompt takes one word, so the batch is ~1,500 requests (P57); the Neuron estimate in `§6.2` is per word. **Not confirmed:** whether Cloudflare's free sign-up asks for a card; Gemma 4's Bangla quality for this task (the pilot is the test); that Gemma 4 honours `response_format: json_object` on Workers AI (its input schema lists it, the JSON-mode page does not name the model yet — `--no-json-mode` turns it off); Cloudflare's terms on under-18 end users (not read). The deviation from `§6.1`'s "strong model, do not economise" and `§6.2`'s $50 is the founder's, recorded in both. |
| CSQ7 | **What does `04-enrich-ai` do for a word with no definition?** `03-select` keeps BD-pack lemmas outside the NGSL definitions and marks them `needsDefinition` (57 of 1,196 in the 2026-11-19 run: bazaar, haggle, per kilo…), "for the AI to supply a definition" (`§5`). But the `§6` prompt treats the definition as an authoritative **input** and its schema has no definition **output**. Until decided, those words are held back and listed in `enrich.report.json` — never sent with a blank "authoritative" definition. **Recommendation:** a second, short prompt (`define-v1`) that asks for one simple-English definition (max 12 words, CEFR A2 vocabulary), reviewed in T-071 like everything else, then run `§6` on it. Changing the `§6` prompt itself would invalidate `PROMPT_VERSION`. Open — founder decision. |
| CSQ8 | **With all 18 BD packs drafted, the 400-word BD cap starves packs 11–17. Should it?** `03-select` takes the priority packs (01, 02, 18) first, then the rest in number order, until 400 BD words are in. On the 2026-12-04 run the packs listed 738 lemmas, 111 were already in the spine and 227 were cut. BD words selected per pack: 01:29, 02:31, 03:30, 04:37, 05:38, 06:39, 07:46, 08:42, 09:46, 10:29, **11:13, 12:1, 13:2, 14:3, 15:8, 16:1, 17:1**, 18:36. So Cricket, Wedding, Load-shedding, Mobile data, Freelancing, Street food and Exams barely exist in v0.1. A product call for the founder. Options: (a) keep number order, so v0.1 ships ~11 themes; (b) a per-pack quota of 400 ÷ 18 ≈ 22, ranked by frequency within each pack, so every theme appears; (c) the founder hand-orders the packs; (d) raise the cap. Claude's recommendation: (b), because every theme a learner sees on the vocab screen then has words behind it. Found by the T-012 pack-drafting run. Also: a lemma in two packs is kept once with both pack ids even where the senses differ (`scale` 01/10, `batter` 11/16, `meter` 02/13, `signal`, `operator`, `catch`). `04-enrich-ai` must choose the sense, or such a word needs one sense per pack. ✅ **Decided 2026-12-05 by the founder** (Claude's recommendation when asked): keep the 400-word BD cap for v0.1; packs 11–17 come in v0.2. The lemma-in-two-packs sense question above is not covered by this decision. |
| CSQ9 | **Defect, not yet fixed: `parsePack` lowercases acronyms.** `PIN` becomes `pin` and collides with the ordinary noun; NID, OPD, GPA, MCQ, OTP, ATM, SMS and SIM are flattened the same way. Recommended fix, a small separate PR: keep an all-caps token's case, and dedupe case-sensitively. Found by the T-012 pack-drafting run, 2026-12-04. |
| CSQ10 | **How does a reviewed word get back to the file pipeline?** `§3` runs `07-generate-ex` and `08-validate` on files after `05-review`, but the review (T-071) writes to Postgres, and `09-load` (which would put enriched drafts into Postgres for the editor) comes after them. `07` and `08` read a word record with a `review` field (`reviewedAt` + the picked mnemonic per sense, `tools/content/src/word.ts`); built from `mvp-words.jsonl` + `enriched.jsonl` it is always null, so `mnemonic_recall` is never generated and `08-validate` will refuse every word. **Recommendation:** `09-load` loads drafts first (status `draft`, so I6 holds), the editor reviews them, and a small `05b-export` writes reviewed records to `data/final/words.jsonl`, which `07` and `08` read; then the second `09-load` loads exercises. It reorders `§3`. Raised by T-016, 2026-12-04. ✅ **Decided 2026-12-05 by the founder** (Claude's recommendation): an export script writes reviewed (approved) words from Postgres back to the pipeline's files, so `07-generate-ex` and `08-validate` read them. Founder, 2026-12-05: later, an already-verified word list must be loadable into the database by script alone, with no extra manual step. Implementation: PR #248 — the export (`05b-export`, `§3` note, `24 §5` P134); `07`/`08` read `data/final/words.jsonl` when it exists. Postgres holds one gloss per sense and no BD-error note (`06` DBQ12 (c), (d)), so an exported word still fails `§9`'s "two Bangla glosses" until DBQ12 (d) is decided. (Decided and built: PR #250, `24 §5` P138 — both glosses and the note now export.) The load-by-script half is **not built**: CSQ14. |
| CSQ11 | **`word_form` and `09 §5`'s `type_translate_en` alternates need a word family the `§6` schema does not ask for.** `09 §5` says `word_form` "needs word_family ≥ 2" and `type_translate_en` takes "alternates from word_family"; the `§6` prompt has no such field (`02 §6.3`'s word record has `wordFamily`), so `07-generate-ex` skips every `word_form` (`no-word-family`) and builds `type_translate_en` alternates only from other words with the same gloss. Options: add `wordFamily` to the `§6` schema (a new `PROMPT_VERSION`; must be reviewed in T-071), or derive it from an open morphology source. Raised by T-016, 2026-12-04. ✅ **Decided 2026-12-05 by the founder** (Claude's recommendation): add `wordFamily` to the `§6` enrichment prompt and schema. Implementation: PR #248 (`enrich-v2`; `word_form` and the `type_translate_en` family alternates in `07-generate-ex`; `24 §5` P133). The editor does not show the family yet: CSQ15. |
| CSQ12 | **Who writes the forbidden-term list `§9` scans for, and what is on it?** `08-validate` (T-017) reads `tools/content/forbidden-terms.txt` (one term per line, `#` comments; English terms match as whole words, Bangla as substrings) and **fails while the file is missing or empty** — a scan with no list cannot be said to pass. No list exists in the docs; the categories are `21 §6`'s "never about" and `09 §4.3`'s mnemonic exclusions (vulgarity, religion, politics, caste/regional mockery, body-shaming, gender stereotypes, alcohol, drugs, dating, violence). **Recommendation:** the founder (or the Bangla reviewer) writes a first list of ~100 English and Bangla terms across those categories, committed beside the packs, and grows it from review rejections. A term hit is a review flag as much as a block: some terms (e.g. a festival name in an example) may need an allowlist later. Raised by T-017, 2026-12-04. **2026-12-05: the founder asked Claude to draft it.** The draft is `tools/content/forbidden-terms.txt` (about 125 terms, English and Bangla, by category). Neutral religious, festival and body words are deliberately left out because packs teach them (`03-eid-festivals`, `04-village-farming`'s "weed"); review handles religion in mnemonics, body-shaming and gender stereotypes. Checked against every BD pack and the dev seeds: no hits. ✅ **Approved by the founder 2026-12-05**: `tools/content/forbidden-terms.txt` as drafted is the list `08-validate` scans for. The Bangla vulgarity section may still be extended by a native reviewer later, and the list grows from review rejections. |
| CSQ13 | **`§9`'s "at least one pack membership" fails every spine word that is in no BD pack** — roughly 1,000 of the 1,100, because the `13 §2` function packs (40) are not built in v0.1 and `03-select` assigns only BD packs. Options: (a) `03-select` puts each spine word in a band-level pack (`beginner-core`, as `13 §8`'s seed example does); (b) build the `13 §2` function packs; (c) relax the rule for spine words. Claude's recommendation: (a), because it is one line and keeps the rule. Until decided the rule blocks, as written. Raised by T-017, 2026-12-04. ✅ **Decided 2026-12-05 by the founder**: option (a) — every spine word is placed in a band-level pack (e.g. `beginner-core`). Implementation: PR #248 (`<band>-core`, so `beginner-core` for the A1–A2 spine; a band pack does not count as a shared theme when distractors are ranked; `24 §5` P132). |
| CSQ14 | **Loading an already-verified word list into Postgres by script alone (CSQ10's second half).** The founder asked (2026-12-05) that a verified list load with no manual step. It needs the words half of `09-load` (`§10`), which does not exist, and three things no doc settles: (a) **storage** — a verified record has two Bangla glosses and a BD-error note, which Postgres could not hold (`06` DBQ12 (c), (d)) — **resolved 2026-12-05 (PR #250, `24 §5` P138): `09-load` writes them as the sense's `gloss`, `gloss_2` and `bd_error_note` `translations` rows**; (b) **packs** — the slug and the bilingual title key (I1) of each BD pack (`01`…`18`) and band pack (`beginner-core`) as `word_packs` rows; (c) **who "verified" it** — the load must write `live` content and one `audit_log` row per word (CLAUDE.md §10), so it needs an actor: the seeded admin, or a named reviewer passed on the command line. **Recommendation:** after DBQ12 (c)/(d) are decided, build `09-load --verified <file> [--dry-run] --actor <admin email>`: it reads `data/final/words.jsonl`-shaped records, refuses any without `reviewedAt` or that fail `08-validate`, upserts words → senses → examples → `translations` → mnemonics (the pick `live`, the rest `draft`) → packs with the P106 ids, writes one `word.import` audit row per word in the same transaction, and prints the plan on `--dry-run` without writing. Raised by CSQ10's implementation (PR #248), 2026-12-05. |
| CSQ15 | **The word editor (T-071) does not show or edit the word family, so a reviewer approves it unseen (I6).** CSQ11 puts an AI-drafted `wordFamily` on every enriched word, and CSQ11 itself said it "must be reviewed in T-071"; `07-generate-ex` builds `word_form` gaps and `type_translate_en` alternates from it. Today no pipeline word reaches Postgres (no `09-load`), so nothing unseen can be exported yet — but once `09-load` loads drafts, `05b-export` would pass an unreviewed family through. **Recommendation:** add the family to the editor's word fields (shown, editable as a list) before `09-load` loads any enriched word; until then `09-load` should load `word_family` empty. Raised by CSQ11's implementation (PR #248), 2026-12-05. ✅ **Delegated to Claude (recommended default), 2026-12-05 — `24 §5` P137:** the editor shows the family under the word's fields as an editable list, one `form (pos)` per line; `PATCH /v1/admin/words/{id}` takes `wordFamily` (the whole list; `[]` empties it) and audits it. Implementation: PR #249. The recommendation's interim step — `09-load` loads `word_family` empty until the editor shows it — is moot now that it does; no `09-load` exists yet. |
