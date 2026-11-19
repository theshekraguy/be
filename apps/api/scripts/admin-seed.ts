/**
 * `20 §5.3`'s "one seeded admin row": creates (or resets) an admin account.
 *
 *   DATABASE_URL=... ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='…' \
 *     pnpm --filter @boro/api admin:seed
 *
 * The password comes from the environment only — never an argument (shell history) and
 * never a file in the repo (CLAUDE.md §10). Re-running resets the password and signs
 * the admin out everywhere. The role defaults to `owner`; `ADMIN_ROLE` picks another.
 */
import { ADMIN_ROLES, createDb, seedAdmin, type AdminRole } from '@boro/db';
import { hashPassword } from '../src/modules/auth/password.js';

const { DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
const role = (process.env['ADMIN_ROLE'] ?? 'owner') as AdminRole;

if (DATABASE_URL === undefined || ADMIN_EMAIL === undefined || ADMIN_PASSWORD === undefined) {
  throw new Error('Set DATABASE_URL, ADMIN_EMAIL and ADMIN_PASSWORD.');
}
// `05 §7.1` asks learners for 10+; an admin account guards everyone's data.
if (ADMIN_PASSWORD.length < 16) throw new Error('ADMIN_PASSWORD must be at least 16 characters.');
if (!ADMIN_ROLES.includes(role))
  throw new Error(`ADMIN_ROLE must be one of ${ADMIN_ROLES.join(', ')}.`);

const db = createDb({ url: DATABASE_URL, max: 1 });
const userId = await seedAdmin(db, {
  email: ADMIN_EMAIL.trim().toLowerCase(),
  passwordHash: await hashPassword(ADMIN_PASSWORD),
  role,
});
// The id only: never the email or the password (CLAUDE.md §10).
console.log(`admin ready: ${userId} (${role})`);
process.exit(0);
