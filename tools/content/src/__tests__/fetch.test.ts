import { access, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { fetchAll, type FetchInit, type FetchResult } from '../fetch.js';
import { sha256 } from '../io.js';
import { fetchReportPath } from '../run.js';
import { SOURCES } from '../sources.js';
import { withTempDir } from './tmp.js';

const source = {
  id: 'ngsl-stats',
  file: 'ngsl-1.2-stats.csv',
  url: 'https://example.test/ngsl.csv',
};

function encode(body: string): ArrayBuffer {
  const bytes = new TextEncoder().encode(body);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

function ok(body: string, url = 'https://cdn.example.test/ngsl.csv'): FetchResult {
  return {
    ok: true,
    status: 200,
    url,
    arrayBuffer: async () => encode(body),
  };
}

describe('fetchAll', () => {
  it('writes the body atomically, records the final URL, and is cached on the second run', async () => {
    await withTempDir(async (dir) => {
      const rawDir = join(dir, 'raw');
      const reportPath = fetchReportPath(join(dir, 'stage'));
      const body = 'lemma,rank\nalpha,1\n';
      const fetchImpl = vi.fn(async (_url: string, init: FetchInit) => {
        expect(init.redirect).toBe('follow');
        expect(init.signal).toBeInstanceOf(AbortSignal);
        return ok(body);
      });
      const log = vi.fn();

      const first = await fetchAll({
        rawDir,
        reportPath,
        sources: [source],
        fetchImpl,
        timeoutMs: 5,
        log,
      });
      const file = await readFile(join(rawDir, source.file));
      expect(file.toString('utf8')).toBe(body);
      expect(first.sources[0]).toMatchObject({
        id: source.id,
        finalUrl: 'https://cdn.example.test/ngsl.csv',
        bytes: file.length,
        sha256: sha256(file),
      });
      expect(log).toHaveBeenCalledWith(`fetched ${source.file}`);
      await expect(access(`${join(rawDir, source.file)}.partial`)).rejects.toThrow();

      const reportBytes = await readFile(reportPath);
      fetchImpl.mockRejectedValue(new Error('should not download'));
      const secondLog = vi.fn();
      await fetchAll({
        rawDir,
        reportPath,
        sources: [source],
        fetchImpl,
        timeoutMs: 5,
        log: secondLog,
      });
      expect(secondLog).toHaveBeenCalledWith(`cached  ${source.file}`);
      expect(await readFile(reportPath)).toEqual(reportBytes);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    });
  });

  it('throws on a non-200 and leaves no partial file', async () => {
    await withTempDir(async (dir) => {
      const fetchImpl = vi.fn(async (): Promise<FetchResult> => ({
        ok: false,
        status: 404,
        url: 'https://example.test/missing',
        arrayBuffer: async () => {
          throw new Error('body should not be read');
        },
      }));
      await expect(
        fetchAll({
          rawDir: dir,
          reportPath: join(dir, 'fetch.report.json'),
          sources: [source],
          fetchImpl,
          log: () => undefined,
        }),
      ).rejects.toThrow('ngsl-stats: HTTP 404');
      const names = await readdir(dir);
      expect(names.some((name) => name.endsWith('.partial'))).toBe(false);
      expect(names).not.toContain(source.file);
    });
  });

  it('leaves no partial file when the body fails, and wraps a non-Error rejection', async () => {
    await withTempDir(async (dir) => {
      const rawDir = join(dir, 'raw');
      await expect(
        fetchAll({
          rawDir,
          reportPath: join(dir, 'stage', 'fetch.report.json'),
          sources: [source],
          fetchImpl: async () => ({
            ok: true,
            status: 200,
            url: 'https://cdn.example.test/ngsl.csv',
            arrayBuffer: async () => {
              throw new Error('truncated');
            },
          }),
          log: () => undefined,
        }),
      ).rejects.toThrow(/truncated/);
      await expect(readdir(rawDir)).rejects.toThrow();

      await expect(
        fetchAll({
          rawDir,
          reportPath: join(dir, 'stage', 'fetch.report.json'),
          sources: [source],
          fetchImpl: async () => {
            throw 'nope';
          },
          log: () => undefined,
        }),
      ).rejects.toThrow('ngsl-stats: fetch failed');
    });
  });

  it('re-downloads when the cache meta is missing, corrupt, or does not match the bytes', async () => {
    await withTempDir(async (dir) => {
      const rawDir = join(dir, 'raw');
      const reportPath = join(dir, 'fetch.report.json');
      const fetchImpl = vi.fn(async () => ok('one'));
      const quiet = () => undefined;
      await fetchAll({ rawDir, reportPath, sources: [source], fetchImpl, log: quiet });

      await writeFile(join(rawDir, `${source.file}.meta.json`), '{');
      fetchImpl.mockImplementation(async () => ok('two'));
      await fetchAll({ rawDir, reportPath, sources: [source], fetchImpl, log: quiet });
      expect(await readFile(join(rawDir, source.file), 'utf8')).toBe('two');

      await writeFile(join(rawDir, source.file), 'tampered');
      fetchImpl.mockImplementation(async () => ok('three', ''));
      const report = await fetchAll({
        rawDir,
        reportPath,
        sources: [source],
        fetchImpl,
        log: quiet,
      });
      expect(report.sources[0]?.finalUrl).toBe(source.url);
      expect(fetchImpl).toHaveBeenCalledTimes(3);
    });
  });

  it('uses the real fetch binding and the default source list when none is injected', async () => {
    await withTempDir(async (dir) => {
      const original = globalThis.fetch;
      const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      globalThis.fetch = (async (url: string) =>
        new Response(`body:${url}`, { status: 200 })) as typeof fetch;
      try {
        const report = await fetchAll({
          rawDir: join(dir, 'raw'),
          reportPath: join(dir, 'fetch.report.json'),
        });
        expect(report.sources).toHaveLength(SOURCES.length);
        expect(report.sources[0]?.id).toBe('ngsl-stats');
        expect(log).toHaveBeenCalled();
      } finally {
        globalThis.fetch = original;
        log.mockRestore();
      }
    });
  });
});
