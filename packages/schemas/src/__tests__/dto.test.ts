import { describe, expect, it } from 'vitest';
import { Explanation, ExplanationExample } from '../learn/explanation.js';
import {
  CompleteSessionResponse,
  CreateSessionRequest,
  HeartsState,
  SubmitAnswerRequest,
  SubmitAnswerResponse,
  SubmittedAnswer,
} from '../learn/session.js';
import {
  GradeCardResponse,
  Mistake,
  MistakeAnswerResponse,
  ReviewQueueQuery,
  SrsCard,
} from '../learn/review.js';
import { OutboxEntry, SyncBatchRequest } from '../learn/sync.js';
import { ForestResponse, Tree } from '../forest/forest.js';
import {
  VOCAB_PACK_TYPE_ORDER,
  VocabDeckItem,
  VocabDeckResponse,
  VocabPack,
  VocabPacksResponse,
  VocabPackWordsQuery,
  VocabPackWordsResponse,
} from '../content/vocab.js';
import { Entitlements, RankBadge } from '../gamify/progress.js';
import { AuthMethod, Email, Password, UpdateSettingsRequest, UserSettings } from '../auth/auth.js';

const UUID = '018f3a2b-7c1e-7a9d-8f4b-2c3d4e5f6a7b';
const NOW = '2026-11-10T09:00:00Z';

describe('lesson session requests', () => {
  it('requires the per-event timezone offset (CLAUDE.md §5)', () => {
    const base = { lessonId: UUID, clientStartedAt: NOW };
    expect(CreateSessionRequest.safeParse(base).success).toBe(false);
    expect(CreateSessionRequest.safeParse({ ...base, tzOffsetMinutes: 360 }).success).toBe(true);
  });

  it('defaults the mode to normal', () => {
    const r = CreateSessionRequest.parse({
      lessonId: UUID,
      clientStartedAt: NOW,
      tzOffsetMinutes: 360,
    });
    expect(r.mode).toBe('normal');
  });

  it('caps elapsedMs so a manipulated clock cannot claim an hour on one item', () => {
    // 07 §12.6: the tie-break depends on elapsed time, and the server caps it.
    const base = {
      itemId: 'i1',
      answer: { kind: 'option', optionId: 'a' },
      attemptNo: 1,
      clientTs: NOW,
      tzOffsetMinutes: 360,
    };
    expect(SubmitAnswerRequest.safeParse({ ...base, elapsedMs: 600_000 }).success).toBe(true);
    expect(SubmitAnswerRequest.safeParse({ ...base, elapsedMs: 600_001 }).success).toBe(false);
    expect(SubmitAnswerRequest.safeParse({ ...base, elapsedMs: -1 }).success).toBe(false);
  });

  it('defaults the scaffolding flags to false, since they downgrade the FSRS rating', () => {
    // 07 §2.2: usedHint or usedExplain forces HARD. Defaulting them to true would
    // quietly suppress every EASY in the product.
    const r = SubmitAnswerRequest.parse({
      itemId: 'i1',
      answer: { kind: 'skipped' },
      elapsedMs: 100,
      attemptNo: 1,
      clientTs: NOW,
      tzOffsetMinutes: 360,
    });
    expect(r.usedHint).toBe(false);
    expect(r.usedExplain).toBe(false);
  });

  it('accepts every answer shape the ten MVP types need', () => {
    const shapes = [
      { kind: 'option', optionId: 'a' },
      { kind: 'text', text: 'I went to the bazaar' },
      { kind: 'sequence', tokenIds: ['t1', 't2'] },
      { kind: 'pairs', pairs: { l1: 'r2' } },
      { kind: 'parts', parts: { g1: 'went' } },
      { kind: 'span_and_text', span: { start: 0, end: 4 }, text: 'I have' },
      { kind: 'skipped' },
    ];
    for (const s of shapes) expect(SubmittedAnswer.safeParse(s).success, s.kind).toBe(true);
  });
});

