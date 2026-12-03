# BD-context packs — hand-listed lemmas (`13 §3`, `21 §5`)

One lemma per line; `#` starts a comment. Multi-word expressions are allowed (`per kilo`):
`03-select` keeps a lemma that is not in the frequency spine and marks it `needsDefinition`.

**Status: DRAFT — all 18 packs drafted, none read yet.** The three priority packs `21 §5` names
(Bazaar, Getting around Dhaka, Interview) were drafted by Claude from `13 §3`'s sample words on
2026-11-19; the other 15 on 2026-12-04, each at the size `13 §3` gives it. They are owned IP — no
list was copied from any source (I5) — but every list needs the founder's read before any word
reaches a learner (I6). Where a pack's scope needed a judgement call, the file says so in a comment
at the top.

Things to know when reading them:

- **The 400 cap cuts most of packs 11–17.** `03-select` reads the priority packs first, then the rest
  in number order, and stops at 400 lemmas outside the spine. With all 18 drafted, 738 distinct
  lemmas are listed, 111 are already spine words, and 227 fall past the cap — most of Cricket and
  nearly all of Wedding through Exam & admission (`select.report.json` `bd.overCap`). Reordering
  is a product decision, not a pack edit.
- **One lemma, one entry.** A lemma in two packs is kept once with both pack ids, even when the
  senses differ (`scale` in Bazaar and Hilsha, `batter` in Cricket and Street food, `meter`,
  `signal`, `operator`, `catch`). The enrichment stage has to pick the sense.
- **Acronyms are lowercased** by the parser (`PIN` → `pin`, `NID` → `nid`), so an acronym that is
  also an English word (`pin`) reaches the pipeline looking like that word.
