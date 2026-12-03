import type { Clock } from '@boro/learning-engine';
import { loadUnitPack, type Database } from '@boro/db';
import { LessonPackManifest, Uuid } from '@boro/schemas';
import { ZodError } from 'zod';
import { AppError, NotFoundError } from '../../common/errors/app-error.js';
import { parseOwnResponse } from '../learn/learn.service.js';
import { buildPack, type BuiltPack } from './pack.js';

/**
 * How long a manifest's `url` is offered for. Nothing is pre-signed in MVP (P96): the
 * device sends its learner token, so this only tells it when to ask for a fresh
 * manifest rather than trust an old one. One hour covers a slow download on 2G.
 */
export const PACK_URL_TTL_MS = 60 * 60 * 1000;

/**
 * Lesson packs — ring 2. `05 §8.4`, I2, `24 §5` P96. A unit's live lessons, each at its
 * newest published snapshot (AQ24), as one download the device verifies by SHA-256.
 * No table: the pack is rebuilt from `lesson_versions` on every request, and its id is
 * derived from its content, so a stale id simply no longer matches.
 */
export class PackService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {}

  /** `GET /v1/learn/units/{unitId}/pack`. `baseUrl` is the API origin the request used. */
  async manifest(unitId: string, baseUrl: string): Promise<LessonPackManifest> {
    const pack = await this.build(unitId);
    return parseOwnResponse(LessonPackManifest, {
      packId: pack.packId,
      unitId,
      version: pack.version,
      lessonIds: pack.lessonIds,
      sizeBytes: pack.sizeBytes,
      sha256: pack.sha256,
      // Audio is a later task (T-031b+); the pack is text only for now.
      audioAssetCount: 0,
      url: `${baseUrl}/v1/learn/units/${unitId}/packs/${pack.packId}`,
      expiresAt: new Date(this.clock.now() + PACK_URL_TTL_MS).toISOString(),
    });
  }

  /** `GET /v1/learn/units/{unitId}/packs/{packId}` — only while it is today's content. */
  async body(unitId: string, packId: string): Promise<BuiltPack> {
    const pack = await this.build(unitId);
    if (pack.packId !== packId) {
      throw new NotFoundError('CONTENT_PACK_NOT_FOUND', { meta: { unitId, packId } });
    }
    return pack;
  }

  private async build(unitId: string): Promise<BuiltPack> {
    // A malformed id is a pack that does not exist, not a database error.
    const rows = Uuid.safeParse(unitId).success ? await loadUnitPack(this.db, unitId) : null;
    const pack = rows === null ? null : buildOwnPack(rows);
    if (pack === null) throw new NotFoundError('CONTENT_PACK_NOT_FOUND', { meta: { unitId } });
    return pack;
  }
}

/** A snapshot that does not parse is OUR content bug: a 500, never the caller's 422. */
function buildOwnPack(rows: Parameters<typeof buildPack>[0]): BuiltPack | null {
  try {
    return buildPack(rows);
  } catch (err: unknown) {
    if (err instanceof ZodError) {
      throw new AppError('INTERNAL', {
        detail: 'A published lesson snapshot does not match the pack contract',
        meta: {
          unitId: rows.unitId,
          issues: err.issues.map((i) => `${i.path.join('.')}: ${i.code}`),
        },
        cause: err,
      });
    }
    throw err;
  }
}
