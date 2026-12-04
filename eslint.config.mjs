// @ts-check
import tseslint from 'typescript-eslint';
import boundaries from 'eslint-plugin-boundaries';
import reactHooks from 'eslint-plugin-react-hooks';

/**
 * The dependency rule (CLAUDE.md §3.1) is lint-enforced here, not just documented.
 * A ring may import a lower-numbered ring and never a higher one.
 *
 *   0 contracts  tokens, schemas
 *   1 domain     learning-engine                 (PURE — extra rules below)
 *   2 use cases  api services, mobile offline mirror
 *   3 adapters   db, api-client, analytics, speech, config, identity, push
 *   4 delivery   api controllers, mobile screens, ui, admin
 */
const RINGS = {
  contracts: ['contracts'],
  domain: ['contracts', 'domain'],
  usecase: ['contracts', 'domain', 'usecase'],
  adapter: ['contracts', 'domain', 'usecase', 'adapter'],
  delivery: ['contracts', 'domain', 'usecase', 'adapter', 'delivery', 'shared'],
  shared: ['contracts', 'shared'],
};

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/build/**',
      '**/coverage/**',
      '**/.turbo/**',
      '**/.expo/**',
      // Storybook's static build (gitignored): minified output, never source.
      '**/storybook-static/**',
      '**/*.d.ts',
      'packages/db/src/generated/**',
    ],
  },

  tseslint.configs.recommended,

  {
    plugins: { boundaries },
    settings: {
      'boundaries/include': ['apps/**/*', 'packages/**/*'],
      /**
       * One entry per package, with no regex alternation. An earlier version grouped
       * packages with `packages/(tokens|schemas)/**`, and the capture group interacted
       * with type matching in a way that blocked three legitimate inward imports while
       * still catching the outward ones — so it looked like it worked. Listing each
       * package explicitly removes the ambiguity, and a new package without an entry
       * here is unclassified rather than silently permitted.
       */
      'boundaries/elements': [
        // ring 0 — contracts
        { type: 'contracts', pattern: 'packages/tokens/**' },
        { type: 'contracts', pattern: 'packages/schemas/**' },
        // ring 1 — domain (PURE)
        { type: 'domain', pattern: 'packages/learning-engine/**' },
        // ring 3 — adapters
        { type: 'adapter', pattern: 'packages/db/**' },
        { type: 'adapter', pattern: 'packages/api-client/**' },
        { type: 'adapter', pattern: 'packages/analytics/**' },
        { type: 'adapter', pattern: 'packages/identity/**' },
        { type: 'adapter', pattern: 'packages/push/**' },
        { type: 'adapter', pattern: 'packages/speech/**' },
        { type: 'adapter', pattern: 'packages/config/**' },
        { type: 'adapter', pattern: 'packages/content-kit/**' },
        // ring 4 — delivery
        { type: 'delivery', pattern: 'packages/ui/**' },
        { type: 'delivery', pattern: 'packages/forest-scene/**' },
        { type: 'delivery', pattern: 'apps/api/**' },
        { type: 'delivery', pattern: 'apps/admin/**' },
        { type: 'delivery', pattern: 'apps/mobile/**' },
        // cross-cutting: strings and test helpers, usable from any ring
        { type: 'shared', pattern: 'packages/i18n/**' },
        { type: 'shared', pattern: 'packages/testing/**' },
      ],
      'boundaries/files': [
        { pattern: ['**/__tests__/**', '**/*.test.*', '**/*.spec.*'], category: 'test' },
      ],
    },
    rules: {
      /**
       * The dependency rule (CLAUDE.md §3.1), actually enforced.
       *
       * This uses `boundaries/dependencies` with `policies`, which is the v7 API.
       * The older `boundaries/element-types` + `rules` form still *loads* under v7 and
       * prints only a deprecation warning, but it silently matches nothing — a
       * deliberate ring-0 → ring-3 import was reported as clean. A lint rule that
       * passes everything is worse than no rule, because the docs claim it is enforced.
       */
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          /**
           * Without this the rule sees nothing. pnpm symlinks every workspace package
           * into `node_modules`, so `@boro/db` resolves as an EXTERNAL module and is
           * skipped by default — which is exactly the import the ring rule exists to
           * catch. `checkAllOrigins` makes the plugin resolve through the symlink and
           * classify the target as the local element it really is.
           */
          checkAllOrigins: true,
          policies: Object.entries(RINGS).map(([from, allow]) => ({
            from: { element: { type: from } },
            allow: { to: { element: { types: allow } } },
          })),
          message:
            'Dependencies point inward only: a {{ from.element.types.[0] }} may not import a {{ to.element.types.[0] }} (CLAUDE.md §3.1).',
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

  /**
   * Closes the relative-path escape hatch in the ring rule.
   *
   * `boundaries/dependencies` classifies an import by resolving it, and it enforces
   * the ring model correctly for the package-name form (`@boro/db`). A RELATIVE path
   * that reaches into a sibling package — `../../db/src/index.js` — resolves to the
   * same file but is not caught, so the whole architecture could be bypassed by
   * spelling the import differently. `checkUnknownLocals` would catch it but also
   * rejects every same-package relative import, so it is the wrong instrument.
   *
   * These patterns ban only the shapes that LEAVE a package. An intra-package import
   * never needs `../../<name>/src/`, so `../../constants.js` from a co-located
   * `__tests__/` directory still works.
   */
  {
    files: ['packages/**/*.{ts,tsx}', 'apps/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../../*/src/**', '../../../packages/**', '../../../../packages/**'],
              message:
                'Import another package by its name (@boro/<name>), not by a relative path — a relative path bypasses the ring rule (CLAUDE.md §3.1).',
            },
            {
              group: [
                '**/apps/*',
                '../../../apps/**',
                '../../../../apps/**',
                '@boro/api',
                '@boro/mobile',
                '@boro/admin',
              ],
              message: 'packages/* may never import apps/* (CLAUDE.md §3.1).',
            },
          ],
        },
      ],
    },
  },

  /**
   * Metro and Babel config are CommonJS by contract — Metro loads them with
   * `require`, before any transform, so they cannot be ESM.
   */
  {
    files: ['apps/mobile/metro.config.js', 'apps/mobile/babel.config.js'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },

  /**
   * React component code. The hooks rules are not style: a conditional hook or a
   * stale dependency array is a correctness bug, and Reanimated's `useAnimatedStyle`
   * silently degrades without an explicit dependency array outside Metro.
   */
  {
    files: ['packages/ui/**/*.{ts,tsx}', 'apps/mobile/**/*.{ts,tsx}', 'apps/admin/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },

  // Ring 1 purity. This is an architecture rule, not a style preference (CLAUDE.md §3.2).
  {
    files: ['packages/learning-engine/src/**/*.ts'],
    ignores: ['packages/learning-engine/src/**/__tests__/**'],
    rules: {
      'no-restricted-globals': [
        'error',
        {
          name: 'fetch',
          message: 'The engine is pure: no I/O. Take data as an argument (CLAUDE.md §3.2).',
        },
        { name: 'process', message: 'The engine is pure: no environment access.' },
        { name: 'setTimeout', message: 'The engine is pure: no timers. Inject a Clock.' },
        { name: 'setInterval', message: 'The engine is pure: no timers. Inject a Clock.' },
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'Date',
          property: 'now',
          message: 'The engine is pure: inject a Clock instead of Date.now() (CLAUDE.md §7).',
        },
        {
          object: 'Math',
          property: 'random',
          message: 'The engine is pure: take a seed instead of Math.random() (CLAUDE.md §3.2).',
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message:
            'The engine is pure: `new Date()` reads the wall clock. Inject a Clock (CLAUDE.md §3.2).',
        },
      ],
      /**
       * ESLint flat config REPLACES a rule's options rather than merging them, so
       * this block has to restate the cross-package patterns from the block above.
       * Without them the engine was the one package where `../../db/src/index.js`
       * slipped through — found by probing every ring pair in both import spellings.
       */
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@nestjs/*',
                'fastify',
                'react',
                'react-native',
                'drizzle-orm',
                'pg',
                'postgres',
                'axios',
                '@boro/db',
                '@boro/api-client',
                '@boro/ui',
              ],
              message:
                'The engine is pure: no framework, database or network imports (CLAUDE.md §3.2).',
            },
            {
              group: ['../../*/src/**', '../../../packages/**', '../../../../packages/**'],
              message:
                'Import another package by its name (@boro/<name>), not by a relative path — a relative path bypasses the ring rule (CLAUDE.md §3.1).',
            },
            {
              group: ['**/apps/*', '../../../apps/**', '../../../../apps/**'],
              message: 'packages/* may never import apps/* (CLAUDE.md §3.1).',
            },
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
      'apps/*/scripts/**/*.{ts,mjs}',
      'tools/**/*.mjs',
    ],
    rules: {
      'no-console': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      'boundaries/dependencies': 'off',
      'no-restricted-properties': 'off',
      'no-restricted-globals': 'off',
      'no-restricted-syntax': 'off',
    },
  },
);
