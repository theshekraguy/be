/**
 * Pure forest share-card model — no React.
 *
 * Builds the copy keys and the optional rank from `ForestResponse` + progress
 * rank + card language. The screen renders; this file decides what may appear
 * (`04 §9`, I10 — no PII, no journal words).
 */
import type { BnKey } from '@boro/i18n';
import type { ForestResponse } from '@boro/schemas';

export type ShareCardLanguage = 'bn' | 'en';

export type ShareCardRank = 1 | 2 | 3 | 4;
export type ShareCardPips = 1 | 2 | 3 | 4 | 5;

export interface ShareCardRankInput {
  readonly rank: ShareCardRank;
  readonly pips: ShareCardPips;
}

/**
 * Everything the card may show. Deliberately omits name, phone, email,
 * followers, journal lemmas, and any IELTS claim (`04 §9`, I10).
 */
export interface ShareCardModel {
  readonly treeCount: number;
  readonly totalMaturedWords: number;
  readonly language: ShareCardLanguage;
  readonly headlineKey: BnKey;
  readonly sublineKey: BnKey;
  readonly wordsLabelKey: BnKey;
  readonly wordmarkKey: BnKey;
  readonly domainKey: BnKey;
  readonly showInsignia: boolean;
  readonly rank: ShareCardRank | null;
  readonly pips: ShareCardPips | null;
}

export interface BuildShareCardInput {
  readonly forest: ForestResponse;
  /** From `GET /v1/me/progress` `level.rank`. Missing → omit the insignia. */
  readonly rank: ShareCardRankInput | null;
  /** Card language — default Bangla regardless of UI locale (`04 §9`). */
  readonly language: ShareCardLanguage;
}

function atLeastZero(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.trunc(value);
}

/** Zero trees → no share entry on the বন tab. */
export function canShareForest(forest: Pick<ForestResponse, 'trees'>): boolean {
  return forest.trees.length > 0;
}

/**
 * English needs a singular (`review.dueDay` / `dueDays` pattern). Bangla
 * `{{count}}টি গাছ` is fine for one.
 */
export function englishHeadlineKey(treeCount: number): BnKey {
  return treeCount === 1 ? 'forest.share.headlineEnOne' : 'forest.share.headlineEn';
}

/**
 * `null` when there are no trees — the sheet and the entry button stay hidden.
 * Headline/subline swap with the language toggle; words label follows it too.
 */
export function buildShareCardModel(input: BuildShareCardInput): ShareCardModel | null {
  if (!canShareForest(input.forest)) return null;

  const language = input.language;
  const badge = input.rank;
  const treeCount = input.forest.trees.length;
  const enHeadline = englishHeadlineKey(treeCount);

  return {
    treeCount,
    totalMaturedWords: atLeastZero(input.forest.totalMaturedWords),
    language,
    // bn default: Bangla headline + English subline; en swaps them (`04 §9`).
    headlineKey: language === 'bn' ? 'forest.share.headlineBn' : enHeadline,
    sublineKey: language === 'bn' ? enHeadline : 'forest.share.headlineBn',
    wordsLabelKey: language === 'bn' ? 'forest.share.wordsLabelBn' : 'forest.share.wordsLabelEn',
    wordmarkKey: 'forest.share.wordmark',
    domainKey: 'forest.share.domain',
    showInsignia: badge !== null,
    rank: badge?.rank ?? null,
    pips: badge?.pips ?? null,
  };
}

/** Keys a share-card model must never carry (PII / privacy / affiliation). */
export const SHARE_CARD_FORBIDDEN_KEYS = [
  'name',
  'displayName',
  'phone',
  'email',
  'follower',
  'followers',
  'followerCount',
  'journal',
  'journalWords',
  'lemma',
  'gloss',
  'ielts',
  'avatar',
  'userId',
] as const;
