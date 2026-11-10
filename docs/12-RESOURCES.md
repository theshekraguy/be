# 12 — Researched Resources, Links & Licences

← back to [`PLAN.md`](../PLAN.md)

**Research date: 2026-11-04.** Every link below was surfaced by live web search during this research
session. Links marked **[fetched]** were opened and read, and the facts attributed to them are quoted from
the page. Links marked **[listed]** came from search results and were **not opened** — treat their
descriptions as "probably this, go check". Links marked **[from memory — verify]** are well-known resources
I did not confirm in this session; confirm the URL and licence before relying on them.

**Licence rule for this project (invariant I5):** word *lists* and CEFR *level tags* may be used as
curriculum targets under their licences. Every definition, gloss, example, mnemonic, passage, prompt and
audio clip in the product is original work or provably open-licensed. We never paste dictionary entries or
competitor items. Compliance checklist: [`09 §9`](09-CONTENT-PIPELINE.md).

---

## 1. Learning science & pedagogy

| Resource | Use for us | Link |
|---|---|---|
| **Settles & Meeder (2016), "A Trainable Spaced Repetition Model for Language Learning"** — Duolingo's Half-Life Regression paper, ACL | The canonical paper on data-driven SRS at scale. Read it to understand why we chose FSRS over HLR for a cold start (`07 §2.1`). | [aclanthology.org/P16-1174](https://preview.aclanthology.org/landing_page/P16-1174) **[listed]** · [PDF](https://preview.aclanthology.org/fix_video/P16-1174.pdf) **[listed]** |
| **Duolingo — "Research about Duolingo"** (efficacy studies index) | Benchmark for efficacy claims. Notable findings on the page: beginners reaching ~90% accuracy on short speaking/writing conversation tests after 4–6 weeks; learners completing 5 units of B1 content matching 5 semesters of university study; the 2022 learning-path redesign outperforming the old skill tree on reading and listening. | [blog.duolingo.com/research-about-duolingo](https://blog.duolingo.com/research-about-duolingo/) **[fetched]** |
| **Duolingo — Birdbrain** (per-learner difficulty model) | The model our adaptive selector (`07 §5`) is the equivalent of. | [blog.duolingo.com — introducing Birdbrain](https://blog.duolingo.com/learning-how-to-help-you-learn-introducing-birdbrain/) **[listed]** |
| **Duolingo — "How we learn how you learn"** | Background on their SRS and personalisation. | [blog.duolingo.com/how-we-learn-how-you-learn](https://blog.duolingo.com/how-we-learn-how-you-learn) **[listed]** |
| **Duolingo — efficacy research framework** | A template for how to structure our own efficacy claims honestly. | [blog.duolingo.com/duolingo-efficacy-research-framework](https://blog.duolingo.com/duolingo-efficacy-research-framework/) **[listed]** |
| Duolingo whitepaper — reading & listening (2021) | The "5 units ≈ 5 semesters" claim. | [duolingo-papers (PDF)](https://duolingo-papers.s3.amazonaws.com/reports/Duolingo_whitepaper_language_read_listen_2021.pdf) **[listed]** |
| Duolingo whitepaper — conversation (2024) | The 4–6 week speaking/writing accuracy claim. | [duolingo-papers (PDF)](https://duolingo-papers.s3.amazonaws.com/reports/Duolingo_whitepaper_language_conversation_2024.pdf) **[listed]** |
| CALICO journal — Duolingo English course at A2 | Independent-ish validation of CEFR-aligned outcomes. | [journal.equinoxpub.com](https://journal.equinoxpub.com/Calico/article/view/26704) **[listed]** |
| **Keyword-mnemonic research** (Rodda, *Mnemonics in vocabulary acquisition*) | Evidence base for our Bangla keyword mnemonics (`02 §6.5`, `13 §4`). | [meilib.repo.nii.ac.jp (PDF)](https://meilib.repo.nii.ac.jp/record/17/files/mic.journal.2008.4rodda.pdf) **[listed]** |
| Keyword method / L1 sound similarity in L2 vocabulary | Same. | [core.ac.uk (PDF)](https://core.ac.uk/download/291344621.pdf) **[listed]** · [JEFL article (PDF)](https://jurnal.uin-palangkaraya.ac.id/jefl/article/download/6313/2163/20679) **[listed]** |
| **CEFR — Council of Europe** | The framework our levels map to. | [coe.int — CEFR](https://www.coe.int/en/web/common-european-framework-reference-languages) **[listed]** |

---

## 2. Vocabulary lists & CEFR level data (the curriculum spine)

| Resource | Size / scope | Licence (as stated by the source) | Our use | Link |
|---|---|---|---|---|
| **NGSL 1.2 — New General Service List** ⭐ | **2,809 words**, ~**92%** coverage of general English text (93% Harry Potter, 94% TOEIC, 95% sitcom dialogue) | **CC BY-SA 4.0**, credit Browne, Culligan & Phillips | **P0 — the frequency spine for Beginner + Medium.** ⚠️ ShareAlike: publish our derived level-tagged list separately under CC BY-SA (`09 §9`) | [newgeneralservicelist.com](https://www.newgeneralservicelist.com/new-general-service-list) **[fetched]** |
| **NAWL / TSL / BSL / FEL 1.2** | Academic / TOEIC / Business / Fitness English | CC BY-SA 4.0 | Academic + exam + workplace packs | [all wordlists](https://www.newgeneralservicelist.com/our-wordlists-1) **[listed]** |
| NGSL Spoken (NGSL-S) | Spoken-corpus variant | CC BY-SA 4.0 | Cross-check conversational core | [ngsl-spoken](https://newgeneralservicelist.com/ngsl-spoken) **[listed]** |
| NGSL Graded Reader list | Reading-level targets | CC BY-SA 4.0 | Reading Lab levelling | [ngsl-graded-reader](https://www.newgeneralservicelist.com/ngsl-graded-reader) **[listed]** |
| NGSL FAQ / terms | — | — | Read before shipping | [faqs](https://www.newgeneralservicelist.com/faqs-4) **[listed]** |
| **CEFR-J Vocabulary Profile v1.5** ⭐ | CEFR-J level tags, A1–B2. Compiled by Yukio Tono, Tokyo University of Foreign Languages | **Free for research *and* commercial use with proper citation.** © Tono Laboratory, TUFS | **P0 — CEFR tagging for A1–B2** | [github.com/openlanguageprofiles/olp-en-cefrj](https://github.com/openlanguageprofiles/olp-en-cefrj) **[fetched]** |
| **Octanove Vocabulary Profile C1/C2 v1.0** | C1/C2 level tags, by Octanove Labs | **CC BY-SA 4.0** | Advanced band tagging | same repo **[fetched]** |
| **CEFR-J Grammar Profile (20180315)** | Grammar items with CEFR-J levels (partially translated from Japanese) | Same terms as CEFR-J | Seeds our 62 grammar topics (`06 §4.2 skills.cefrj_ref`) | same repo **[fetched]** |
| Oxford 3000 / 5000 / Oxford CEFR wordlists | ~3,000 / 5,000 lemmas with CEFR tags | **Proprietary (OUP).** Browsable on their site; not open-licensed | ⚠️ **Private internal coverage cross-check only. Never shipped, never stored in our DB, never referenced in the UI.** | [oxfordlearnersdictionaries.com/about/wordlists](https://www.oxfordlearnersdictionaries.com/about/wordlists/) **[listed]** · [oxford3000-5000](https://www.oxfordlearnersdictionaries.com/about/wordlists/oxford3000-5000) **[listed]** · [CEFR list](https://www.oxfordlearnersdictionaries.com/about/wordlists/cefr) **[listed]** |
| Unofficial Oxford 5000 scrape (GitHub) | — | ⚠️ Unclear/likely infringing | **Do not use.** Listed only so nobody is tempted. | [github.com/ittuann/The-Oxford-5000-Word-Lists](https://github.com/ittuann/The-Oxford-5000-Word-Lists) **[listed]** |
| English Vocabulary Profile / English Profile | CEFR vocabulary + grammar research (Cambridge) | Research licence; not open | Reference reading only | [English Profile (Wikipedia)](https://en.wikipedia.org/wiki/English_Profile) **[listed]** |
| EAP Foundation — new-GSL overview | Comparison of general service lists | Informational | Choosing between lists | [eapfoundation.com/vocab/general/newgsl](https://www.eapfoundation.com/vocab/general/newgsl/) **[listed]** |
| `word.lists` R package (bundles NGSL, Oxford, etc.) | Convenience bundles | Mixed — **check each list's own licence** | Reference only | [rdrr.io — list_ngsl_all](https://rdrr.io/github/antdurrant/word.lists/man/list_ngsl_all.html) **[listed]** |

---

## 3. Lexical, phonetic & bilingual data

| Resource | Use | Licence | Link |
|---|---|---|---|
| **Princeton WordNet 3.x** | Sense inventory, synonyms, antonyms, hypernyms → **semantically-close distractors** (`09 §5.1`) and `word_senses.wordnet_ref` | WordNet licence — permissive, **commercial use allowed** with the copyright notice retained | [wordnet.princeton.edu/node/10 (licence)](https://wordnet.princeton.edu/node/10) **[listed]** |
| **Tatoeba** | Example-sentence *candidates* (en + bn). ⚠️ Sentence-level CC BY 2.0 FR means per-sentence attribution — **simpler and safer to treat Tatoeba as inspiration and write our own** | CC BY 2.0 FR (some CC0) | [tatoeba.org/en/downloads](https://tatoeba.org/en/downloads) **[listed]** · [Tatoeba (Wikipedia)](https://en.wikipedia.org/wiki/Tatoeba) **[listed]** |
| ManyThings — tab-delimited bilingual sentence pairs (Tatoeba-derived, Anki-ready) | Quick look at bn–en pair availability | Inherits Tatoeba's CC BY | [manythings.org/anki](https://www.manythings.org/anki/) **[listed]** |
| **CMUdict** | US pronunciation, syllabification, **stress patterns** → `words.stress_pattern`, and word-stress drills (`02 §7.1` item 14) | BSD-style, free | [github.com/cmusphinx/cmudict](https://github.com/cmusphinx/cmudict) **[from memory — verify]** |
| **csebuetnlp BanglaNMT** | Large bn–en parallel corpus from BUET CSE — the best-quality Bangla–English parallel data available | Check the dataset card | [HF dataset](https://huggingface.co/datasets/csebuetnlp/BanglaNMT) **[listed]** · [GitHub](https://github.com/csebuetnlp/banglanmt) **[listed]** · [paper arXiv:2009.09359](https://arxiv.org/abs/2009.09359) **[listed]** |
| Bangla dictionary datasets (community, GitHub) | Cross-checking Bangla glosses. ⚠️ **Licences vary and several are unclear — verify each before use; do not ship any of them wholesale.** | varies | [MinhasKamal/BengaliDictionary](https://github.com/MinhasKamal/BengaliDictionary) **[listed]** · [nsmgr8/Bangla-Dictionary](https://github.com/nsmgr8/Bangla-Dictionary) **[listed]** · [mujtahid-akon/English-to-Bangla-Dictionary](https://github.com/mujtahid-akon/English-to-Bangla-Dictionary) **[listed]** · [masudpce/BengaliDictionary](https://github.com/masudpce/BengaliDictionary) **[listed]** |
| Simple English Wikipedia | Levelled reading-passage source (adapt + attribute) | **CC BY-SA 4.0** — adapted text must itself be CC BY-SA, with attribution | [simple.wikipedia.org](https://simple.wikipedia.org/) **[from memory — verify]** |
| Wiktionary | Cross-checking senses | CC BY-SA 4.0 | [en.wiktionary.org](https://en.wiktionary.org/) **[from memory — verify]** |

---

## 4. Spaced repetition implementation

| Resource | Use | Link |
|---|---|---|
| **ts-fsrs** ⭐ — TypeScript FSRS implementation | **Our scheduler** (`07 §2`). Runs identically on server and in the offline client. | [docs](https://open-spaced-repetition.github.io/ts-fsrs) **[listed]** · [GitHub](https://github.com/open-spaced-repetition/ts-fsrs) **[listed]** · [npm README (v5.4.1)](https://cdn.jsdelivr.net/npm/ts-fsrs@5.4.1/README.md) **[listed]** |
| fsrs-rs — Rust implementation + **optimiser** | Reference for the weekly personalised-weight optimisation job (`07 §2.5`) | [GitHub](https://github.com/open-spaced-repetition/fsrs-rs) **[listed]** |
| r-fsrs — R implementation | Analysis and offline validation of our scheduling | [GitHub](https://github.com/open-spaced-repetition/r-fsrs) **[listed]** |
| haskell-fsrs (FSRS-7 docs) | Useful algebraic write-up of the algorithm's state transitions | [Hackage](https://hackage-content.haskell.org/package/haskell-fsrs) **[listed]** |
| Open Spaced Repetition org | Papers, benchmarks, FSRS vs SM-2 comparisons | [github.com/open-spaced-repetition](https://github.com/open-spaced-repetition) **[from memory — verify]** |

---

## 5. Speech: TTS, ASR & pronunciation scoring

| Resource | Use | Notes | Link |
|---|---|---|---|
| **Azure AI Speech — Pronunciation Assessment** ⭐ | **Our speech scoring** (`07 §6`). Returns accuracy, fluency, completeness, prosody **plus per-word and per-phoneme scores** — the phoneme output is what makes the Pronunciation Clinic possible | GA since 2023; hierarchical-transformer model | [Language learning with pronunciation assessment](https://docs.azure.cn/en-us/ai-services/speech-service/language-learning-with-pronunciation-assessment) **[listed]** · [Transparency note](https://learn.microsoft.com/en-us/legal/cognitive-services/speech-service/pronunciation-assessment/transparency-note-pronunciation-assessment) **[listed]** · [GA announcement](https://techcommunity.microsoft.com/blog/azure-ai-foundry-blog/speech-pronunciation-assessment-is-generally-available/3740894) **[listed]** |
| ⚠️ Known pitfall: "always gives 100%" | Read this before implementing — a mis-set reference text or locale silently returns perfect scores | — | [MS Q&A thread](https://learn.microsoft.com/en-us/answers/questions/1680083/cognitive-services-pronunciation-assessment-always) **[listed]** |
| Azure Neural TTS | Word, example, story and listening audio (`09 §7`). en-GB / en-US / en-IN / bn-BD voices | One-time cost per clip; dedupe + store on R2 | [learn.microsoft.com — Speech service](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/) **[from memory — verify]** |
| **GOP (Goodness of Pronunciation) research** | The self-hosted migration path at scale (`07 §6.4`) | Logit-based GOP; CTC-based GOP with phonological knowledge | [arXiv 2506.12067](https://arxiv.org/pdf/2506.12067) **[listed]** · [arXiv 2506.02080](https://arxiv.org/pdf/2506.02080) **[listed]** |
| GOP pipeline reference implementation | Starting point for in-house scoring | — | [GitHub](https://github.com/agrover112/goodness-of-pronunciation-pipelines-for-oov-problem) **[listed]** |
| **Mozilla Common Voice** | CC0 speech data for training/validating self-hosted scoring | CC0 | [commonvoice.mozilla.org](https://commonvoice.mozilla.org/) **[from memory — verify]** |
| **Bengali Common Voice Speech Dataset** | Bangla ASR data — relevant for the Bangla-TTS/instruction path and for understanding Bangla-accented acoustics | See dataset card | [arXiv 2206.14053](https://arxiv.org/abs/2206.14053) **[listed]** · [HF: bengaliAI/CommonVoiceBangla](https://huggingface.co/datasets/bengaliAI/CommonVoiceBangla) **[listed]** |
| Montreal Forced Aligner | Phone-boundary alignment for the GOP pipeline | MIT | [montreal-forced-aligner.readthedocs.io](https://montreal-forced-aligner.readthedocs.io/) **[from memory — verify]** |

---

## 6. Writing feedback & grammar checking

| Resource | Use | Link |
|---|---|---|
| **LanguageTool** (self-hostable grammar/style checker) | Candidate for part of the deterministic Pass 1 in writing feedback (`07 §7.1`). ⚠️ Core is open source; **check the licence of the server and of any premium rule sets before commercial use.** | [opensourcealternatives.to/item/languagetool](https://www.opensourcealternatives.to/item/languagetool) **[listed]** · [self-hosting write-up](https://www.credativ.de/en/blog/credativ-inside/languagetool-powerful-language-checking-on-your-own-network/) **[listed]** · [github.com/languagetool-org/languagetool](https://github.com/languagetool-org/languagetool) **[from memory — verify]** |
| LanguageTool open-source API wrapper | Reference integration | [GitHub](https://github.com/werlen-nevio/LanguageTool-Open-Source-API) **[listed]** |
| NUCLE corpus (CoNLL-2014 grammatical error correction) | Error-type taxonomy for annotating learner writing. ⚠️ Research licence — read it. | [NUCLE licence (PDF)](https://www.comp.nus.edu.sg/~nlp/conll14st/nucle_license.pdf) **[listed]** |
| hunspell en_GB / en_US | Spelling in Pass 1 | [github.com/hunspell](https://github.com/hunspell) **[from memory — verify]** |

---

## 7. Open-licensed ESL content (listening & reading source material)

| Resource | Use | Licence | Link |
|---|---|---|---|
| **VOA Learning English** ⭐ | Levelled news, "Let's Learn English" lessons, health and workplace series. As a work of the US federal government it is **generally public domain** — but ⚠️ **verify per item** and record `source_ref` (`06 §4.5`) | Generally US public domain | [learningenglish.voanews.com](https://learningenglish.voanews.com/) **[listed]** · [ManyThings VOA lessons](https://www.manythings.org/voa/lessons/1) **[listed]** · [English USA dialogues](https://www.manythings.org/englishusa/) **[listed]** |
| VOA on Kiwix (offline archive) | Convenient bulk browsing of the corpus | — | [hub.kiwix.org write-up](https://hub.kiwix.org/weblog/2021/06/learn-english-with-voice-of-america-on-kiwix/) **[listed]** |
| **Project Gutenberg** | Public-domain texts to adapt and level for the Reading Lab | PD in the US; ⚠️ verify per text and per jurisdiction; respect PG's trademark terms | [gutenberg.org](https://www.gutenberg.org/) **[from memory — verify]** |
| LibriVox | Public-domain audiobook recordings | PD | [librivox.org](https://librivox.org/) **[from memory — verify]** |
| Open-access ESL/EFL resource guide (Georgetown Library) | A curated starting point for more open sources | — | [library.georgetown.edu](https://library.georgetown.edu/scholarly-communication/open-access-esl-efl) **[listed]** |

---

## 8. IELTS format & band descriptors

> ⚠️ **"IELTS" is a trademark** of the British Council, IDP: IELTS Australia and Cambridge Assessment
> English. We model the **public format** and the **public band descriptors**. We use **no logo**, claim
> **no affiliation or accreditation**, reproduce **no past paper**, and always label our scores as our own
> estimate (`02 §8.4`, `08 §7`). Have a lawyer review all IELTS-adjacent marketing copy.

| Resource | Use | Link |
|---|---|---|
| IELTS Speaking public band descriptors (PDF) | Rubric anchors for `rubrics.criteria` (`06 §4.5`, `07 §7.2`) | [ieltsbuddy.com (PDF)](https://www.ieltsbuddy.com/support-files/ielts-speaking-public-band-descriptors.pdf) **[listed]** |
| Official explainer — understanding the Speaking band descriptors | Authoritative framing of the four criteria | [ielts.com.au](https://ielts.com.au/australia/prepare/article-understanding-the-ielts-speaking-band-descriptors) **[listed]** · [ielts.idp.com](https://ielts.idp.com/spain/prepare/article-understanding-the-ielts-speaking-band-descriptors) **[listed]** |
| Band-score descriptor reference | Cross-check our anchors | [oneielts.com/ielts/band-score/descriptors](https://oneielts.com/ielts/band-score/descriptors) **[listed]** |
| Band 9 exemplars (reference for model answers — write our own) | Calibrating `model_answers.target_band` | [oneielts.com/ielts/speaking/band-nine](https://oneielts.com/ielts/speaking/band-nine) **[listed]** |
| Official IELTS site | The authority on format, timings and question types | [ielts.org](https://www.ielts.org/) **[from memory — verify]** |

---

## 9. Bangladesh payments

| Resource | Use | Link |
|---|---|---|
| **SSLCOMMERZ developer docs** ⭐ | Our recommended primary aggregator (`08 §4.2`): one integration for cards + bKash + Nagad + Rocket + banks | [developer.sslcommerz.com](https://developer.sslcommerz.com/) **[from memory — verify]** |
| **bKash PGW (Tokenized Checkout)** — community documentation mirrors | Reference for the v2 direct integration. ⚠️ These are **community** mirrors, not official; get official docs during merchant onboarding | [bkash-pgw-next.vercel.app/docs](https://bkash-pgw-next.vercel.app/docs) **[listed]** · [bkash-nextjs doc.pdf](https://bkash-nextjs.vercel.app/doc.pdf) **[listed]** |
| bKash PGW SDKs (community) | Reading real request/response shapes before onboarding | [Python: bkash-pgw-tokenized](https://pypi.org/project/bkash-pgw-tokenized/) **[listed]** · [Laravel: mrcarb0n/laravel-bkash-pgw](https://packagist.org/packages/mrcarb0n/laravel-bkash-pgw) **[listed]** · [WooCommerce plugin readme](https://fastly.jsdelivr.net/wp/plugins/bkash-for-woocommerce/trunk/readme.txt) **[listed]** |
| **Nagad merchant API** (community SDKs) | Same, for Nagad | [PHP: xenon/nagad-api](https://packagist.org/packages/xenon/nagad-api) **[listed]** · [GitHub: arif98741/nagadApi](https://github.com/arif98741/nagadApi) **[listed]** · [SDK write-up](https://arif98741.medium.com/php-sdk-xenon-nagad-api-for-using-in-php-application-28f7f63b135) **[listed]** · [Flutter: nagad_payment_gateway](https://pub.dev/packages/nagad_payment_gateway) **[listed]** |
| Multi-rail BD gateway library (Python) | Reference for the adapter interface shape in `packages/payments` | [pypi: bd-payment-gateway](https://pypi.org/project/bd-payment-gateway/) **[listed]** |
| Gateway comparison / fee landscape | Negotiating and sanity-checking fees. ⚠️ **Get written current rates from each provider — do not model on blog figures** | [paymentproviders.io — SSLCOMMERZ vs aamarPay](https://paymentproviders.io/compare/sslcommerz-vs-a-pay?focus=fees) **[listed]** · [Best 12 BD gateways (Medium)](https://medium.com/@sharminakter.digitalmarketer/best-12-online-payment-gateways-in-bangladesh-fa2cd3fa995a) **[listed]** · [bKash vs cards for BD businesses](https://nokiamob.net/?p=44443) **[listed]** |
| ShurjoPay / aamarPay | Secondary aggregator candidates | [shurjopay.com.bd](https://shurjopay.com.bd/) **[from memory — verify]** · [aamarpay.com](https://aamarpay.com/) **[from memory — verify]** |

---

## 10. App-store policy (2026) — re-verify before coding

> ⚠️ **`08 §5` depends on these.** The 2026 rules differ by storefront and the third-party summaries below
> **conflict with each other** (notably on Japan). Use these to know *where* to look, then read Apple's and
> Google's own developer documentation and record what you find, with the date, in `08 §5`.

| Resource | What it reports | Link |
|---|---|---|
| **Google Play + App Store 2026 policy changes** | Play: own billing + external checkout allowed; 5% billing fee (US/UK/EEA); 20% IAP for new installs, 15% for certain Google programs; **10% subscriptions**; Registered App Stores programme. Rollout: US/UK/EEA Jun 30 2026 · Australia Sep 30 2026 · Korea & Japan Dec 31 2026 · **rest of world (incl. Bangladesh) Sep 30 2027** | [appbot.co](https://appbot.co/blog/google-play-app-store-changes/) **[fetched]** |
| **Apple alternative-payment fees 2026** | US: 0% on external purchase links, temporarily, pending a court-set rate; "scare screens" barred. EU: External Purchase Link Entitlement, ~12% (tier 1) / ~20% (tier 2) incl. 5% Core Technology Commission; cannot mix IAP + external for digital goods. Korea: ~26% incl. VAT, monthly reporting within 15 days. Japan: 15% or 21% (**sources conflict**). **Other regions incl. BD: external links prohibited, IAP only at 30%** | [neonpay.com](https://www.neonpay.com/blog/apple-app-store-alternative-payment-fees-what-developers-pay-in-2026) **[fetched]** |
| Apple link-out fees | Apple's proposed commission for linking out | [macrumors.com (Aug 2026)](https://www.macrumors.com/2026/08/13/app-store-fees-apple-link-outs/) **[listed]** |
| External Purchase Link implementation guide | Entitlements, `Info.plist` keys, token reporting | [stora.sh](https://stora.sh/blog/2026-05-16-apple-app-store-external-purchase-links-implementation-guide) **[listed]** · [kapps.store tutorial](https://kapps.store/blog/articles/kapps-daily-2026-10-16.html) **[listed]** |
| Google Play billing rollout coverage | Cross-checking dates and percentages | [neowin](https://www.neowin.net/news/google-begins-rolling-out-its-post-epic-play-store-billing-model-next-week/) **[listed]** · [techspot](https://www.techspot.com/news/111572-google-cuts-play-store-fee-20-opens-door.html) **[listed]** · [iclarified](https://www.iclarified.com/101291/google-opens-play-store-to-alternative-payments-under-epic-settlement) **[listed]** |
| Play billing library / subscription enforcement 2026 | Library version requirements and reporting obligations | [appsops.store](https://appsops.store/news/google-play-billing-library-subscription-updates-2026) **[listed]** · [external-billing reporting](https://appsops.store/news/google-play-external-billing-october-reporting-2026) **[listed]** |
| **Apple App Store Review Guidelines** | The authority | [developer.apple.com/app-store/review/guidelines](https://developer.apple.com/app-store/review/guidelines/) **[from memory — verify]** |
| **Apple Small Business Program** | Reduced commission under US$1M proceeds — **apply immediately** (`08 §5.2`) | [developer.apple.com/app-store/small-business-program](https://developer.apple.com/app-store/small-business-program/) **[from memory — verify]** |
| **Google Play Policy Center** | The authority | [play.google.com/about/developer-content-policy](https://play.google.com/about/developer-content-policy/) **[from memory — verify]** |

---

## 11. Bangladesh market data

| Resource | Key figures (as reported) | Link |
|---|---|---|
| **DataReportal — Digital 2026: Bangladesh** ⭐ | Population ~**176 M**, median age **26.0**, 42.2% urban. Internet users ~**82.8 M** (**47.0%**), +6.9% YoY; ~93.4 M (53%) still offline. Mobile connections ~**186 M** (105% of population), 73.2% broadband-capable, −0.5% YoY. Social media identities ~**64.0 M** (36.3%), +15.3%. Ad reach: **Facebook 64.0 M**, TikTok(18+) 56.2 M, YouTube 49.8 M, Messenger 35.0 M, LinkedIn 12.0 M, Instagram 9.15 M. Median mobile download **36.84 Mbps** (+32.7%), fixed 60.26 Mbps | [datareportal.com/reports/digital-2026-bangladesh](https://datareportal.com/reports/digital-2026-bangladesh) **[fetched]** |
| Internet in Bangladesh (Wikipedia) | Background and history of BTRC subscriber reporting | [en.wikipedia.org](https://en.wikipedia.org/wiki/Internet_in_Bangladesh) **[listed]** |
| BTRC subscriber trends (Financial Express) | Internet subscriber growth vs mobile connections, H1 | [thefinancialexpress.com.bd](https://thefinancialexpress.com.bd/trade/internet-subscriber-growth-outpaces-mobile-connections-in-h1) **[listed]** |
| ~136 M internet subscribers, mobile-dominated | A different (BTRC subscription-based) counting basis — note the discrepancy with DataReportal's user basis | [meatechwatch.com](https://meatechwatch.com/?p=56961) **[listed]** |
| "Half of Bangladeshis still offline" (Daily Star) | The offline half is the long-run market | [thedailystar.net](https://online-d11.thedailystar.net/business/news/half-bangladeshis-still-offline-despite-rapid-digital-expansion-4062451) **[listed]** |
| BBS survey — 66% own a mobile phone | Device ownership baseline | [dhakatribune.com](https://www.dhakatribune.com/business/420730/bbs-survey-66%25-of-population-own-a-mobile-phone) **[listed]** |
| BBS survey — 57%+ of households online | Household connectivity | [dhakatribune.com](https://www.dhakatribune.com/bangladesh/415972/bbs-survey-over-57%25-of-bangladeshi-households-now) **[listed]** |

---

## 12. Tax & regulatory (Bangladesh)

> ⚠️ **Not legal or tax advice.** Confirm everything with a Bangladeshi chartered accountant (`08 §7`).

| Resource | Use | Link |
|---|---|---|
| Bangladesh VAT guide 2026 — rates, registration, filing | Starting point for VAT on a digital subscription. Standard rate **15%** | [trykintsugi.com](https://trykintsugi.com/sales-tax-guides/apac/bangladesh) **[listed]** |
| SaaS sales tax — Bangladesh | Cross-check | [payproglobal.com](https://payproglobal.com/saas-sales-tax/bangladesh/) **[listed]** |
| **NBR (National Board of Revenue)** | The authority on VAT registration, service codes and returns | [nbr.gov.bd](https://nbr.gov.bd/) **[from memory — verify]** |
| **RJSC** (company registration) | Private limited company formation — needed for merchant accounts (`08 §7`) | [roc.gov.bd](https://www.roc.gov.bd/) **[from memory — verify]** |

---

## 13. Tech stack references

| Resource | Use | Key facts found | Link |
|---|---|---|---|
| **Expo SDK 58 changelog** ⭐ | **Our mobile baseline** (`05 §3.1`) | Released **2026-10-15**. **React Native 0.88** (rolls up 0.87 + the 0.88 RC). Built for **iOS 27**, UIKit scene-based lifecycle, iPhone Duo support. **Expo Router: data loaders, SSR and middleware are now STABLE** (no experimental flags); native tabs and toolbars stable; **navigation core reworked and some APIs moved or removed — read the migration guide**; projects default to server output; async web routes on by default. **`expo-widgets` now has an Android implementation** (own JS bundle on a dedicated Hermes runtime, interactions, Material Colors, `cornerRadius`) — this is why our home-screen widget ships on both platforms. Expo Modules 2.0 beta (plain Swift/Kotlin classes with annotations, faster calls). Prebuilt `expo-modules-core` for Android; experimental Rust transformer for faster cold bundling; new default fingerprint preset. Also new: `expo-app-intents` (alpha), `@expo/agent-cli` (experimental), `expo-hinge`, a new Expo CLI tunnel, and a **PostHog integration**. ⚠️ Expo Go for SDK 58 was still a few weeks out at publication — use a **development build** | [expo.dev/changelog/sdk-58](https://expo.dev/changelog/sdk-58) **[fetched]** |
| Expo SDK 55 changelog (historical — the package-versioning change) | Background: why `expo-*` packages now share the SDK major (`^58.0.0`), and the origin of Hermes bytecode diffing | Released 2026-02-25, RN 0.83 + React 19.2. **Legacy Architecture removed** (SDK 54 was the last to include it; `newArchEnabled` gone from app.json). Hermes bytecode diffing for EAS Update (~**75%** smaller downloads; default from SDK 56). `expo-widgets` introduced (iOS only at that point). **expo-blur stable on Android** (RenderNode, API 31+, needs `BlurTargetView`). SQLite Inspector DevTools. ⚠️ Hermes v1 opt-in had known memory/startup regressions | [expo.dev/changelog/sdk-55](https://expo.dev/changelog/sdk-55) **[fetched]** |
| Expo — New Architecture guide | Migration and constraints | — | [docs.expo.dev/guides/new-architecture](https://docs.expo.dev/guides/new-architecture.md) **[listed]** |
| Expo — upgrading to SDK 55 | Upgrade path | — | [expo.dev/blog/upgrading-to-sdk-55](https://expo.dev/blog/upgrading-to-sdk-55.md) **[listed]** |
| What's new in Expo SDK 55 (summary) | Second opinion on the changelog | — | [medium](https://medium.com/@onix_react/whats-new-in-expo-sdk-55-6eac1553cee8) **[listed]** |
| React Native Skia | The Forest renderer (`03 §7.7`) | — | [shopify.github.io/react-native-skia](https://shopify.github.io/react-native-skia/) **[from memory — verify]** |
| Reanimated | All animation (`04 §5`) | — | [docs.swmansion.com/react-native-reanimated](https://docs.swmansion.com/react-native-reanimated/) **[from memory — verify]** |
| Drizzle ORM | DB layer (`06`) | — | [orm.drizzle.team](https://orm.drizzle.team/) **[from memory — verify]** |
| NestJS | API framework (`05 §4`) | — | [docs.nestjs.com](https://docs.nestjs.com/) **[from memory — verify]** |
| satori + resvg-js | Share-card rendering (`04 §9`) | — | [github.com/vercel/satori](https://github.com/vercel/satori) **[from memory — verify]** |
| FlashList | All long lists (`04 §7.2`) | — | [shopify.github.io/flash-list](https://shopify.github.io/flash-list/) **[from memory — verify]** |

### 13.1 npm package versions & licences — **verified 2026-11-04** against registry.npmjs.org

Every package below was confirmed to exist, at the version and licence shown. Re-run
`tools/check-deps.ts` before each phase.

| Package | Latest | Licence | Note |
|---|---|---|---|
| `expo` | **58.0.23** | MIT | = **SDK 58**; `expo-*` packages share the SDK major |
| `expo-router` | 58.0.30 | MIT | |
| `expo-sqlite` | 58.0.15 | MIT | offline store (`05 §8`) |
| `expo-blur` | 58.0.5 | MIT | the `material` elevation level (`04 §6.3`) |
| `expo-audio` | 58.0.11 | MIT | playback + speech recording |
| `react-native` | 0.88.1 | MIT | |
| `react-native-reanimated` | **4.7.1** | MIT | Reanimated 4 — all animation (`04 §5`) |
| `@shopify/react-native-skia` | 2.14.0 | MIT | the Forest canvas (`03 §7.7`) |
| `@shopify/flash-list` | 2.3.3 | MIT | all long lists |
| `ts-fsrs` | **6.0.0** | MIT | the SRS scheduler (`07 §2`) — note: **major 6**, not 5; check its API against `07 §2.1` before coding |
| `drizzle-orm` | 0.45.4 | Apache-2.0 | |
| `drizzle-kit` | 0.31.11 | MIT | migrations |
| `@nestjs/core` | 12.3.3 | MIT | |
| `@nestjs/platform-fastify` | 12.3.3 | MIT | |
| `zod` | **4.6.7** | MIT | `packages/schemas` — **Zod 4**, API differs from v3 |
| `bullmq` | 6.6.0 | MIT | queues |
| `ioredis` | 6.0.0 | MIT | |
| `satori` | 0.63.2 | **MPL-2.0** | share-card rendering. ⚠️ MPL is file-level copyleft — fine to use as a dependency, but **do not vendor or modify its source** without understanding the obligation |
| `@resvg/resvg-js` | 2.6.2 | **MPL-2.0** | same caveat |
| `posthog-node` | 5.61.2 | MIT | |
| `@sentry/node` | 11.10.0 | MIT | |
| `vitest` | **5.1.0** | MIT | |
| `fast-check` | 4.10.2 | MIT | property-based tests (`11 §8.2`) |
| `@tanstack/react-query` | 5.106.0 | MIT | server state everywhere; `refetchInterval` is the entire tournament "realtime" layer (`05 §15`) |
| `react-native-sse` | 1.2.1 | MIT | ⚠️ **not used** — listed because it is the only SSE option for RN, and its low version / thin maintenance is part of why D14 chose polling |
| `@fontsource/hind-siliguri` | 5.3.0 | **OFL-1.1** | |
| `@fontsource/baloo-da-2` | 5.3.0 | **OFL-1.1** | |
| `@fontsource-variable/noto-serif-bengali` | 5.3.0 | **OFL-1.1** | |

---

## 14. Typography

| Font | Script | Use | Licence | Link |
|---|---|---|---|---|
| **Baloo 2** | Latin | Display | OFL | [fonts.google.com/specimen/Baloo+2](https://fonts.google.com/specimen/Baloo+2) **[from memory — verify]** |
| **Baloo Da 2** ⭐ | Bangla | Display — **same superfamily as Baloo 2**, designed together, which is why this pairing works | OFL | [openfonts/baloo-da_bengali](https://www.skypack.dev/view/@openfonts/baloo-da_bengali) **[listed]** · [fontsource baloo-da-2](https://cdnjs.com/libraries/fontsource-baloo-da-2) **[listed]** |
| **Inter** | Latin | UI / body | OFL | [rsms.me/inter](https://rsms.me/inter/) **[from memory — verify]** |
| **Hind Siliguri** ⭐ | Bangla | UI / body — the clearest Bangla UI face at small sizes | OFL | [fonts.adobe.com/fonts/hind-siliguri](https://fonts.adobe.com/fonts/hind-siliguri) **[listed]** · [fontsource](https://cdnjs.com/libraries/fontsource-hind-siliguri) **[listed]** · [fontsinuse](https://fontsinuse.com/typefaces/183084/hind-siliguri) **[listed]** |
| **Noto Serif Bengali** | Bangla | Reading passages, stories, certificates | OFL | [fontsource variable](https://www.jsdelivr.com/package/npm/@fontsource-variable/noto-serif-bengali) **[listed]** · [fonts.maateen.me](https://fonts.maateen.me/noto-serif-bengali/) **[listed]** |
| Noto Sans Bengali / Bengali UI | Bangla | Fallback; the **UI** variant has tighter vertical metrics for interface use | OFL | [fontsource about](https://fontsource.org/fonts/noto-sans-bengali/about) **[listed]** · [Figma: Noto Sans Bengali UI](https://www.figma.com/fonts/noto-sans-bengali-ui/) **[listed]** |
| **Source Serif 4** | Latin | Reading passages | OFL | [github.com/adobe-fonts/source-serif](https://github.com/adobe-fonts/source-serif) **[from memory — verify]** |
| **Charis SIL** | IPA | Phonetic transcriptions — **full IPA coverage with correct diacritic positioning**, which Inter lacks | OFL | [software.sil.org/charis](https://software.sil.org/charis/) **[from memory — verify]** |
| JetBrains Mono | Latin | Admin / code | OFL | [jetbrains.com/lp/mono](https://www.jetbrains.com/lp/mono/) **[from memory — verify]** |

Bangla font testing resources: [fonts.maateen.me](https://fonts.maateen.me/) **[listed]** ·
[Hind Siliguri build repo](https://git.bdeshi.space/bdeshi/Hind-Siliguri) **[listed]**

---

## 15. Certificates & credentials

| Resource | Use | Link |
|---|---|---|
| **Open Badges 3.0 / W3C Verifiable Credentials** | Our certificate assertion format (`02 §9.3`), so certificates import into LinkedIn and badge wallets | [1EdTech Open Badges](https://www.1edtech.org/standards/open-badges) **[from memory — verify]** |
| Certo — open-source Open Badges 3.0 issuing platform | Reference implementation to read before building ours | [zeli.app writeup](https://zeli.app/story/49207793) **[listed]** · [github: schroedinger-hat/certo](https://awesome.ecosyste.ms/projects/github.com%2Fschroedinger-hat%2Fcerto) **[listed]** |
| openbadgeslib (Python) | Signing/verification reference | [pypi](https://pypi.org/project/openbadgeslib/4.6.2/) **[listed]** |
| CredTrail | Another issuing reference | [GitHub](https://github.com/LongsightGroup/CredTrail) **[listed]** |

---

## 16. Competitive & inspiration reference

> Use for **UX study only.** Never copy assets, item banks, course structure, or copy. (`02 §6.1`, `09 §9`)

| Product | Study it for |
|---|---|
| **Duolingo** | Gamification craft: the path, streak UI, league design, lesson-end reward beat, notification copy voice, paywall timing |
| **Duolingo's own product blog** | How they reason about retention mechanics in public — [blog.duolingo.com](https://blog.duolingo.com/) |
| **Anki / AnkiDroid** | SRS power-user features worth selectively borrowing: card suspension, leech handling, deck options |
| **Memrise** | Mnemonics as a social/UGC feature (our v2 contributor portal question, `09 §11` NQ4) |
| **Cake / Hello English / Zero English** | L1-support UX patterns for South/Southeast Asian learners; Hello English has Bangla support worth studying |
| **Elsa Speak** | Pronunciation-scoring UX — the closest comparable to our Pronunciation Clinic |
| **LanGeek (bn)** | Bangla–English vocabulary coverage and gloss style |
| **Khan Academy Bangla / 10 Minute School** | BD-market education UX, pricing expectations, and tone for a Bangladeshi audience |

---

## 17. What still needs verifying before Phase 3

A short, actionable list — these are the facts in this plan with real money or legal consequence attached.

| # | To verify | Why it matters | Owner |
|---|---|---|---|
| V1 | Apple's and Google's **own current docs** on 2026 commission and external-payment rules for the **Bangladesh storefront** | `08 §5` drives the whole price architecture | Founder |
| V2 | SSLCOMMERZ / ShurjoPay **written fee schedule and settlement terms** | Unit economics (`08 §8`) | Founder |
| V3 | Whether **bKash tokenised agreement-based auto-debit** actually works for our merchant category | Determines whether MFS subscriptions can auto-renew at all (`08 §4.3`) | Founder |
| V4 | **NGSL ShareAlike** interpretation — our derived list published CC BY-SA, our own content separate | The only licensing question with real exposure (`09 §9`) | Lawyer |
| V5 | **BD VAT** registration threshold, service code for e-learning, filing cadence | Compliance and pricing (`08 §7`) | Chartered accountant |
| V6 | **IELTS trademark** safe-harbour language for marketing and in-app copy | Avoid a cease-and-desist on the monetisation workhorse | Lawyer |
| V7 | **Azure Pronunciation Assessment pricing** at our projected volume, and p95 latency from Dhaka | The dominant variable cost (`08 §8.1`) | Engineer |
| V8 | **Azure bn-BD TTS** voice quality for the audio-only learner path | P4 persona viability (`01 §10` PQ3) | Founder |
| V9 | CMUdict, LanguageTool, Common Voice, Project Gutenberg, Simple Wikipedia: confirm exact licences and URLs | Several entries above are **[from memory — verify]** | Engineer |
| V10 | Expo SDK 56/57 timing and the Hermes v1 regression status | Mobile upgrade planning (`05 §3.1`) | Engineer |
