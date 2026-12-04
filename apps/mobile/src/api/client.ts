/**
 * The API client — ring 3.
 *
 * Deliberately small: `packages/api-client` (`05 §2`) is a later task. What it does
 * carry is the things every call must get right, so they are not re-invented per
 * screen:
 *
 * - the learner's access token, refreshed once and retried on a 401 (`05 §7.2`);
 * - an `Idempotency-Key` on every mutation (`05 §4.3`);
 * - `problem+json` parsed into a typed error with a machine `code`, never prose (I1);
 * - a timeout, because a learner on 3G with no timeout sees a screen that never
 *   resolves and no way to retry.
 */
import { randomUUID } from 'expo-crypto';
import {
  Entitlements,
  AchievementsResponse,
  AuthResponse,
  ClaimChestResponse,
  CompleteSessionResponse,
  CreateSessionResponse,
  DailyQuestsResponse,
  Explanation,
  ExportBundle,
  ForestResponse,
  GradeCardResponse,
  JournalResponse,
  LessonPackManifest,
  MistakeAnswerResponse,
  MistakeListResponse,
  MistakeRetryResponse,
  PathResponse,
  PlacementAnswerResponse,
  PlacementStartResponse,
  Problem,
  ProgressResponse,
  ReportResponse,
  ReviewQueueResponse,
  SessionUser,
  SubmitAnswerResponse,
  SyncBatchResponse,
  TokenPair,
  UserSettings,
  VocabDeckResponse,
  VocabPacksResponse,
  CaptureMyWordResponse,
  Note,
  NoteFolderListResponse,
  NoteListResponse,
  MyWordListResponse,
  MyWordLookupResponse,
  MyWordsDeckResponse,
  RemoveMyWordResponse,
  VocabPackWordsResponse,
  type CaptureMyWordRequest,
  type ClaimChestRequest,
  type CompleteSessionRequest,
  type CreateSessionRequest,
  type DeletionRequest,
  type GradeCardRequest,
  type GuestStartRequest,
  type OnboardingRequest,
  type UpdateSettingsRequest,
  type PlacementAnswerRequest,
  type RefreshRequest,
  type ReportPeriod,
  type SubmitAnswerRequest,
  type SyncBatchRequest,
} from '@boro/schemas';
import { deleteAlreadyGone } from '../account/state';
import { ApiError, isAuthRejection } from './errors';
import { buildLearnerRequest, pathOf, type HttpMethod } from './request';
import type { AuthTransport } from '../auth/session';

export { ApiError };

/** Where the learner's token comes from. `src/auth/session.ts` implements it. */
export interface AccessTokenSource {
  accessToken(): Promise<string>;
  invalidate(): void;
}

export interface ApiConfig {
  readonly baseUrl: string;
  readonly auth: AccessTokenSource;
  readonly timeoutMs?: number;
}

interface Call<T> {
  readonly path: string;
  /** Absent means POST. GET and DELETE send no JSON body and no content-type. */
  readonly method?: HttpMethod;
  readonly body?: unknown;
  readonly parse: (value: unknown) => T;
  readonly idempotencyKey?: string;
  readonly accessToken?: string;
  /**
   * Hand `parse` the body as text instead of parsed JSON — for a lesson pack, whose
   * exact bytes are what its SHA-256 covers (P96).
   */
  readonly asText?: boolean;
}

async function send<T>(baseUrl: string, timeoutMs: number, call: Call<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const built = buildLearnerRequest(call);

  let res: Response;
  try {
    res = await fetch(`${baseUrl}${call.path}`, {
      method: built.method,
      headers: built.headers,
      ...(built.body !== undefined ? { body: built.body } : {}),
      signal: controller.signal,
    });
  } catch (err: unknown) {
    throw new ApiError(
      err instanceof Error && err.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK',
      0,
    );
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const problem = Problem.safeParse(await res.json().catch(() => null));
    // The code is the contract; the client localises it (I1). Any prose in the body
    // is developer-facing and must never be shown.
    throw new ApiError(problem.success ? problem.data.code : 'INTERNAL', res.status);
  }

  if (call.asText === true) return call.parse(await res.text());
  return call.parse(await res.json().catch(() => null));
}

