import {
  addDays,
  localDate,
  newCardsRemaining,
  packProgressCounts,
  packWordStatus,
  pickIntroExercise,
  planVocabDeck,
  startOfLocalDayUtc,
  type Clock,
} from '@boro/learning-engine';
import {
  Cefr,
  MnemonicTechnique,
  VocabDeckResponse,
  VocabPacksResponse,
  VocabPackWordsResponse,
  type VocabPack,
  type VocabPackWord,
  type VocabPackWordsQuery,
} from '@boro/schemas';
import {
  countIntroducedBetween,
  findLivePackBySlug,
  findReviewLearner,
  listLivePacks,
  listLiveSenseIdsForWords,
  listPackWords,
  listReviewExercises,
  listSenseCards,
  type Database,
  type PackWordCursor,
  type ReviewExerciseRow,
  type VocabPackRow,
  type VocabPackWordRow,
} from '@boro/db';
import { AppError, NotFoundError, UnauthenticatedError } from '../../common/errors/app-error.js';
import { parseOwnResponse } from '../learn/learn.service.js';
import { toExercise, toSrsCard, tzOffsetMinutes } from '../review/review.service.js';
import { loadServableDue } from '../review/servable-due.js';

/**
 * Vocabulary Lab packs — ring 2. `03 LB-3`, AQ29. Every route here is a read:
 * nothing is awarded. Deck answers are graded by the review module (P114).
 *
 * Status, pack progress counts and the deck's shape come from the engine
 * (`packWordStatus`, `planVocabDeck`).
 */
export class VocabService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {}

  async packs(userId: string): Promise<VocabPacksResponse> {
    const packs = await listLivePacks(this.db);
    const allWordIds = [...new Set(packs.flatMap((p) => p.wordIds))];
    const senseByWord = await listLiveSenseIdsForWords(this.db, allWordIds);
    const allSenseIds = [...senseByWord.values()].flat();
    const cards = await listSenseCards(this.db, userId, allSenseIds);
    const cardsBySense = groupCards(cards);

    return parseOwnResponse(VocabPacksResponse, {
      data: packs.map((p) => toPackDto(p, senseByWord, cardsBySense)),
    });
  }

  async packWords(
    userId: string,
    slug: string,
    q: VocabPackWordsQuery,
  ): Promise<VocabPackWordsResponse> {
    const pack = await findLivePackBySlug(this.db, slug);
    if (pack === null) throw new NotFoundError('VOCAB_PACK_NOT_FOUND', { meta: { slug } });

    const after = q.cursor === undefined ? null : decodeCursor(q.cursor);
    const rows = await listPackWords(this.db, {
      packId: pack.id,
      limit: q.limit + 1,
      after,
    });
    const page = rows.slice(0, q.limit);

    // The envelope's counts use every word in the pack, not the page; the page's
    // senses are a subset, so one cards read serves both.
    const senseByWord = await listLiveSenseIdsForWords(this.db, pack.wordIds);
    const cards = await listSenseCards(this.db, userId, [...senseByWord.values()].flat());
    const cardsBySense = groupCards(cards);

    const last = page[page.length - 1];
    return parseOwnResponse(VocabPackWordsResponse, {
      pack: toPackDto(pack, senseByWord, cardsBySense),
      data: page.map((r) =>
        toPackWord(
          r,
          r.senseIds.flatMap((id) => cardsBySense.get(id) ?? []),
        ),
      ),
      nextCursor:
        rows.length > q.limit && last !== undefined
          ? encodeCursor({ ordinal: last.ordinal, wordId: last.wordId })
          : null,
    });
  }

  /**
   * `GET /v1/vocab/packs/{slug}/deck` (P114). The pack's due cards — the same
   * servable set the review queue uses, narrowed to this pack's senses — then its
   * unstarted words with a recognition exercise, shaped by `planVocabDeck`.
   * Nothing is written: a new word's card is created when it is answered.
   */
  async deck(userId: string, slug: string): Promise<VocabDeckResponse> {
    const pack = await findLivePackBySlug(this.db, slug);
    if (pack === null) throw new NotFoundError('VOCAB_PACK_NOT_FOUND', { meta: { slug } });

    const learner = await findReviewLearner(this.db, userId);
    if (learner === null) throw new UnauthenticatedError('UNAUTHENTICATED');
    if (learner.dailyGoalXp === null) {
      throw new AppError('INTERNAL', { detail: 'learner has no profile' });
    }

    const now = this.clock.now();
    const offset = tzOffsetMinutes(learner.timezone, now);
    const today = localDate(now, offset);

    const senseByWord = await listLiveSenseIdsForWords(this.db, pack.wordIds);
    const packSenses = new Set([...senseByWord.values()].flat());
    const [cards, servable, introducedToday] = await Promise.all([
      listSenseCards(this.db, userId, [...packSenses]),
      loadServableDue(this.db, userId, new Date(now).toISOString()),
      countIntroducedBetween(
        this.db,
        userId,
        new Date(startOfLocalDayUtc(today, offset)).toISOString(),
        new Date(startOfLocalDayUtc(addDays(today, 1), offset)).toISOString(),
      ),
    ]);
    const cardsBySense = groupCards(cards);

    const unstarted = pack.wordIds.filter((wordId) => {
      const senses = senseByWord.get(wordId) ?? [];
      return packWordStatus(senses.flatMap((id) => cardsBySense.get(id) ?? [])) === 'new';
    });
    const newWords = await this.introducible(pack.id, unstarted);

    const plan = planVocabDeck({
      due: servable
        .filter((s) => s.row.wordSenseId !== null && packSenses.has(s.row.wordSenseId))
        .map((s) => ({ ...s.due, item: s })),
      newWords,
      newAllowedToday: newCardsRemaining(learner.dailyGoalXp, introducedToday),
      now,
    });

    return parseOwnResponse(VocabDeckResponse, {
      pack: toPackDto(pack, senseByWord, cardsBySense),
      items: [
        ...plan.due.map(({ item }) => ({
          kind: 'review' as const,
          card: toSrsCard(item.row),
          exercise: toExercise(item.exercise),
          itemId: item.exercise.id,
        })),
        ...plan.newWords.map(({ word, exercise }) => ({
          kind: 'new' as const,
          word,
          exercise: toExercise(exercise),
          itemId: exercise.id,
        })),
      ],
      dueTotal: plan.dueTotal,
      newAvailable: newWords.length,
      newCardsAllowedToday: newCardsRemaining(learner.dailyGoalXp, introducedToday),
    });
  }

  /**
   * Unstarted words, in pack order, whose first live sense — the one the word list
   * shows — has a recognition exercise (`pickIntroExercise`). A word without one is
   * not offered: it is met in a lesson instead.
   */
  private async introducible(
    packId: string,
    wordIds: readonly string[],
  ): Promise<{ word: VocabPackWord; exercise: ReviewExerciseRow }[]> {
    const rows = await listPackWords(this.db, {
      packId,
      limit: Math.max(1, wordIds.length),
      after: null,
      wordIds,
    });
    const exercises = await listReviewExercises(
      this.db,
      rows.map((r) => r.senseId),
      [],
    );
    const out: { word: VocabPackWord; exercise: ReviewExerciseRow }[] = [];
    for (const row of rows) {
      const exercise = pickIntroExercise(exercises.filter((e) => e.senseId === row.senseId));
      if (exercise === null) continue;
      out.push({ word: toPackWord(row, []), exercise });
    }
    return out;
  }
}

