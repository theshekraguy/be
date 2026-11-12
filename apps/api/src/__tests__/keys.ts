import { generateKeyPairSync } from 'node:crypto';

/**
 * Signing keys for tests, generated per run.
 *
 * Never a key checked into the repo: CLAUDE.md §10 bans committed secrets, and a
 * fixture PEM is a secret the moment someone copies it into a real `.env`.
 */
export function generateRsaPem(modulusLength: number): string {
  return generateKeyPairSync('rsa', { modulusLength }).privateKey.export({
    type: 'pkcs8',
    format: 'pem',
  }) as string;
}

export function generateEcPem(): string {
  return generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({
    type: 'pkcs8',
    format: 'pem',
  }) as string;
}

export const TEST_PRIVATE_KEY_PEM = generateRsaPem(2048);
