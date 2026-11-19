import { aiAttributionLines } from './tools/git/gitHygiene.mjs';

/**
 * Conventional Commits (CLAUDE.md §11).
 * `scope` is the area of the repo the change belongs to, e.g. feat(forest): ...
 * AI tools are not credited in history: no `Co-authored-by: <assistant>` and no
 * "Generated with …" lines (CLAUDE.md §11).
 */
export default {
  extends: ['@commitlint/config-conventional'],
  plugins: [
    {
      rules: {
        'no-ai-attribution': ({ raw }) => {
          const lines = aiAttributionLines(raw ?? '');
          return [
            lines.length === 0,
            `remove AI attribution from the commit message: ${lines.join(' | ')}`,
          ];
        },
      },
    },
  ],
  rules: {
    'no-ai-attribution': [2, 'always'],
    'scope-enum': [
      2,
      'always',
      [
        'repo', 'ci', 'deps', 'docs',
        'tokens', 'ui', 'schemas', 'engine', 'db', 'api', 'mobile', 'admin',
        'i18n', 'analytics', 'content', 'forest', 'srs', 'scoring', 'auth',
        'gamify', 'infra', 'tools',
      ],
    ],
    'subject-case': [2, 'never', ['start-case', 'pascal-case', 'upper-case']],
    'header-max-length': [2, 'always', 100],
    'body-max-line-length': [0],
  },
};
