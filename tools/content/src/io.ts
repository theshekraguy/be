import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { PARTIAL_SUFFIX } from './constants.js';

export function sha256(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

/**
 * Write `dest.partial`, then replace `dest`. A crash mid-write leaves the partial
 * name, never a half-size file under the real name — that is what makes the fetch
 * cache safe (`21 §3` rule 4, and the brief).
 */
export async function atomicWriteFile(dest: string, data: Buffer | string): Promise<void> {
  await mkdir(dirname(dest), { recursive: true });
  const partial = `${dest}${PARTIAL_SUFFIX}`;
  try {
    await writeFile(partial, data);
    await rm(dest, { force: true });
    await rename(partial, dest);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
}

export function serialiseJsonl(rows: readonly unknown[]): string {
  if (rows.length === 0) return '';
  return `${rows.map((row) => JSON.stringify(row)).join('\n')}\n`;
}

export function parseJsonl(text: string): unknown[] {
  const rows: unknown[] = [];
  for (const line of text.split('\n')) {
    if (line.length === 0) continue;
    rows.push(JSON.parse(line) as unknown);
  }
  return rows;
}

export async function readJsonlFile(path: string): Promise<unknown[]> {
  return parseJsonl(await readFile(path, 'utf8'));
}

export async function writeJsonlFile(path: string, rows: readonly unknown[]): Promise<void> {
  await atomicWriteFile(path, serialiseJsonl(rows));
}

export async function writeJsonFile(path: string, value: unknown): Promise<void> {
  await atomicWriteFile(path, `${JSON.stringify(value, null, 2)}\n`);
}

interface Parseable<T> {
  parse: (value: unknown) => T;
}

/** Every row is schema-parsed, then rebuilt in a fixed key order, then written. */
export async function writeParsedJsonl<T>(
  path: string,
  rows: readonly T[],
  schema: Parseable<T>,
  canonical: (row: T) => T,
): Promise<void> {
  const parsed = rows.map((row) => canonical(schema.parse(row)));
  await writeJsonlFile(path, parsed);
}
