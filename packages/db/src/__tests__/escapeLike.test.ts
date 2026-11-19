import { describe, expect, it } from 'vitest';
import { escapeLike } from '../queries/admin.js';

describe('escapeLike — AQ23 search is a literal prefix, never a wildcard', () => {
  it('escapes the three LIKE metacharacters and nothing else', () => {
    expect(escapeLike('go')).toBe('go');
    expect(escapeLike('100%')).toBe('100\\%');
    expect(escapeLike('a_b')).toBe('a\\_b');
    expect(escapeLike('back\\slash')).toBe('back\\\\slash');
    expect(escapeLike('%_\\')).toBe('\\%\\_\\\\');
  });
});
