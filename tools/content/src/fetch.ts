import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { REQUEST_TIMEOUT_MS } from './constants.js';
import { atomicWriteFile, sha256, writeJsonFile } from './io.js';
import { SOURCES, type Source } from './sources.js';

export interface FetchInit {
  signal: AbortSignal;
  redirect: 'follow';
}

/** Structural so tests can fake it without a real `Response`. */
export interface FetchResult {
  ok: boolean;
  status: number;
  /** Empty string when the fake (or a non-redirecting runtime) has no final URL. */
  url: string;
  arrayBuffer: () => Promise<ArrayBuffer>;
}

export type FetchLike = (url: string, init: FetchInit) => Promise<FetchResult>;

const fetchMetaSchema = z.object({
  finalUrl: z.string().min(1),
  bytes: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});
type FetchMeta = z.infer<typeof fetchMetaSchema>;

const fetchSourceReportSchema = z.object({
  id: z.string().min(1),
  file: z.string().min(1),
  url: z.string().min(1),
  finalUrl: z.string().min(1),
  bytes: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});
export type FetchSourceReport = z.infer<typeof fetchSourceReportSchema>;

const fetchReportSchema = z.object({
  sources: z.array(fetchSourceReportSchema),
});
export type FetchReport = z.infer<typeof fetchReportSchema>;

export interface FetchAllOptions {
  rawDir: string;
  reportPath: string;
  sources?: readonly Source[];
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  log?: (message: string) => void;
}

/**
 * Download each source once. A second run prints `cached` and does not call the
 * network. The file and a sidecar meta (final URL, bytes, sha256) are both
 * required: a file without meta is an interrupted run and is fetched again.
 * The body is written to `*.partial` and renamed, so a half download never
 * looks cached.
 */
export async function fetchAll(options: FetchAllOptions): Promise<FetchReport> {
  const sources = options.sources ?? SOURCES;
  const fetchImpl = options.fetchImpl ?? defaultFetch;
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const log = options.log ?? ((message: string) => console.log(message));
  const reports: FetchSourceReport[] = [];

  for (const source of sources) {
    const dest = join(options.rawDir, source.file);
    const metaPath = metaFile(dest);
    const cached = await readCache(dest, metaPath);
    if (cached !== null) {
      log(`cached  ${source.file}`);
      reports.push(sourceReport(source, cached));
      continue;
    }
    const downloaded = await download(source, dest, metaPath, fetchImpl, timeoutMs);
    log(`fetched ${source.file}`);
    reports.push(sourceReport(source, downloaded));
  }

  const report = fetchReportSchema.parse({ sources: reports });
  await writeJsonFile(options.reportPath, report);
  return report;
}

function metaFile(dest: string): string {
  return `${dest}.meta.json`;
}

function sourceReport(source: Source, meta: FetchMeta): FetchSourceReport {
  return fetchSourceReportSchema.parse({
    id: source.id,
    file: source.file,
    url: source.url,
    finalUrl: meta.finalUrl,
    bytes: meta.bytes,
    sha256: meta.sha256,
  });
}

async function readCache(dest: string, metaPath: string): Promise<FetchMeta | null> {
  try {
    const [file, metaText] = await Promise.all([readFile(dest), readFile(metaPath, 'utf8')]);
    const parsed = fetchMetaSchema.safeParse(JSON.parse(metaText) as unknown);
    if (!parsed.success) return null;
    if (parsed.data.bytes !== file.length || parsed.data.sha256 !== sha256(file)) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

async function download(
  source: Source,
  dest: string,
  metaPath: string,
  fetchImpl: FetchLike,
  timeoutMs: number,
): Promise<FetchMeta> {
  let response: FetchResult;
  try {
    response = await fetchImpl(source.url, {
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'follow',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'fetch failed';
    throw new Error(`${source.id}: ${message}`, { cause: error });
  }
  if (!response.ok) {
    throw new Error(`${source.id}: HTTP ${response.status}`);
  }
  const buf = Buffer.from(await response.arrayBuffer());
  const meta: FetchMeta = {
    finalUrl: response.url.length > 0 ? response.url : source.url,
    bytes: buf.length,
    sha256: sha256(buf),
  };
  await atomicWriteFile(dest, buf);
  await atomicWriteFile(metaPath, `${JSON.stringify(meta)}\n`);
  return meta;
}

async function defaultFetch(url: string, init: FetchInit): Promise<FetchResult> {
  return globalThis.fetch(url, init);
}