/**
 * A call as the learner. A 401 means the access token died early — revoked by a
 * logout elsewhere, or a `token_version` bump — so refresh once and retry once.
 * The retry carries the SAME idempotency key: if the first attempt did land, the
 * server replays it rather than grading twice.
 */
async function asLearner<T>(cfg: ApiConfig, call: Omit<Call<T>, 'accessToken'>): Promise<T> {
  const timeoutMs = cfg.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  // Outside the try: a 401 from the session itself means "signed out", and retrying
  // that would only ask the session the same question again.
  const accessToken = await cfg.auth.accessToken();
  try {
    return await send(cfg.baseUrl, timeoutMs, { ...call, accessToken });
  } catch (err: unknown) {
    if (!isAuthRejection(err)) throw err;
    cfg.auth.invalidate();
    return send(cfg.baseUrl, timeoutMs, { ...call, accessToken: await cfg.auth.accessToken() });
  }
}

/** The unauthenticated auth calls the session manager needs. */
export function authTransport(baseUrl: string, timeoutMs = DEFAULT_TIMEOUT_MS): AuthTransport {
  return {
    startGuest: (body: GuestStartRequest) =>
      send(baseUrl, timeoutMs, {
        path: '/v1/auth/guest',
        body,
        parse: (v) => AuthResponse.parse(v),
      }),
    refresh: (body: RefreshRequest) =>
      send(baseUrl, timeoutMs, {
        path: '/v1/auth/refresh',
        body,
        parse: (v) => TokenPair.parse(v),
      }),
  };
}

/** `GET /v1/review/queue`. `limit` is omitted to take the server's default cap. */
export function getReviewQueue(cfg: ApiConfig, limit?: number): Promise<ReviewQueueResponse> {
  const path =
    limit === undefined
      ? '/v1/review/queue'
      : `/v1/review/queue?${new URLSearchParams({ limit: String(limit) }).toString()}`;
  return asLearner(cfg, {
    method: 'GET',
    path,
    parse: (value) => ReviewQueueResponse.parse(value),
  });
}

/**
 * `GET /v1/learn/path`. Units and lessons in teaching order, with each node's
 * state. A read: the screen refetches on focus and writes nothing, so it has
 * no outbox entry (I2).
 */
export function getPath(cfg: ApiConfig): Promise<PathResponse> {
  return asLearner(cfg, {
    method: 'GET',
    path: '/v1/learn/path',
    parse: (value) => PathResponse.parse(value),
  });
}

/** `GET /v1/learn/units/{unitId}/pack` — the unit's offline pack manifest (P96). */
export function getUnitPackManifest(cfg: ApiConfig, unitId: string): Promise<LessonPackManifest> {
  return asLearner(cfg, {
    method: 'GET',
    path: `/v1/learn/units/${encodeURIComponent(unitId)}/pack`,
    parse: (value) => LessonPackManifest.parse(value),
  });
}

/**
 * The pack body a manifest points at, as text: its SHA-256 is checked over exactly
 * these bytes (`offline/packSync.ts`). Only the URL's path is used, against this
 * app's own API base, so a host the API saw behind a proxy cannot redirect it.
 */
export function getPackBody(cfg: ApiConfig, url: string): Promise<string> {
  return asLearner(cfg, {
    method: 'GET',
    path: pathOf(url),
    asText: true,
    parse: (value) => {
      if (typeof value !== 'string') throw new ApiError('INTERNAL', 0);
      return value;
    },
  });
}

