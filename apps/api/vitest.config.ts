import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Nest's DI needs the decorator metadata polyfill before any module loads.
    setupFiles: ['./src/__tests__/setup.ts'],
    // Seeds once before the parallel spec files race to (see the file).
    globalSetup: ['./src/__tests__/globalSetup.ts'],
    // Local CI runs the whole monorepo on one laptop, beside Metro and a worker. A real
    // Postgres round trip plus Argon2 hashing can then pass 5 s; a wrong result still fails at once.
    testTimeout: 20_000,
    hookTimeout: 20_000,
    coverage: {
      provider: 'v8',
      // CLAUDE.md §9: apps/api floor is 80%, plus an integration test per endpoint.
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/__tests__/**',
        // Entry points and DI wiring. `bootstrap.ts` binds a real Fastify adapter
        // and `app.module.ts` constructs a real pool, so both are exercised by
        // running the server, not by a unit test. The behaviour they wire up —
        // versioning, the problem filter, the idempotency interceptor — is covered
        // directly in `__tests__/health.spec.ts` and `__tests__/idempotency.spec.ts`.
        'src/main.ts',
        'src/bootstrap.ts',
        'src/app.module.ts',
        'src/**/*.module.ts',
      ],
    },
  },
});
