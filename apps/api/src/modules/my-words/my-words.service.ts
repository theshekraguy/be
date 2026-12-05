import {
  extractCaptureTokens,
  lemmaCandidates,
  myWordState,
  normaliseCapture,
  type Clock,
} from '@boro/learning-engine';
import {
  CaptureMyWordResponse,
  IsoDateTime,
  MY_WORD_LIMITS,
  MyWordListResponse,
  MyWordLookupResponse,
  MyWordsDeckResponse,
  RemoveMyWordResponse,
  Uuid,
  type CaptureMyWordRequest,
  type CursorQuery,
  type MyWord,
  type MyWordLookupRequest,
} from '@boro/schemas';
import {
  captureMyWord,
  findCapturedAmong,
  findLiveWordsByLemmas,
  listCapturedWordIds,
  listLiveWordContent,
  listMyWords,
  listSenseCards,
  removeMyWord,
  type CaptureCursor,
  type CaptureRow,
  type Database,
  type LiveWordContentRow,
} from '@boro/db';
import { AppError, NotFoundError } from '../../common/errors/app-error.js';
import { parseOwnResponse } from '../learn/learn.service.js';
import { groupCards, studyDeck, toPackWord, withIntroExercises } from '../vocab/vocab.service.js';

/**
 * My Words (নিজের শব্দ) — ring 2. `02 §6.6`, `03 RV-4`, `20 RV-4`, T-046 (P121–P123).
 *
 * Capture runs enrichment's fast path inline: the engine normalises the text and
 * proposes spellings, the first that is one of our live words is the match, and the
 * capture is stored matched or pending. **No AI call, ever, from here** (D12; the
 * drafting vendor is CSQ6 and drafting will be a job, not a request). A pending
 * capture waits as `queued` — the content team's "most-captured unknown words".
 *
 * A captured word enters the one SRS store (I3) through the same path a pack word
 * does: `deck` serves it, and its first answer creates its card under today's
 * new-card allowance (P114, P123). Nothing here is awarded, so nothing here can be
 * double-awarded; capture and remove still take `Idempotency-Key` (`05 §4.3`) so an
 * offline replay answers like the original.
 *
 * Captures are private: another learner's capture is `MY_WORD_NOT_FOUND`, and
 * nothing here logs a learner's text.
 */