/** `GET /v1/me/progress`. The offset is the learner's, the same one review sends. */
export function getProgress(cfg: ApiConfig, tzOffsetMinutes: number): Promise<ProgressResponse> {
  const path = `/v1/me/progress?${new URLSearchParams({
    tzOffsetMinutes: String(tzOffsetMinutes),
  }).toString()}`;
  return asLearner(cfg, {
    method: 'GET',
    path,
    parse: (value) => ProgressResponse.parse(value),
  });
}

/**
 * `GET /v1/me/report`. Read-only (AQ27): nothing is awarded, so there is no
 * idempotency key and no outbox entry. The offset is the learner's, the same
 * one progress sends.
 */
export function getReport(
  cfg: ApiConfig,
  period: ReportPeriod,
  tzOffsetMinutes: number,
): Promise<ReportResponse> {
  const path = `/v1/me/report?${new URLSearchParams({
    period,
    tzOffsetMinutes: String(tzOffsetMinutes),
  }).toString()}`;
  return asLearner(cfg, {
    method: 'GET',
    path,
    parse: (value) => ReportResponse.parse(value),
  });
}

/** `GET /v1/achievements`. Every live achievement, unlocked or not. */
export function getAchievements(cfg: ApiConfig): Promise<AchievementsResponse> {
  return asLearner(cfg, {
    method: 'GET',
    path: '/v1/achievements',
    parse: (value) => AchievementsResponse.parse(value),
  });
}

/** `GET /v1/forest`. Home and the forest list share this read. */
export function getForest(cfg: ApiConfig): Promise<ForestResponse> {
  return asLearner(cfg, {
    method: 'GET',
    path: '/v1/forest',
    parse: (value) => ForestResponse.parse(value),
  });
}

/** `GET /v1/vocab/packs`. Every live pack with this learner's progress counts. */
export function getVocabPacks(cfg: ApiConfig): Promise<VocabPacksResponse> {
  return asLearner(cfg, {
    method: 'GET',
    path: '/v1/vocab/packs',
    parse: (value) => VocabPacksResponse.parse(value),
  });
}

/**
 * `GET /v1/vocab/packs/{slug}/words`. The cursor is the previous page's
 * `nextCursor`; the first page omits it.
 */
export function getVocabPackWords(
  cfg: ApiConfig,
  slug: string,
  cursor?: string,
): Promise<VocabPackWordsResponse> {
  const path =
    cursor === undefined
      ? `/v1/vocab/packs/${encodeURIComponent(slug)}/words`
      : `/v1/vocab/packs/${encodeURIComponent(slug)}/words?${new URLSearchParams({ cursor }).toString()}`;
  return asLearner(cfg, {
    method: 'GET',
    path,
    parse: (value) => VocabPackWordsResponse.parse(value),
  });
}

/**
 * `GET /v1/vocab/packs/{slug}/deck` (P114). The pack's due cards, then its next
 * unstarted words. A read: answers go through `gradeCard` and `gradeNewSense`.
 */
export function getVocabDeck(cfg: ApiConfig, slug: string): Promise<VocabDeckResponse> {
  return asLearner(cfg, {
    method: 'GET',
    path: `/v1/vocab/packs/${encodeURIComponent(slug)}/deck`,
    parse: (value) => VocabDeckResponse.parse(value),
  });
}

/**
 * `PUT /v1/my-words/{captureId}` (T-046). The device names the capture, and the key is
 * the caller's, held across retries; a network failure is queued as `word.capture`
 * under the same id, so the capture lands once either way.
 */
export function captureMyWord(
  cfg: ApiConfig,
  captureId: string,
  body: CaptureMyWordRequest,
  idempotencyKey: string,
): Promise<CaptureMyWordResponse> {
  return asLearner(cfg, {
    method: 'PUT',
    path: `/v1/my-words/${encodeURIComponent(captureId)}`,
    body,
    parse: (value) => CaptureMyWordResponse.parse(value),
    idempotencyKey,
  });
}

