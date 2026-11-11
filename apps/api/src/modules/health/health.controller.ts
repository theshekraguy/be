import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { HealthResponse } from '@boro/schemas';
import type { HealthService } from './health.service.js';
import { HEALTH_SERVICE } from './health.tokens.js';

/** `20 §8`: `/v1/health` is the first endpoint and the deploy smoke test. */
@ApiTags('health')
@Controller({ path: 'health', version: '1' })
export class HealthController {
  /** A symbol token, not the class — see `health.tokens.ts` for why. */
  constructor(@Inject(HEALTH_SERVICE) private readonly health: HealthService) {}

  /**
   * Returns 200 while the process can serve traffic, even when a dependency is down.
   *
   * `degraded` rather than 503 on a database failure is deliberate: a 503 makes the
   * platform pull the instance, and with one box (`20 §5`) that turns a recoverable
   * blip into an outage. The body says what is wrong; the status says the process is
   * alive.
   */
  @Get()
  @ApiOperation({ summary: 'Liveness and dependency status' })
  @ApiOkResponse({ description: 'The process is serving traffic' })
  async check(): Promise<HealthResponse> {
    return this.health.check();
  }
}
