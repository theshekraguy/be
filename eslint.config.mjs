// @ts-check
import tseslint from 'typescript-eslint';
import boundaries from 'eslint-plugin-boundaries';

/**
 * The dependency rule (CLAUDE.md §3.1) is lint-enforced here, not just documented.
 * A ring may import a lower-numbered ring and never a higher one.
 *
 *   0 contracts  tokens, schemas
 *   1 domain     learning-engine                 (PURE — extra rules below)
 *   2 use cases  api services, mobile offline mirror
 *   3 adapters   db, api-client, analytics, speech, config
 *   4 delivery   api controllers, mobile screens, ui, admin
 */
const RING = {
  contracts: ['contracts'],
  domain: ['contracts', 'domain'],
  usecase: ['contracts', 'domain', 'usecase'],
  adapter: ['contracts', 'domain', 'usecase', 'adapter'],
  delivery: ['contracts', 'domain', 'usecase', 'adapter', 'delivery', 'shared'],
  shared: ['contracts', 'shared'],
};

export default tseslint.config(
  { ignores: ['**/dist/**', '**/build/**', '**/coverage/**', '**/.turbo/**', '**/.expo/**', '**/*.d.ts', 'packages/db/src/generated/**'] },

  tseslint.configs.recommended,

  {
    plugins: { boundaries },
    settings: {
      'boundaries/include': ['apps/**/*', 'packages/**/*'],
      'boundaries/elements': [
        { type: 'contracts', pattern: 'packages/(tokens|schemas)/**' },
        { type: 'domain', pattern: 'packages/learning-engine/**' },
        { type: 'adapter', pattern: 'packages/(db|api-client|analytics|speech|config|content-kit)/**' },
        { type: 'delivery', pattern: 'packages/(ui|forest-scene)/**' },
        { type: 'shared', pattern: 'packages/(i18n|testing)/**' },
        { type: 'delivery', pattern: 'apps/**' },
      ],
    },
    rules: {
      'boundaries/element-types': [
        'error',
        {
          default: 'disallow',
          rules: Object.entries(RING).map(([from, allow]) => ({ from: [from], allow })),
        },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports' }],
      'no-console': 'error',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'prefer-const': 'error',
      'no-restricted-syntax': [
        'error',
        {
          // CLAUDE.md §5: no .then() chains anywhere.
          selector: "MemberExpression[property.name='then'][object.type!='Identifier']",
          message: 'Use async/await, not .then() chains (CLAUDE.md §5).',
        },
      ],
    },
  },

  // packages/* may NEVER import apps/*  (CLAUDE.md §3.1)
  {
    files: ['packages/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['@boro-app/*', '**/apps/*', '../../../apps/**'], message: 'packages/* may never import apps/* (CLAUDE.md §3.1).' },
          ],
        },
      ],
    },
  },

  // Ring 1 purity. This is an architecture rule, not a style preference (CLAUDE.md §3.2).
  {
    files: ['packages/learning-engine/src/**/*.ts'],
    ignores: ['packages/learning-engine/src/**/__tests__/**'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: 'The engine is pure: no I/O. Take data as an argument (CLAUDE.md §3.2).' },
        { name: 'process', message: 'The engine is pure: no environment access.' },
        { name: 'setTimeout', message: 'The engine is pure: no timers. Inject a Clock.' },
        { name: 'setInterval', message: 'The engine is pure: no timers. Inject a Clock.' },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Date', property: 'now', message: 'The engine is pure: inject a Clock instead of Date.now() (CLAUDE.md §7).' },
        { object: 'Math', property: 'random', message: 'The engine is pure: take a seed instead of Math.random() (CLAUDE.md §3.2).' },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: 'The engine is pure: `new Date()` reads the wall clock. Inject a Clock (CLAUDE.md §3.2).',
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['@nestjs/*', 'fastify', 'react', 'react-native', 'drizzle-orm', 'pg', 'postgres', 'axios', '@boro/db', '@boro/api-client'], message: 'The engine is pure: no framework, database or network imports (CLAUDE.md §3.2).' },
          ],
        },
      ],
    },
  },

  // Tests and CLI entry points. A script whose whole job is to print a report needs
  // console; the structured-logger rule is about library and service code.
  {
    files: [
      '**/__tests__/**/*.ts',
      '**/*.test.ts',
      '**/*.spec.ts',
      'tools/**/*.ts',
      '**/*.config.{ts,js,mjs}',
      'packages/*/src/**/check.ts',
      'packages/*/scripts/**/*.ts',
      'apps/*/scripts/**/*.ts',
    ],
    rules: {
      'no-console': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      'boundaries/element-types': 'off',
      'no-restricted-properties': 'off',
      'no-restricted-globals': 'off',
      'no-restricted-syntax': 'off',
    },
  },
);
