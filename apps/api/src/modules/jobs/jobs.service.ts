import { Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { ensureMonthlyPartitions, refreshExerciseQuality, type Database } from '@boro/db';
import type { PushSender } from '@boro/push';
import { dispatchPushes } from './pushDispatch.js';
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
  /** Also run once when the API starts (cron enabled), not only on the schedule. */
  readonly runOnBoot?: boolean;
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
  {
    // `06 §13`, create half only (P119): a partitioned table with no partition for today
    // rejects every insert, and `push-dispatch` writes `notification_sends`. Also on boot,
    // so a fresh deploy never waits for 01:00 UTC to be able to record a push.
    name: 'partition-maintenance',
    cron: '0 1 * * *',
    timezone: 'UTC',
    run: (db) => ensureMonthlyPartitions(db, new Date()),
    runOnBoot: true,
  },
];

/**
 * `push-dispatch` (T-055a, P118): every 15 minutes, so a slot at a quarter-hour offset
 * (+05:45 Kathmandu, 20:30 anywhere) is met on time; `slotWindowMinutes` lets a late or
 * missed tick still send, once. Built per sender, because delivery is an adapter.
 * TODO(spec): the cadence is a delegated default.
 */
export function pushJob(sender: PushSender): Job {
  return {
    name: 'push-dispatch',
    cron: '*/15 * * * *',
    timezone: 'UTC',
    run: (db) => dispatchPushes(db, sender, Date.now()),
  };
}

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
    for (const job of this.jobs) {
      // Not awaited: boot must not wait on a job, and `runJob` never throws.
      if (job.runOnBoot === true) void this.runJob(job);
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
