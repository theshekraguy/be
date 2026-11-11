/**
 * Injection tokens.
 *
 * Providers are injected by TOKEN rather than by class, which avoids two real
 * problems at once:
 *
 *   1. Nest's parameter-type DI reads `design:paramtypes`, which exists only if the
 *      compiler emits `emitDecoratorMetadata` — and **esbuild does not**, which is
 *      what Vitest transforms with. Tests then pass plainly and fail under
 *      `--coverage`, reporting "Nest can't resolve dependencies of the X (?)".
 *   2. `@Inject(SomeClass)` needs the class as a VALUE, so any tooling that rewrites
 *      the import to `import type` (our own `consistent-type-imports` lint rule does)
 *      turns it into `ReferenceError: SomeClass is not defined` at runtime.
 *
 * A token is a value with no type-shaped identity, so neither applies.
 */
export const HEALTH_SERVICE = Symbol('BORO_HEALTH_SERVICE');