/** `GET /v1/my-words`. Newest first; the cursor is the previous page's `nextCursor`. */
export function getMyWords(cfg: ApiConfig, cursor?: string): Promise<MyWordListResponse> {
  const path =
    cursor === undefined
      ? '/v1/my-words'
      : `/v1/my-words?${new URLSearchParams({ cursor }).toString()}`;
  return asLearner(cfg, {
    method: 'GET',
    path,
    parse: (value) => MyWordListResponse.parse(value),
  });
}

/** `DELETE /v1/my-words/{captureId}`. Online only (P122); the word's card stays. */
export function removeMyWord(
  cfg: ApiConfig,
  captureId: string,
  idempotencyKey: string,
): Promise<RemoveMyWordResponse> {
  return asLearner(cfg, {
    method: 'DELETE',
    path: `/v1/my-words/${encodeURIComponent(captureId)}`,
    parse: (value) => RemoveMyWordResponse.parse(value),
    idempotencyKey,
  });
}

/**
 * `POST /v1/my-words/lookup` — a read. The text goes in the body so a pasted sentence
 * stays out of URLs.
 */
export function lookupMyWords(cfg: ApiConfig, text: string): Promise<MyWordLookupResponse> {
  return asLearner(cfg, {
    path: '/v1/my-words/lookup',
    body: { text },
    parse: (value) => MyWordLookupResponse.parse(value),
  });
}

/** `GET /v1/my-words/deck` (P123). Answers go through `gradeCard` and `gradeNewSense`. */
export function getMyWordsDeck(cfg: ApiConfig): Promise<MyWordsDeckResponse> {
  return asLearner(cfg, {
    method: 'GET',
    path: '/v1/my-words/deck',
    parse: (value) => MyWordsDeckResponse.parse(value),
  });
}

/**
 * `GET /v1/notes` (T-047a). Newest-updated first. The Notebook reads it only to catch
 * the device up (`notebook/sync.ts`); every write goes through the outbox.
 */
export function getNotes(
  cfg: ApiConfig,
  cursor: string | undefined,
  limit: number,
): Promise<NoteListResponse> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (cursor !== undefined) params.set('cursor', cursor);
  return asLearner(cfg, {
    method: 'GET',
    path: `/v1/notes?${params.toString()}`,
    parse: (value) => NoteListResponse.parse(value),
  });
}

/** `GET /v1/notes/{id}` — one note, with its rich body. */
export function getNote(cfg: ApiConfig, id: string): Promise<Note> {
  return asLearner(cfg, {
    method: 'GET',
    path: `/v1/notes/${encodeURIComponent(id)}`,
    parse: (value) => Note.parse(value),
  });
}

/** `GET /v1/notes/folders` — every folder, by `ordinal` then age. */
export function getNoteFolders(cfg: ApiConfig): Promise<NoteFolderListResponse> {
  return asLearner(cfg, {
    method: 'GET',
    path: '/v1/notes/folders',
    parse: (value) => NoteFolderListResponse.parse(value),
  });
}

/** `GET /v1/notes/search?q=` — the learner's own notes; the first page is enough here. */
export function searchNotes(cfg: ApiConfig, q: string): Promise<NoteListResponse> {
  return asLearner(cfg, {
    method: 'GET',
    path: `/v1/notes/search?${new URLSearchParams({ q }).toString()}`,
    parse: (value) => NoteListResponse.parse(value),
  });
}

/**
 * `GET /v1/forest/trees/{id}/journal`. Newest first. The cursor is the previous
 * page's `nextCursor`; the first page omits it and takes the server's page size.
 */
export function getJournal(
  cfg: ApiConfig,
  treeId: string,
  cursor?: string,
): Promise<JournalResponse> {
  const path =
    cursor === undefined
      ? `/v1/forest/trees/${encodeURIComponent(treeId)}/journal`
      : `/v1/forest/trees/${encodeURIComponent(treeId)}/journal?${new URLSearchParams({ cursor }).toString()}`;
  return asLearner(cfg, {
    method: 'GET',
    path,
    parse: (value) => JournalResponse.parse(value),
  });
}

