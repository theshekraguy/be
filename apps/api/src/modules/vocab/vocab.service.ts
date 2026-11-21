import { packProgressCounts, packWordStatus } from '@boro/learning-engine';
import {
  Cefr,
  MnemonicTechnique,
  VocabPacksResponse,
  VocabPackWordsResponse,
  type VocabPack,
  type VocabPackWordsQuery,
} from '@boro/schemas';
import {
  findLivePackBySlug,
  listLivePacks,
  listLiveSenseIdsForWords,
  listPackWords,
  listSenseCards,
  type Database,
  type PackWordCursor,
  type VocabPackRow,
} from '@boro/db';
import { AppError, NotFoundError } from '../../common/errors/app-error.js';
import { parseOwnResponse } from '../learn/learn.service.js';

/**
 * Vocabulary Lab packs — ring 2. `03 LB-3`, AQ29. Read-only: nothing is awarded.
 *
 * Status and pack progress counts come from the engine (`packWordStatus`).
 */
export class VocabService {
  constructor(private readonly db: Database) {}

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
      data: page.map((r) => {
        const wordCards = r.senseIds.flatMap((id) => cardsBySense.get(id) ?? []);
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
          status: packWordStatus(wordCards),
        };
      }),
      nextCursor:
        rows.length > q.limit && last !== undefined
          ? encodeCursor({ ordinal: last.ordinal, wordId: last.wordId })
          : null,
    });
  }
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
