import { Controller, Get, Header, Inject, Param, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { LessonPackManifest } from '@boro/schemas';
import { AuthGuard, CurrentLearner } from '../auth/auth.guard.js';
import type { AuthenticatedLearner } from '../auth/auth.service.js';
import type { PackService } from './pack.service.js';
import { PACK_SERVICE } from './path.tokens.js';

/**
 * Lesson packs for offline play — `05 §8.4`, I2, `24 §5` P96. The manifest is per
 * request (`no-store`); the body is immutable for its id, so it caches forever and a
 * conditional request on its SHA-256 answers 304.
 */
@ApiTags('learn')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller({ path: 'learn/units', version: '1' })
export class PackController {
  constructor(@Inject(PACK_SERVICE) private readonly packs: PackService) {}

  @Get(':unitId/pack')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: "A unit's live lessons as one verifiable download: the manifest" })
  async manifest(
    @Req() req: FastifyRequest,
    @Param('unitId') unitId: string,
  ): Promise<LessonPackManifest> {
    return this.packs.manifest(unitId, `${req.protocol}://${req.host}`);
  }

  @Get(':unitId/packs/:packId')
  @ApiOperation({ summary: 'The pack body, byte for byte what the manifest hashed' })
  async body(
    @Req() req: FastifyRequest,
    @Res() reply: FastifyReply,
    @Param('unitId') unitId: string,
    @Param('packId') packId: string,
    @CurrentLearner() learner: AuthenticatedLearner,
  ): Promise<void> {
    const pack = await this.packs.body(learner.userId, unitId, packId);
    const etag = `"${pack.sha256}"`;
    void reply.header('ETag', etag).header('Cache-Control', 'private, max-age=31536000, immutable');
    if (matches(req.headers['if-none-match'], etag)) {
      await reply.status(304).send();
      return;
    }
    // The exact bytes the hash was taken over — never re-serialised.
    await reply
      .status(200)
      .header('content-type', 'application/json; charset=utf-8')
      .send(pack.body);
  }
}

/** RFC 9110 §13.1.2: a list of entity tags, `*`, or weak tags (weak comparison). */
function matches(header: string | undefined, etag: string): boolean {
  if (header === undefined) return false;
  return header
    .split(',')
    .map((t) => t.trim().replace(/^W\//, ''))
    .some((t) => t === '*' || t === etag);
}