describe('Mistake.prompt', () => {
  const row = {
    id: UUID,
    exerciseId: UUID,
    skillKey: 'vocabulary' as const,
    errorPatternId: null,
    patternLabel: null,
    givenAnswer: 'Prawn',
    expectedAnswer: 'Hilsa',
    occurredAt: NOW,
    consecutiveCorrects: 0,
    resolvedAt: null,
  };

  it('accepts null and a bilingual prompt', () => {
    expect(Mistake.parse({ ...row, prompt: null }).prompt).toBeNull();
    expect(
      Mistake.parse({
        ...row,
        prompt: { bn: 'ইলিশ মাছের ইংরেজি কোনটি?', en: 'Which English word means ইলিশ?' },
      }).prompt,
    ).toEqual({ bn: 'ইলিশ মাছের ইংরেজি কোনটি?', en: 'Which English word means ইলিশ?' });
  });

  it('rejects a one-language prompt', () => {
    expect(Mistake.safeParse({ ...row, prompt: { en: 'Which one?' } }).success).toBe(false);
    expect(Mistake.safeParse({ ...row, prompt: { bn: 'কোনটি?' } }).success).toBe(false);
  });
});

describe('expectedPairs (P71)', () => {
  const answer = {
    correct: false,
    matchKind: 'wrong' as const,
    explanationId: null,
    autoOpenExplanation: false,
    hearts: { hearts: 4, max: 5 as const, nextRefillAt: null, enabled: true },
    comboMultiplier: 1,
    srsUpdate: null,
    tierShift: 0,
  };

  it('is an optional left-to-right map on every graded response, and rejects a non-string', () => {
    // Additive: a response written before the field still parses.
    expect(SubmitAnswerResponse.parse(answer).expectedPairs).toBeUndefined();
    expect(
      SubmitAnswerResponse.parse({ ...answer, expected: [], expectedPairs: { l1: 'r1' } })
        .expectedPairs,
    ).toEqual({ l1: 'r1' });

    for (const schema of [SubmitAnswerResponse, GradeCardResponse, MistakeAnswerResponse]) {
      expect(schema.shape.expectedPairs.safeParse({ l1: 'r1' }).success).toBe(true);
      expect(schema.shape.expectedPairs.safeParse(undefined).success).toBe(true);
      expect(schema.shape.expectedPairs.safeParse({ l1: 1 }).success).toBe(false);
      expect(schema.shape.expectedPairs.safeParse(['r1']).success).toBe(false);
    }
  });
});

describe('Explanation (AQ28)', () => {
  const sheet = {
    id: UUID,
    skillId: UUID,
    tier: 1 as const,
    rule: { bn: 'নিয়ম', en: 'A rule' },
    examples: [{ bn: 'উদাহরণ', en: 'An example' }],
    bdErrorWarning: null,
  };

  it('requires both languages on the rule and keeps an example to en and bn', () => {
    expect(Explanation.parse(sheet).bdErrorWarning).toBeNull();
    expect(Explanation.parse({ ...sheet, tier: 2 }).tier).toBe(2);
    expect(Explanation.safeParse({ ...sheet, rule: { en: 'A rule' } }).success).toBe(false);
    expect(Explanation.safeParse({ ...sheet, tier: 3 }).success).toBe(false);
    expect(Explanation.safeParse({ ...sheet, examples: [{ bn: '', en: 'x' }] }).success).toBe(
      false,
    );
    // `06` allows an audio id on the stored example. The read contract does not.
    expect(ExplanationExample.parse({ bn: 'ক', en: 'a', audioId: 'clip' })).toEqual({
      bn: 'ক',
      en: 'a',
    });
  });
});

describe('hearts', () => {
  it('uses null for unlimited rather than a sentinel number', () => {
    // Infinity does not survive JSON, and 999 invites an off-by-one in the UI.
    expect(
      HeartsState.safeParse({ hearts: null, max: 5, nextRefillAt: null, enabled: false }).success,
    ).toBe(true);
    expect(
      HeartsState.safeParse({ hearts: 6, max: 5, nextRefillAt: null, enabled: true }).success,
    ).toBe(false);
  });
});

