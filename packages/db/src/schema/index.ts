/**
 * The Drizzle schema for `06-DATABASE.md`, all 125 tables.
 *
 * `packages/db` is ring 3 (CLAUDE.md §3.1): it talks to the outside world and is
 * replaceable. Every `SELECT … FROM` in the product lives here or in a Nest service
 * calling these definitions directly — Drizzle IS the repository, so there is no
 * repository interface per table (§3.4, the anti-ceremony rule).
 */
export * from './enums.js';
export * from './identity.js';
export * from './translations.js';
export * from './curriculum.js';
export * from './journeys.js';
export * from './assessment.js';
export * from './learning.js';
export * from './gamification.js';
export * from './social.js';
export * from './certificates.js';
export * from './billing.js';
export * from './ops.js';
export * from './partitioned.js';
