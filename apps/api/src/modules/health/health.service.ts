import { Injectable, Logger } from '@nestjs/common';
import type { HealthResponse } from '@boro/schemas';

/** Ring 2 (CLAUDE.md §3.1): orchestrates, holds no product arithmetic. */
export interface DatabaseProbe {
  /** Resolves when the database answers a trivial query. */
  ping(): Promise<void>;
}

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(
    private readonly probe: DatabaseProbe,
    private readonly version: string,
    private readonly now: () => number = () => Date.now(),
    private readonly startedAt: number = Date.now(),
  ) {}

  async check(): Promise<HealthResponse> {
    const started = this.now();
    let database: HealthResponse['checks']['database'] = { status: 'ok', latencyMs: 0 };

    try {
      await this.probe.ping();
      database = { status: 'ok', latencyMs: this.now() - started };
    } catch (err: unknown) {
      // Logged, not surfaced: the message could carry a connection string.
      this.logger.error({ err }, 'database health probe failed');
      database = { status: 'error', latencyMs: null };
    }

    return {
      status: database.status === 'ok' ? 'ok' : 'degraded',
      version: this.version,
      uptime: Math.max(0, Math.round((this.now() - this.startedAt) / 1000)),
      checks: { database },
    };
  }
}