describe('the review queue', () => {
  it('caps a session at 40 cards (07 §14 srs.maxReviewsPerSession)', () => {
    expect(ReviewQueueQuery.safeParse({ limit: 40 }).success).toBe(true);
    expect(ReviewQueueQuery.safeParse({ limit: 41 }).success).toBe(false);
    expect(ReviewQueueQuery.parse({}).limit).toBe(30);
  });

  it('keeps maturedAt nullable-once rather than a boolean', () => {
    // 07 §2.4: a card matures once, ever. A timestamp records WHEN, which a boolean
    // cannot, and the word journal needs that date.
    expect(SrsCard.shape.maturedAt.safeParse(null).success).toBe(true);
    expect(SrsCard.shape.maturedAt.safeParse(NOW).success).toBe(true);
  });
});

describe('the offline outbox', () => {
  const entry = {
    key: UUID,
    operation: 'review.grade',
    clientTs: NOW,
    tzOffsetMinutes: 360,
    deviceInstallId: UUID,
    payload: {},
  };

  it('requires an idempotency key on every entry (I2 + §5)', () => {
    expect(OutboxEntry.safeParse(entry).success).toBe(true);
    const { key: _key, ...withoutKey } = entry;
    expect(OutboxEntry.safeParse(withoutKey).success).toBe(false);
  });

  it('bounds a batch so a month offline cannot produce one unprocessable request', () => {
    expect(
      SyncBatchRequest.safeParse({ entries: Array.from({ length: 200 }, () => entry) }).success,
    ).toBe(true);
    expect(
      SyncBatchRequest.safeParse({ entries: Array.from({ length: 201 }, () => entry) }).success,
    ).toBe(false);
    expect(SyncBatchRequest.safeParse({ entries: [] }).success).toBe(false);
  });
});

describe('the forest', () => {
  const tree = {
    id: UUID,
    species: 'hijol',
    ordinal: 1,
    gp: 240,
    stage: 2,
    within: 0.1,
    vigour: 100,
    startedAt: NOW,
    completedAt: null,
    sealed: false,
    wordCount: 12,
  };

  it('floors vigour at 40 — the tree never dies (I4, 07 §13.3)', () => {
    expect(Tree.safeParse({ ...tree, vigour: 40 }).success).toBe(true);
    expect(Tree.safeParse({ ...tree, vigour: 39 }).success).toBe(false);
    expect(Tree.safeParse({ ...tree, vigour: 0 }).success).toBe(false);
  });

  it('refuses negative GP at the contract boundary (I4)', () => {
    expect(Tree.safeParse({ ...tree, gp: -1 }).success).toBe(false);
  });

  it('allows exactly six stages, 0..5', () => {
    expect(Tree.safeParse({ ...tree, stage: 5 }).success).toBe(true);
    expect(Tree.safeParse({ ...tree, stage: 6 }).success).toBe(false);
  });

  it('refuses a negative forest score', () => {
    expect(
      ForestResponse.safeParse({
        forestScore: -1,
        trees: [],
        activeTreeId: null,
        totalMaturedWords: 0,
      }).success,
    ).toBe(false);
  });
});

describe('the rank insignia', () => {
  it('pairs each of the four ranks with its own name key (04 §1.2.2)', () => {
    for (const [rank, nameKey] of [
      [1, 'rank.jatka'],
      [2, 'rank.kishor'],
      [3, 'rank.purno'],
      [4, 'rank.boro'],
    ] as const) {
      expect(RankBadge.safeParse({ rank, nameKey, pips: 3, pipsOf: 5 }).success, nameKey).toBe(
        true,
      );
    }
  });

  it('has no fifth rank — বড় ইলিশ is the top, and it is the app’s own name', () => {
    expect(RankBadge.safeParse({ rank: 5, nameKey: 'rank.boro', pips: 1, pipsOf: 5 }).success).toBe(
      false,
    );
  });
});

