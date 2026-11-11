import { Logger } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachOpenApi, createApp } from './bootstrap.js';
import { loadEnv } from './config/env.js';

function appVersion(): string {
  try {
    const pkgPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json');
    return (JSON.parse(readFileSync(pkgPath, 'utf8')) as { version?: string }).version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

async function main(): Promise<void> {
  // Validated first, so a misconfigured deploy fails at boot rather than later,
  // under load, looking like a bug somewhere else (`05 §10`).
  const env = loadEnv(process.env);
  const version = appVersion();

  const app = await createApp(env, version);
  attachOpenApi(app, version);

  await app.listen({ port: env.PORT, host: env.HOST });

  const logger = new Logger('bootstrap');
  logger.log(`Boro Eilish API v${version} listening on ${env.HOST}:${env.PORT} (${env.NODE_ENV})`);
}

main().catch((err: unknown) => {
  // No logger yet at this point; the operator needs the reason on stderr.
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
