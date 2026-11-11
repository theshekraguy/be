/**
 * The database client — ring 3 (CLAUDE.md §3.1).
 *
 * One pool per process. `20 §5` runs a single API process against a single Postgres,
 * so there is no pooler in front and no read replica; the pool size is set for that
 * box, not for a cluster.
 */
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema/index.js';

export interface DbConfig {
  readonly url: string;
  /** Receives Postgres NOTICE output. Omit to drop notices. */
  readonly onNotice?: (notice: unknown) => void;
  /** `20 §5`: one small box. More connections than the box has workers just queues. */
  readonly max?: number;
  readonly idleTimeoutSeconds?: number;
  readonly connectTimeoutSeconds?: number;
  readonly ssl?: boolean;
}

export function createSql(cfg: DbConfig) {
  return postgres(cfg.url, {
    max: cfg.max ?? 10,
    idle_timeout: cfg.idleTimeoutSeconds ?? 30,
    connect_timeout: cfg.connectTimeoutSeconds ?? 10,
    ssl: cfg.ssl === true ? 'require' : undefined,
    // snake_case in the database, camelCase in TypeScript. The mapping lives ONLY in
    // the Drizzle schema (CLAUDE.md §5), so nothing else has to know about it.
    transform: undefined,
    /**
     * Postgres NOTICE output is not an application concern, but a swallowed notice
     * hides a real warning (a deprecated cast, a dropped index). Routed to the
     * caller's logger rather than to console (CLAUDE.md §5 bans console).
     */
    onnotice: cfg.onNotice,
  } as postgres.Options<Record<string, never>>);
}

export type Sql = ReturnType<typeof createSql>;
export type Database = ReturnType<typeof createDb>;

export function createDb(cfg: DbConfig) {
  return drizzle(createSql(cfg), { schema, casing: 'snake_case' });
}

/** Attaches an existing connection, for a transaction or a test container. */
export function wrapSql(sql: Sql) {
  return drizzle(sql, { schema, casing: 'snake_case' });
}

/**
 * The health probe's query. It lives here rather than in `apps/api` because ring 4
 * does not write SQL and does not import an ORM (CLAUDE.md §3.3).
 *
 * `SELECT 1` and nothing more: a liveness probe must not depend on the schema being
 * migrated, or a probe taken mid-deploy reports a false outage.
 */
export async function ping(db: Database): Promise<void> {
  await db.execute(sql`select 1`);
}