describe('entitlements', () => {
  it('parses the v0.1 free tier that clients read from day one (20 §4)', () => {
    const free = {
      tier: 'free',
      features: {
        adsFree: false,
        unlimitedHearts: false,
        speechQuotaPerDay: 20,
        writingQuotaPerDay: 2,
        addaQuotaPerDay: 2,
        ieltsMocksUnlimited: false,
        ieltsPracticePerDay: 3,
        activeJourneys: 1,
        tournamentHostPerWeek: 3,
        tournamentHostAdGrantsPerWeek: 3,
        offlinePacks: 2,
        fullHistory: false,
        vacationMode: false,
        exclusiveCosmetics: false,
        monthlyFreezes: 0,
      },
      expiresAt: null,
      source: 'none',
      graceUntil: null,
    };
    expect(Entitlements.safeParse(free).success).toBe(true);
  });

  it('requires every feature flag, so a missing one cannot read as false by accident', () => {
    expect(
      Entitlements.safeParse({
        tier: 'free',
        features: { adsFree: false },
        expiresAt: null,
        source: 'none',
        graceUntil: null,
      }).success,
    ).toBe(false);
  });
});

describe('auth', () => {
  it('offers no phone method in v0.1 (20 §3.1 — SMS costs money per message)', () => {
    expect(AuthMethod.options).toEqual(['email_password', 'google', 'guest']);
  });

  it('lowercases an email so a duplicate account cannot be made by casing', () => {
    expect(Email.parse('Learner@Example.COM')).toBe('learner@example.com');
  });

  it('asks for length rather than composition', () => {
    expect(Password.safeParse('correcthorse').success).toBe(true);
    expect(Password.safeParse('Pw1!').success).toBe(false);
  });
});

describe('session completion', () => {
  it('reports the raw GP as well as the awarded GP, so the UI can say "capped"', () => {
    expect(Object.keys(CompleteSessionResponse.shape.tree.unwrap().shape)).toContain('gpRaw');
    expect(Object.keys(CompleteSessionResponse.shape.tree.unwrap().shape)).toContain('capped');
  });

  it('breaks XP down rather than returning one opaque number', () => {
    // The learner sees why they earned what they earned; and a wrong total is
    // debuggable from the ledger (CLAUDE.md §5).
    expect(Object.keys(CompleteSessionResponse.shape.xp.shape).sort()).toEqual([
      'base',
      'combo',
      'completion',
      'firstToday',
      'legendary',
      'perfect',
      'speed',
      'total',
    ]);
  });
});

describe('settings (T-057, AQ26)', () => {
  const full = {
    locale: 'bn',
    audioVariety: 'en-GB',
    numerals: 'latin',
    dataSaver: 'on',
    audioQuality: 'standard',
    liteMode: 'auto',
    theme: 'system',
    soundEffects: true,
    haptics: true,
    dailyGoal: 'regular',
  } as const;

  it('reads the database values, and a custom goal as null', () => {
    expect(UserSettings.parse(full)).toEqual(full);
    expect(UserSettings.parse({ ...full, dailyGoal: null }).dailyGoal).toBeNull();
    expect(UserSettings.safeParse({ ...full, numerals: 'bangla' }).success).toBe(false);
  });

  it('takes any non-empty subset, and never a cleared goal', () => {
    expect(UpdateSettingsRequest.parse({ numerals: 'bengali' })).toEqual({ numerals: 'bengali' });
    expect(UpdateSettingsRequest.safeParse({}).success).toBe(false);
    expect(UpdateSettingsRequest.safeParse({ dailyGoal: null }).success).toBe(false);
    expect(UpdateSettingsRequest.safeParse({ dataSaver: 'sometimes' }).success).toBe(false);
  });
});

