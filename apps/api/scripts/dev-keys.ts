/**
 * Prints a fresh RS256 signing key as a `.env` line, for local development.
 *
 *   pnpm --filter @boro/api keys:dev >> apps/api/.env
 *
 * Each run makes a NEW key, which signs every learner out — fine locally, never in
 * production. A production key comes from the box's secret store, is never committed
 * and is never printed into a CI log (CLAUDE.md §10).
 */
import { generateKeyPairSync } from 'node:crypto';

const pem = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({
  type: 'pkcs8',
  format: 'pem',
}) as string;

// One line with literal `\n` escapes: what `.env` files and secret stores carry, and
// what `config/env.ts` unescapes.
console.log(`JWT_PRIVATE_KEY="${pem.trim().replace(/\n/g, '\n')}"`);
