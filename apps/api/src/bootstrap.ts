import { VersioningType, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from '@fastify/helmet';
import { randomUUID } from 'node:crypto';
import { AppModule } from './app.module.js';
import { ProblemFilter } from './common/filters/problem.filter.js';
import type { Env } from './config/env.js';

export const API_VERSION = '1';

/**
 * Builds the application. Separate from `main.ts` so a test can construct the real
 * app — same filters, same versioning, same adapter — without binding a port.
 */
export async function createApp(env: Env, version: string): Promise<NestFastifyApplication> {
  const adapter = new FastifyAdapter({
    // `request.id` is the `traceId` in every problem+json response and every log
    // line, so a learner's screenshot is enough to find the request (`05 §4.3`).
    genReqId: (req: { headers: Record<string, unknown> }) => {
      const header = req.headers['x-request-id'];
      return typeof header === 'string' && header.length > 0 ? header : randomUUID();
    },
    trustProxy: true,
    // Dhaka connections are slow; a short body timeout drops real requests (`20 §9`).
    bodyLimit: 2 * 1024 * 1024,
  });

  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.forRoot(env, version),
    adapter,
    {
      bufferLogs: true,
    },
  );

  await app.register(helmet, {
    // The API serves JSON only; a CSP would apply to the Swagger UI alone and its
    // inline assets need relaxations that are not worth the surface.
    contentSecurityPolicy: false,
  });

  // Every route is `/v1/...`. `05 §4.3`: additive changes only within v1, and a
  // breaking change bumps the version (which is also a change to `@boro/schemas`).
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: API_VERSION, prefix: 'v' });

  app.useGlobalFilters(new ProblemFilter(env.PROBLEM_BASE_URL));
  app.enableShutdownHooks();

  return app;
}

/** OpenAPI at `/v1/docs`, and emitted to a file by `pnpm openapi` for CI. */
export function attachOpenApi(app: INestApplication, version: string): Record<string, unknown> {
  const config = new DocumentBuilder()
    .setTitle('Boro Eilish API')
    .setDescription(
      'Errors are RFC 9457 `application/problem+json` with a stable machine `code`. ' +
        'The server never returns learner-facing prose — the client localises the code into Bangla.',
    )
    .setVersion(version)
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' })
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('v1/docs', app, document);
  return document as unknown as Record<string, unknown>;
}