describe('vocabulary packs (AQ29)', () => {
  const pack = {
    slug: 'bd-bazaar',
    packType: 'bd_context',
    band: 'beginner',
    icon: null,
    title: { bn: 'বাজার', en: 'Bazaar' },
    wordCount: 3,
    startedCount: 1,
    matureCount: 0,
    ordinal: 1,
  } as const;

  it('orders pack types as the enum options', () => {
    expect([...VOCAB_PACK_TYPE_ORDER]).toEqual([
      'frequency',
      'function',
      'bd_context',
      'exam',
      'collocation',
      'phrasal',
    ]);
  });

  it('parses a packs list and caps the words page size at 50', () => {
    expect(VocabPack.parse(pack).slug).toBe('bd-bazaar');
    expect(VocabPacksResponse.parse({ data: [pack] }).data).toHaveLength(1);
    expect(VocabPackWordsQuery.parse({}).limit).toBe(30);
    expect(VocabPackWordsQuery.safeParse({ limit: 50 }).success).toBe(true);
    expect(VocabPackWordsQuery.safeParse({ limit: 51 }).success).toBe(false);
  });

  it('parses a pack words page with a nullable mnemonic', () => {
    const word = {
      wordId: UUID,
      lemma: 'bargain',
      pos: ['verb'],
      cefr: 'A2',
      ipaGb: '/ˈbɑː.ɡɪn/',
      senseId: UUID,
      definitionEn: 'To try to pay less.',
      glossBn: 'দর কষাকষি করা',
      example: 'We bargained at the bazaar.',
      mnemonic: { body: 'বার্গেইন → বাজারের দর', technique: 'sound_alike' },
      status: 'learning',
    };
    expect(
      VocabPackWordsResponse.parse({ pack, data: [word], nextCursor: null }).data[0]?.mnemonic
        ?.technique,
    ).toBe('sound_alike');
    expect(
      VocabPackWordsResponse.parse({
        pack,
        data: [{ ...word, mnemonic: null, status: 'new' }],
        nextCursor: null,
      }).data[0]?.mnemonic,
    ).toBeNull();
  });

  describe('the pack deck (P114)', () => {
    const exercise = {
      id: UUID,
      type: 'mcq_text',
      skillKey: 'vocabulary',
      prompt: { bn: 'অর্থ বেছে নাও', en: 'Choose the meaning' },
      options: [
        { id: 'a', text: 'bargain' },
        { id: 'b', text: 'borrow' },
        { id: 'c', text: 'burden' },
      ],
    };
    const word = {
      wordId: UUID,
      lemma: 'bargain',
      pos: ['verb'],
      cefr: 'A2',
      ipaGb: null,
      senseId: UUID,
      definitionEn: 'To try to pay less.',
      glossBn: 'দর কষাকষি করা',
      example: null,
      mnemonic: null,
      status: 'new',
    };
    const card = {
      id: UUID,
      wordSenseId: UUID,
      skillId: null,
      direction: 'recognition',
      state: 'review',
      stability: 4,
      difficulty: 5,
      due: NOW,
      lastReviewedAt: NOW,
      reps: 2,
      lapses: 0,
      scheduledDays: 3,
      maturedAt: null,
      suspended: false,
    };

    it('narrows an item on kind: a due card, or a new word with its intro', () => {
      const review = VocabDeckItem.parse({ kind: 'review', card, exercise, itemId: UUID });
      expect(review.kind === 'review' && review.card.id).toBe(UUID);
      const fresh = VocabDeckItem.parse({ kind: 'new', word, exercise, itemId: UUID });
      expect(fresh.kind === 'new' && fresh.word.lemma).toBe('bargain');
      expect(VocabDeckItem.safeParse({ kind: 'new', card, exercise, itemId: UUID }).success).toBe(
        false,
      );
    });

    it('parses a deck with its counts', () => {
      const deck = VocabDeckResponse.parse({
        pack,
        items: [{ kind: 'new', word, exercise, itemId: UUID }],
        dueTotal: 0,
        newAvailable: 3,
        newCardsAllowedToday: 10,
        nextDueAt: null,
      });
      expect(deck.items).toHaveLength(1);
      expect(VocabDeckResponse.safeParse({ ...deck, newCardsAllowedToday: -1 }).success).toBe(
        false,
      );
    });
  });
});
