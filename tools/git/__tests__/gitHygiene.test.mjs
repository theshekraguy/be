import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aiAttributionLines, branchNameProblem } from '../gitHygiene.mjs';

test('accepts the branch names this repo already uses', () => {
  for (const name of [
    'feat/mobile-mistakes',
    'fix/srs-hard-rating',
    'chore/eslint-ignore-storybook',
    'content/bd-packs-draft',
    'docs/founder-decisions-nov17',
    'feat/auth-fu4',
    'feat/api-cursor-pagination',
    'chore/agent-workflow',
    'feat/ai-tutor-copy',
    'dependabot/npm_and_yarn/zod-3.24.1',
  ]) {
    assert.equal(branchNameProblem(name), null, name);
  }
});

test('rejects branches named after an AI tool', () => {
  for (const name of [
    'claude/fix-login',
    'feat/claude-admin',
    'feat/grok-admin-shell',
    'fix/copilot-suggestions',
    'chore/gpt4-cleanup',
  ]) {
    assert.notEqual(branchNameProblem(name), null, name);
  }
});

test('rejects branches without a conventional type or in the wrong case', () => {
  for (const name of ['mobile-path', 'feature/x', 'feat/Admin', 'feat/admin_shell', 'feat/']) {
    assert.notEqual(branchNameProblem(name), null, name);
  }
});

test('finds AI attribution lines in a commit message', () => {
  const message = [
    'feat(admin): admin sign-in',
    '',
    'Implemented by Cursor Agent (Grok); reviewed and verified by Claude.',
    'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>',
    '🤖 Generated with [Claude Code](https://claude.com/claude-code)',
    'Co-authored-by: Cursor <cursoragent@cursor.com>',
  ].join('\n');
  assert.equal(aiAttributionLines(message).length, 4);
});

test('leaves human co-authors and ordinary prose alone', () => {
  const message = [
    'feat(api): cursor pagination for the word list',
    '',
    'Uses the cursor from the previous page; the AI tutor copy is unchanged.',
    'Co-authored-by: Rahim Uddin <rahim@example.com>',
  ].join('\n');
  assert.deepEqual(aiAttributionLines(message), []);
});