/** `GET /v1/quests/today`. The local day comes from the offset (`07 §9.3`). */
export function getQuestsToday(
  cfg: ApiConfig,
  tzOffsetMinutes: number,
): Promise<DailyQuestsResponse> {
  const path = `/v1/quests/today?${new URLSearchParams({
    tzOffsetMinutes: String(tzOffsetMinutes),
  }).toString()}`;
  return asLearner(cfg, {
    method: 'GET',
    path,
    parse: (value) => DailyQuestsResponse.parse(value),
  });
}

/**
 * `POST /v1/quests/chest/claim`. The key is the caller's, held with the body across
 * retries. Minting it here would make a retry look like a second claim (`05 §4.3`).
 */
export function claimChest(
  cfg: ApiConfig,
  body: ClaimChestRequest,
  idempotencyKey: string,
): Promise<ClaimChestResponse> {
  return asLearner(cfg, {
    path: '/v1/quests/chest/claim',
    body,
    parse: (value) => ClaimChestResponse.parse(value),
    idempotencyKey,
  });
}

/**
 * `GET /v1/billing/entitlements` — the only source of truth for premium (`08 §6`, I8).
 * The app reads it from day one (`20 §4`) and never decides a feature itself.
 */
export function getEntitlements(cfg: ApiConfig): Promise<Entitlements> {
  return asLearner(cfg, {
    method: 'GET',
    path: '/v1/billing/entitlements',
    parse: (value) => Entitlements.parse(value),
  });
}

/**
 * `POST /v1/review/cards/{id}/grade`. The key is the caller's, held across retries:
 * minting it here would make a retry grade the card twice (`05 §4.3`).
 */
export function gradeCard(
  cfg: ApiConfig,
  cardId: string,
  body: GradeCardRequest,
  idempotencyKey: string,
): Promise<GradeCardResponse> {
  return asLearner(cfg, {
    path: `/v1/review/cards/${encodeURIComponent(cardId)}/grade`,
    body,
    parse: (value) => GradeCardResponse.parse(value),
    idempotencyKey,
  });
}

/**
 * `POST /v1/review/senses/{senseId}/grade` (P114): a first answer to a word, which
 * creates its card on the server. Same key rule as `gradeCard`: the caller's, held
 * across retries. Online only — no outbox entry (the deck is fetched online).
 */
export function gradeNewSense(
  cfg: ApiConfig,
  senseId: string,
  body: GradeCardRequest,
  idempotencyKey: string,
): Promise<GradeCardResponse> {
  return asLearner(cfg, {
    path: `/v1/review/senses/${encodeURIComponent(senseId)}/grade`,
    body,
    parse: (value) => GradeCardResponse.parse(value),
    idempotencyKey,
  });
}

/**
 * `GET /v1/review/mistakes`. Open rows, newest first. The cursor is the previous
 * page's `nextCursor`; the first page omits it and takes the server's page size.
 */
export function getMistakes(cfg: ApiConfig, cursor?: string): Promise<MistakeListResponse> {
  const path =
    cursor === undefined
      ? '/v1/review/mistakes'
      : `/v1/review/mistakes?${new URLSearchParams({ cursor }).toString()}`;
  return asLearner(cfg, {
    method: 'GET',
    path,
    parse: (value) => MistakeListResponse.parse(value),
  });
}

/** `GET /v1/review/mistakes/retry`. Up to 10 open mistakes, oldest first (`02 §8.2`). */
export function getMistakeRetry(cfg: ApiConfig): Promise<MistakeRetryResponse> {
  return asLearner(cfg, {
    method: 'GET',
    path: '/v1/review/mistakes/retry',
    parse: (value) => MistakeRetryResponse.parse(value),
  });
}

