<!--
CLAUDE.md §11: one concern per PR. The description states WHAT, WHY and HOW VERIFIED,
and any UI change carries a screenshot or a recording.
-->

## What

## Why

## How verified

<!--
R6: never claim a test passes, a flow works or a figure is current unless you ran it
or read the source. Write "unverified" next to anything you could not confirm — on a
solo project with no second reviewer, a confident false claim costs more than an
honest gap.
-->

## Definition of done (`22 §12`)

- [ ] Matches the written acceptance criteria, not my interpretation of them
- [ ] TS strict; no unjustified `any`; Zod at every boundary; DTOs in `packages/schemas`
- [ ] No hardcoded strings (`bn` + `en` in `packages/i18n`), colours, spacings or durations
- [ ] Idempotency key handled if it awards XP, GP, pearls, a streak day or an achievement
- [ ] Append-only respected; nothing a learner earned can decrease
- [ ] Both themes; reduced-motion and `lite` paths work
- [ ] Bangla renders correctly with the **bn line-height tokens**
- [ ] Offline path considered — does this mutation need an outbox entry?
- [ ] Tests: unit for logic, integration for endpoints, story for UI, **property tests for the engine**
- [ ] Analytics event registered and emitted
- [ ] Verified on a **physical Android phone**, not only an emulator

## Escalations

<!--
CLAUDE.md §12. An invariant or decision change · an unspecified user-visible
behaviour · a learner-experience vs revenue trade-off · anything legal or licensing ·
a new paid vendor · an expensive-to-reverse schema change · a security or privacy
concern of ANY size · the discovery that something in docs/ is wrong or out of date.

Add a row to the relevant doc's Open questions table and name it here. Do not bury it
in a code comment.
-->

None.
