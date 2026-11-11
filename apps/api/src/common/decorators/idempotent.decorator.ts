import { SetMetadata } from '@nestjs/common';
import { IDEMPOTENT_METADATA } from '../interceptors/idempotency.types.js';

/**
 * Marks a handler as requiring `Idempotency-Key` — `05 §4.3`.
 *
 * Put this on every endpoint that awards XP, GP, pearls, a streak day, an achievement
 * or money. A test walks the route table and fails if a mutation on a rewarding path
 * is missing it, because "I forgot the decorator" is exactly how offline replay starts
 * double-awarding (CLAUDE.md §5).
 */
export const Idempotent = (): MethodDecorator => SetMetadata(IDEMPOTENT_METADATA, true);