/**
 * `POST /v1/review/mistakes/{exerciseId}/answer`. The key is the caller's, held
 * with the body across retries. Minting it here would make a retry look like a
 * second answer (`05 §4.3`). A retry awards nothing (P59); the review row must
 * still be written once.
 */
export function answerMistake(
  cfg: ApiConfig,
  exerciseId: string,
  body: SubmitAnswerRequest,
  idempotencyKey: string,
): Promise<MistakeAnswerResponse> {
  return asLearner(cfg, {
    path: `/v1/review/mistakes/${encodeURIComponent(exerciseId)}/answer`,
    body,
    parse: (value) => MistakeAnswerResponse.parse(value),
    idempotencyKey,
  });
}

export function createSession(
  cfg: ApiConfig,
  body: CreateSessionRequest,
  /**
   * Held by the CALLER across retries, with the body it was first sent with: a retry
   * must return the same session, not open another (`05 §4.3`).
   */
  idempotencyKey: string,
): Promise<CreateSessionResponse> {
  return asLearner(cfg, {
    path: '/v1/learn/lesson-sessions',
    body,
    parse: (v) => CreateSessionResponse.parse(v),
    idempotencyKey,
  });
}

/**
 * `POST /v1/learn/lesson-sessions/{id}/complete`. The key is the caller's, held
 * across retries with the body it was first sent with. Minting it here would make
 * a retry look like a second completion (`05 §4.3`).
 */
export function completeSession(
  cfg: ApiConfig,
  sessionId: string,
  body: CompleteSessionRequest,
  idempotencyKey: string,
): Promise<CompleteSessionResponse> {
  return asLearner(cfg, {
    path: `/v1/learn/lesson-sessions/${sessionId}/complete`,
    body,
    parse: (v) => CompleteSessionResponse.parse(v),
    idempotencyKey,
  });
}

/**
 * `POST /v1/sync/batch` (`05 §8.2`): the outbox's queued mutations. No key of its
 * own — every entry carries one, and the server replays each under it (AQ31).
 */
export function postSyncBatch(cfg: ApiConfig, body: SyncBatchRequest): Promise<SyncBatchResponse> {
  return asLearner(cfg, {
    path: '/v1/sync/batch',
    body,
    parse: (v) => SyncBatchResponse.parse(v),
  });
}

/** `GET /v1/me`. The signed-in learner, including whether onboarding is done. */
export function getMe(cfg: ApiConfig): Promise<SessionUser> {
  return asLearner(cfg, {
    method: 'GET',
    path: '/v1/me',
    parse: (value) => SessionUser.parse(value),
  });
}

/** `GET /v1/me/settings` (AQ26). Read once at startup for theme and lite mode. */
export function getSettings(cfg: ApiConfig): Promise<UserSettings> {
  return asLearner(cfg, {
    method: 'GET',
    path: '/v1/me/settings',
    parse: (value) => UserSettings.parse(value),
  });
}

/**
 * `PATCH /v1/me/settings`. The screen sends one field. Nothing is awarded, so
 * there is no idempotency key (AQ26) — a replay writes the same values.
 *
 * TODO(spec): a failed call is not queued (I2). The settings screen rolls the
 * cache back. Offline replay is a later task.
 */
export function patchSettings(cfg: ApiConfig, body: UpdateSettingsRequest): Promise<UserSettings> {
  return asLearner(cfg, {
    method: 'PATCH',
    path: '/v1/me/settings',
    body,
    parse: (value) => UserSettings.parse(value),
  });
}

/**
 * `POST /v1/me/onboarding`. No idempotency key: nothing is awarded, and sending
 * it again overwrites both answers (AQ18). Online-only in v0.1 — a guest start
 * already needs the network — so there is no outbox entry (I2).
 */
export function postOnboarding(cfg: ApiConfig, body: OnboardingRequest): Promise<SessionUser> {
  return asLearner(cfg, {
    path: '/v1/me/onboarding',
    body,
    parse: (value) => SessionUser.parse(value),
  });
}

