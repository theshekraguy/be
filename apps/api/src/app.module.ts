import { Module, type DynamicModule } from '@nestjs/common';
import { createDb, ping, type Database } from '@boro/db';
import { HealthController } from './modules/health/health.controller.js';
import { HealthService, type DatabaseProbe } from './modules/health/health.service.js';
import { HEALTH_SERVICE } from './modules/health/health.tokens.js';
import { MemoryIdempotencyStore } from './common/interceptors/memory-idempotency.store.js';
import { IdempotencyInterceptor } from './common/interceptors/idempotency.interceptor.js';
import { APP_INTERCEPTOR } from '@nestjs/core';
import type { Env } from './config/env.js';

export const DATABASE = Symbol('BORO_DATABASE');
export const ENV = Symbol('BORO_ENV');

/**
 * The root module. Composed with `forRoot(env)` rather than reading
 * `process.env` through `@nestjs/config`, so a test constructs the whole app with an
 * explicit environment and no global state.
 */
@Module({})
export class AppModule {
  static forRoot(env: Env, version: string): DynamicModule {
    return {
      module: AppModule,
      controllers: [HealthController],
      providers: [
        { provide: ENV, useValue: env },
        {
          provide: DATABASE,
          useFactory: (): Database =>
            createDb({
              url: env.DATABASE_URL,
              max: env.DATABASE_POOL_MAX,
              ssl: env.NODE_ENV === 'production',
            }),
        },
        {
          provide: HEALTH_SERVICE,
          useFactory: (db: Database): HealthService => {
            // `SELECT 1` and nothing more: a health probe must not depend on the
            // schema being migrated, or a mid-deploy probe reports a false outage.
            // The query itself lives in `packages/db` — ring 4 does not write SQL
            // and does not import an ORM (CLAUDE.md §3.3).
            const probe: DatabaseProbe = { ping: () => ping(db) };
            return new HealthService(probe, version);
          },
          inject: [DATABASE],
        },
        MemoryIdempotencyStore,
        {
          provide: APP_INTERCEPTOR,
          useFactory: (store: MemoryIdempotencyStore): IdempotencyInterceptor =>
            new IdempotencyInterceptor(store),
          inject: [MemoryIdempotencyStore],
        },
      ],
    };
  }
}
