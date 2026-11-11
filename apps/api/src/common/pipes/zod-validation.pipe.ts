import { Injectable, type ArgumentMetadata, type PipeTransform } from '@nestjs/common';
import { ZodError, type ZodType } from 'zod';
import { ValidationError } from '../errors/app-error.js';

/**
 * Zod validation at every boundary — CLAUDE.md §5.
 *
 * The schema comes from `@boro/schemas`, which is THE contract (§3.5). Nothing is
 * validated against a hand-written interface, because an interface and a validator
 * drift and the drift surfaces in production.
 *
 * It returns the PARSED value, not the input: Zod applies defaults, coercions and
 * transforms, and discarding them would mean a controller sees `limit: undefined`
 * where the schema says the default is 20.
 */
@Injectable()
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown, _metadata: ArgumentMetadata): T {
    try {
      return this.schema.parse(value);
    } catch (err: unknown) {
      if (err instanceof ZodError) {
        // The field paths are what the client highlights; the message is for logs.
        throw new ValidationError(
          err.issues.map((i) => ({ path: i.path.join('.'), code: i.code })),
          'Request failed schema validation',
        );
      }
      throw err;
    }
  }
}

/** `@Body(zodBody(CreateSessionRequest))` reads better than constructing the pipe. */
export function zodBody<T>(schema: ZodType<T>): ZodValidationPipe<T> {
  return new ZodValidationPipe(schema);
}