/**
 * `POST /v1/assess/placement`. Starts a placement, or resumes the unfinished one.
 * No idempotency key: nothing is awarded, and calling it again returns the open
 * attempt (AQ19). Online-only in v0.1, so there is no outbox entry (I2).
 *
 * The route takes no fields. `{}` is sent so this POST still has a JSON body:
 * `content-type: application/json` with an empty body is rejected by the parser.
 */
export function startPlacement(cfg: ApiConfig): Promise<PlacementStartResponse> {
  return asLearner(cfg, {
    path: '/v1/assess/placement',
    body: {},
    parse: (value) => PlacementStartResponse.parse(value),
  });
}

/**
 * `POST /v1/assess/placement/{attemptId}/answers`. No idempotency key (AQ19).
 * A replayed answer changes nothing, so a retry after a dropped response is safe
 * and does not need an outbox entry (I2).
 */
export function answerPlacement(
  cfg: ApiConfig,
  attemptId: string,
  body: PlacementAnswerRequest,
): Promise<PlacementAnswerResponse> {
  return asLearner(cfg, {
    path: `/v1/assess/placement/${encodeURIComponent(attemptId)}/answers`,
    body,
    parse: (value) => PlacementAnswerResponse.parse(value),
  });
}

/**
 * `GET /v1/me/export`. The JSON bundle. The caller shares it; this function
 * does not log it (`05 §10` — the bundle holds the email when there is one).
 */
export function getExport(cfg: ApiConfig): Promise<ExportBundle> {
  return asLearner(cfg, {
    method: 'GET',
    path: '/v1/me/export',
    parse: (value) => ExportBundle.parse(value),
  });
}

/**
 * `POST /v1/me/delete`. Single-shot: no idempotency key. A 204 anonymises the
 * account. A 401 from this call means the token is already dead (the first
 * call killed it) and is the same outcome.
 *
 * This does not use `asLearner`. That path refreshes and retries on a 401, and
 * the refresh family was deleted in the same transaction — the retry would
 * start a guest and then delete that guest.
 */
export async function deleteAccount(cfg: ApiConfig, body: DeletionRequest): Promise<void> {
  const timeoutMs = cfg.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  // Outside the try: a 401 here is "signed out", not "this delete already landed".
  const accessToken = await cfg.auth.accessToken();
  try {
    await send(cfg.baseUrl, timeoutMs, {
      path: '/v1/me/delete',
      body,
      accessToken,
      parse: () => undefined,
    });
  } catch (err: unknown) {
    if (deleteAlreadyGone(err)) return;
    throw err;
  }
}

export function submitAnswer(
  cfg: ApiConfig,
  sessionId: string,
  body: SubmitAnswerRequest,
  /**
   * Generated by the CALLER and kept across retries. Minting it here would defeat
   * the point: a retry would carry a new key and the server would grade twice.
   */
  idempotencyKey: string,
): Promise<SubmitAnswerResponse> {
  return asLearner(cfg, {
    path: `/v1/learn/lesson-sessions/${sessionId}/answers`,
    body,
    parse: (v) => SubmitAnswerResponse.parse(v),
    idempotencyKey,
  });
}

/**
 * `GET /v1/learn/explanations/{id}` — the "বুঝিয়ে দাও" sheet (AQ28).
 * A read: no idempotency key, no outbox entry. Cached by id on the client.
 */
export function getExplanation(cfg: ApiConfig, id: string): Promise<Explanation> {
  return asLearner(cfg, {
    method: 'GET',
    path: `/v1/learn/explanations/${id}`,
    parse: (value) => Explanation.parse(value),
  });
}

export const newIdempotencyKey = (): string => randomUUID();

/** Long enough for a 3G round trip with a cold TLS handshake; short enough to retry. */
const DEFAULT_TIMEOUT_MS = 15_000;