/** One word-list row on the wire. `cards` are the learner's cards on any of its senses. */
function toPackWord(
  r: VocabPackWordRow,
  cards: readonly { readonly scheduledDays: number | null }[],
): VocabPackWord {
  // DB `cefr_level` includes `pre_A1`; the wire Cefr enum does not (AQ29 / schemas).
  const cefr = r.cefr === null ? null : (Cefr.safeParse(r.cefr).data ?? null);
  return {
    wordId: r.wordId,
    lemma: r.lemma,
    pos: r.pos,
    cefr,
    ipaGb: r.ipaGb,
    senseId: r.senseId,
    definitionEn: r.definitionEn,
    glossBn: r.glossBn,
    example: r.example,
    mnemonic:
      r.mnemonic === null
        ? null
        : {
            body: r.mnemonic.body,
            technique: MnemonicTechnique.parse(r.mnemonic.technique),
          },
    status: packWordStatus(cards),
  };
}

function groupCards(
  cards: readonly { readonly wordSenseId: string; readonly scheduledDays: number | null }[],
): Map<string, { scheduledDays: number | null }[]> {
  const map = new Map<string, { scheduledDays: number | null }[]>();
  for (const c of cards) {
    const list = map.get(c.wordSenseId) ?? [];
    list.push({ scheduledDays: c.scheduledDays });
    map.set(c.wordSenseId, list);
  }
  return map;
}

function toPackDto(
  pack: VocabPackRow,
  senseByWord: ReadonlyMap<string, readonly string[]>,
  cardsBySense: ReadonlyMap<string, readonly { readonly scheduledDays: number | null }[]>,
): VocabPack {
  const statuses = pack.wordIds.map((wordId) => {
    const senses = senseByWord.get(wordId) ?? [];
    const cards = senses.flatMap((id) => cardsBySense.get(id) ?? []);
    return packWordStatus(cards);
  });
  const counts = packProgressCounts(statuses);
  return {
    slug: pack.slug,
    packType: pack.packType,
    band: pack.band,
    icon: pack.icon,
    title: pack.title,
    wordCount: counts.wordCount,
    startedCount: counts.startedCount,
    matureCount: counts.matureCount,
    ordinal: pack.ordinal,
  };
}

function encodeCursor(c: PackWordCursor): string {
  return Buffer.from(JSON.stringify(c), 'utf8').toString('base64url');
}

/** An unreadable cursor is the client's mistake, not ours: 422, never a 500. */
function decodeCursor(raw: string): PackWordCursor {
  try {
    const c = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as Partial<PackWordCursor>;
    if (
      typeof c.ordinal === 'number' &&
      Number.isInteger(c.ordinal) &&
      typeof c.wordId === 'string'
    ) {
      return { ordinal: c.ordinal, wordId: c.wordId };
    }
  } catch {
    // fall through
  }
  throw new AppError('VALIDATION_FAILED', { detail: 'cursor is not a vocab pack words cursor' });
}
