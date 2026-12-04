/**
 * `packages/schemas` — THE contract (CLAUDE.md §3.5).
 *
 * Every request and response shape in the product lives here as a Zod schema, and
 * every type is `z.infer`'d from one. There are no hand-written interfaces: a
 * hand-written interface and a validator drift, and the drift shows up in production.
 *
 * A change in this package is a breaking change and bumps the API version.
 */

// contracts
export * from './common/primitives.js';
export * from './common/problem.js';

// content
export * from './content/exerciseTypes.js';
export * from './content/exercise.js';
export * from './content/lesson.js';
export * from './content/vocab.js';

// learning
export * from './learn/explanation.js';
export * from './learn/myWords.js';
export * from './learn/notebook.js';
export * from './learn/noteDoc.js';
export * from './learn/path.js';
export * from './learn/session.js';
export * from './learn/review.js';
export * from './learn/sync.js';

// gamification + forest
export * from './gamify/progress.js';
export * from './gamify/report.js';
export * from './gamify/shop.js';
export * from './forest/forest.js';

// auth
export * from './auth/auth.js';

// assessment
export * from './assess/placement.js';

// ops
export * from './ops/health.js';
export * from './ops/notifications.js';

/** The API version this package describes. `05 §4.3`: additive changes only within v1. */
export const API_VERSION = 'v1' as const;
export * from './admin/auth.js';
export * from './admin/audit.js';
export * from './admin/content.js';
export * from './admin/learners.js';
export * from './admin/quality.js';
export * from './admin/words.js';