export class MyWordsService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {}

  /** `PUT /v1/my-words/{captureId}` and `word.capture`. */
  async capture(
    userId: string,
    captureId: string,
    req: CaptureMyWordRequest,
  ): Promise<CaptureMyWordResponse> {
    const normalised = normaliseCapture(req.text);
    if (normalised === null) throw new AppError('MY_WORD_INVALID');

    const candidates = lemmaCandidates(normalised);
    const found = await findLiveWordsByLemmas(this.db, candidates);
    const match = candidates.find((c) => found.has(c));

    const outcome = await captureMyWord(this.db, {
      id: captureId,
      userId,
      rawInput: req.text,
      normalised,
      source: req.source,
      // AQ39: `req.contextSentence` is accepted from an old client and dropped here.
      wordId: match === undefined ? null : (found.get(match) ?? null),
      now: new Date(this.clock.now()).toISOString(),
    });
    if (outcome.kind === 'foreign') {
      // P99's rule for a device-named id: refuse it, and say nothing about whose it is.
      throw new AppError('VALIDATION_FAILED', { detail: 'captureId cannot be used' });
    }
    const [myWord] = await this.toDtos(userId, [outcome.row]);
    return parseOwnResponse(CaptureMyWordResponse, {
      myWord,
      created: outcome.kind === 'created',
    });
  }

  async list(userId: string, q: CursorQuery): Promise<MyWordListResponse> {
    const after = q.cursor === undefined ? null : decodeCursor(q.cursor);
    const rows = await listMyWords(this.db, { userId, limit: q.limit + 1, after });
    const page = rows.slice(0, q.limit);
    const last = page[page.length - 1];
    return parseOwnResponse(MyWordListResponse, {
      data: await this.toDtos(userId, page),
      nextCursor:
        rows.length > q.limit && last !== undefined
          ? encodeCursor({ createdAt: last.createdAt, id: last.id })
          : null,
    });
  }

  /** `DELETE /v1/my-words/{captureId}`: out of My Words; the SRS card stays (I4). */
  async remove(userId: string, captureId: string): Promise<RemoveMyWordResponse> {
    if (!(await removeMyWord(this.db, userId, captureId))) {
      throw new NotFoundError('MY_WORD_NOT_FOUND');
    }
    return parseOwnResponse(RemoveMyWordResponse, { id: captureId, removed: true });
  }

  /**
   * `POST /v1/my-words/lookup` — a passage's distinct words, each with our gloss when
   * we have it, and whether the learner already has it. Serves the paste picker now
   * and tap-to-gloss in Reading Lab later (T-050). A read: nothing is stored.
   */
  async lookup(userId: string, q: MyWordLookupRequest): Promise<MyWordLookupResponse> {
    const tokens = extractCaptureTokens(q.text, MY_WORD_LIMITS.lookupTokens);
    const candidatesByToken = tokens.map((t) => lemmaCandidates(t));
    const found = await findLiveWordsByLemmas(this.db, candidatesByToken.flat());
    const wordIdByToken = candidatesByToken.map((candidates) => {
      const hit = candidates.find((c) => found.has(c));
      return hit === undefined ? null : (found.get(hit) ?? null);
    });
    const wordIds = [...new Set(wordIdByToken.filter((id): id is string => id !== null))];
    const [content, captured] = await Promise.all([
      listLiveWordContent(this.db, wordIds),
      findCapturedAmong(this.db, userId, wordIds),
    ]);
    const cardsBySense = await this.cardsFor(userId, [...content.values()]);

    return parseOwnResponse(MyWordLookupResponse, {
      data: tokens.map((text, i) => {
        const wordId = wordIdByToken[i] ?? null;
        const row = wordId === null ? undefined : content.get(wordId);
        if (row === undefined) return { text, word: null, known: false };
        const cards = row.senseIds.flatMap((id) => cardsBySense.get(id) ?? []);
        return {
          text,
          word: toPackWord(row, cards),
          known: captured.has(row.wordId) || cards.length > 0,
        };
      }),
    });
  }

  /**
   * `GET /v1/my-words/deck` — the pack deck over the learner's captured words (P123):
   * due cards first, then captured words not yet started, oldest capture first.
   * TODO(spec): the card a first answer creates keeps `source = 'curriculum'`; the
   * shared grade route does not know the word came from My Words (P123).
   */
  async deck(userId: string): Promise<MyWordsDeckResponse> {
    const wordIds = await listCapturedWordIds(this.db, userId);
    const deck = await studyDeck(this.db, this.clock, userId, wordIds, async (unstarted) => {
      const content = await listLiveWordContent(this.db, unstarted);
      return withIntroExercises(
        this.db,
        unstarted.flatMap((id) => {
          const row = content.get(id);
          return row === undefined ? [] : [row];
        }),
      );
    });
    return parseOwnResponse(MyWordsDeckResponse, {
      items: deck.items,
      dueTotal: deck.dueTotal,
      newAvailable: deck.newAvailable,
      newCardsAllowedToday: deck.newCardsAllowedToday,
      nextDueAt: deck.nextDueAt,
    });
  }

  /** Captures on the wire: our content and the learner's progress for a ready word. */
  private async toDtos(userId: string, rows: readonly CaptureRow[]): Promise<MyWord[]> {
    const wordIds = [...new Set(rows.flatMap((r) => (r.wordId === null ? [] : [r.wordId])))];
    const content = await listLiveWordContent(this.db, wordIds);
    const cardsBySense = await this.cardsFor(userId, [...content.values()]);
    return rows.map((r) => {
      const row = r.wordId === null ? undefined : content.get(r.wordId);
      const state = myWordState(r.status, row !== undefined);
      return {
        id: r.id,
        text: r.lemmaGuess,
        source: r.source as MyWord['source'],
        state,
        capturedAt: r.createdAt,
        word:
          state === 'ready' && row !== undefined
            ? toPackWord(
                row,
                row.senseIds.flatMap((id) => cardsBySense.get(id) ?? []),
              )
            : null,
      };
    });
  }

  private async cardsFor(
    userId: string,
    rows: readonly LiveWordContentRow[],
  ): Promise<Map<string, { scheduledDays: number | null }[]>> {
    const cards = await listSenseCards(
      this.db,
      userId,
      rows.flatMap((r) => r.senseIds),
    );
    return groupCards(cards);
  }
}

function encodeCursor(c: CaptureCursor): string {
  return Buffer.from(JSON.stringify(c), 'utf8').toString('base64url');
}

/** An unreadable cursor is the client's mistake, not ours: 422, never a 500. */
function decodeCursor(raw: string): CaptureCursor {
  try {
    const c = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as Record<string, unknown>;
    const at = IsoDateTime.safeParse(c['createdAt']);
    const id = Uuid.safeParse(c['id']);
    if (at.success && id.success) return { createdAt: at.data, id: id.data };
  } catch {
    // fall through
  }
  throw new AppError('VALIDATION_FAILED', { detail: 'cursor is not a My Words cursor' });
}
