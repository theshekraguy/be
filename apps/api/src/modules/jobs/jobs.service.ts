import { Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { refreshExerciseQuality, type Database } from '@boro/db';
import { refreshTreeVigour } from './treeWilt.js';

/**
 * Background jobs, in-process — `20 §5.1` (no worker in v0.1: `node-cron` inside the
 * API), `06 §13`. Every job here is small and IDEMPOTENT: a double run (two instances,
 * a restart mid-run) writes the same result. `ENABLE_CRON=false` turns them all off,
 * which is what tests and a second API instance want.
 */

/** The slice of `node-cron` this module uses — injected so a test can watch it. */
export interface Scheduler {
  schedule(
    expression: string,
    task: () => Promise<void>,
    options: { readonly name: string; readonly timezone: string; readonly noOverlap: boolean },
  ): { stop(): void | Promise<void> };
}

export interface Job {
  readonly name: string;
  /** Cron expression, in `timezone`. */
  readonly cron: string;
  readonly timezone: string;
  readonly run: (db: Database) => Promise<number>;
}

/** `06 §13`. Bangladesh is the one market in v0.1, so jobs run on Dhaka time (`20 §1`). */
export const JOBS: readonly Job[] = [
  {
    // Nightly, in the quiet hours: the content dashboard and adaptive selection read it.
    name: 'exercise-quality-refresh',
    cron: '0 3 * * *',
    timezone: 'Asia/Dhaka',
    run: refreshExerciseQuality,
  },
  {
    // `06 §13` says "daily per timezone": an hourly sweep reaches every zone's new day,
    // and a learner who comes back sees their forest brighten within the hour, not the
    // next morning (`03 §7.6`: "one lesson restores visible life"). Replayed, so the
    // extra runs change nothing (P92).
    name: 'tree-wilt',
    cron: '7 * * * *',
    timezone: 'Asia/Dhaka',
    run: (db) => refreshTreeVigour(db, Date.now()),
  },
];

export class JobsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('jobs');
  private readonly tasks: { stop(): void | Promise<void> }[] = [];

  constructor(
    private readonly db: Database,
    private readonly enabled: boolean,
    private readonly scheduler: Scheduler,
    private readonly jobs: readonly Job[] = JOBS,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.enabled) {
      this.logger.log('cron disabled (ENABLE_CRON=false)');
      return;
    }
    for (const job of this.jobs) {
      this.tasks.push(
        this.scheduler.schedule(job.cron, () => this.runJob(job), {
          name: job.name,
          timezone: job.timezone,
          // A slow run is never overlapped by the next tick.
          noOverlap: true,
        }),
      );
      this.logger.log(`scheduled ${job.name} (${job.cron} ${job.timezone})`);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    for (const task of this.tasks) await task.stop();
    this.tasks.length = 0;
  }

  /** One run. A failure is logged, never thrown: a job must not take the API down. */
  async runJob(job: Job): Promise<void> {
    try {
      const rows = await job.run(this.db);
      this.logger.log({ job: job.name, rows }, 'job done');
    } catch (err: unknown) {
      this.logger.error({ job: job.name, err }, 'job failed');
    }
  }
}
