import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { atomicWriteFile, parseJsonl, serialiseJsonl } from '../io.js';
import { withTempDir } from './tmp.js';

describe('jsonl and atomic writes', () => {
  it('round-trips rows and ignores the trailing newline', () => {
    const text = serialiseJsonl([{ lemma: 'a' }, { lemma: 'b' }]);
    expect(text.endsWith('\n')).toBe(true);
    expect(parseJsonl(text)).toEqual([{ lemma: 'a' }, { lemma: 'b' }]);
    expect(serialiseJsonl([])).toBe('');
    expect(parseJsonl('')).toEqual([]);
  });

  it('replaces a file and leaves no partial name', async () => {
    await withTempDir(async (dir) => {
      const dest = join(dir, 'out', 'row.jsonl');
      await atomicWriteFile(dest, 'one\n');
      await atomicWriteFile(dest, 'two\n');
      expect(await readFile(dest, 'utf8')).toBe('two\n');
      await expect(access(`${dest}.partial`)).rejects.toThrow();
    });
  });

  it('removes the partial when the replace fails', async () => {
    await withTempDir(async (dir) => {
      const blocked = join(dir, 'blocked');
      await mkdir(blocked);
      await writeFile(join(blocked, 'inside'), 'x');
      await expect(atomicWriteFile(blocked, 'payload')).rejects.toThrow();
      await expect(access(`${blocked}.partial`)).rejects.toThrow();
      expect(await readFile(join(blocked, 'inside'), 'utf8')).toBe('x');
    });
  });
});
