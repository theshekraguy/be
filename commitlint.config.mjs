/**
 * Conventional Commits (CLAUDE.md §11).
 * `scope` is the area of the repo the change belongs to, e.g. feat(forest): ...
 */
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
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
