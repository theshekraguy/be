import { hash, verify } from '@node-rs/argon2';

/**
 * Password hashing — `05 §7.1`: Argon2id.
 *
 * The library's defaults are Argon2id at m=19 MiB, t=2, p=1, which is OWASP's
 * recommended floor for the algorithm, so they are used as-is rather than restated
 * here where they could drift from the library.
 */
export async function hashPassword(password: string): Promise<string> {
  return hash(password);
}

/**
 * A hash of a password nobody has, computed once. Login verifies against it when the
 * email is unknown, so "no such account" and "wrong password" take the same time and
 * the response time does not reveal which emails are registered (`05 §7.3`).
 */
let dummy: Promise<string> | null = null;

export async function verifyPassword(stored: string | null, password: string): Promise<boolean> {
  if (stored === null) {
    dummy ??= hash('boro-eilish timing-equaliser, never a real password');
    await verify(await dummy, password).catch(() => false);
    return false;
  }
  try {
    return await verify(stored, password);
  } catch {
    // A malformed stored hash is a data fault, not a reason to let anyone in.
    return false;
  }
}
