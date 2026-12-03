import { describe, expect, it, vi } from 'vitest';
import type { Database } from '@boro/db';
import { JOBS, JobsService, type Job, type Scheduler } from '../jobs.service.js';

const db = {} as Database;

function fakeScheduler() {
  const scheduled: { expression: string; options: unknown; task: () => Promise<void> }[] = [];
  const stop = vi.fn();
  const scheduler: Scheduler = {
    schedule: (expression, task, options) => {
      scheduled.push({ expression, options, task });
      return { stop };
    },
  };
  return { scheduler, scheduled, stop };
}

describe('JobsService — 20 §5.1, 06 §13', () => {
  it('schedules the nightly exercise-quality refresh on Dhaka time, never overlapping', () => {
    const { scheduler, scheduled } = fakeScheduler();
    new JobsService(db, true, scheduler).onApplicationBootstrap();
    expect(scheduled).toHaveLength(JOBS.length);
    expect(scheduled[0]).toMatchObject({
      expression: '0 3 * * *',
      options: { name: 'exercise-quality-refresh', timezone: 'Asia/Dhaka', noOverlap: true },
    });
  });

  it('sweeps tree wilt hourly, so every zone and every return is reached within the hour', () => {
    const { scheduler, scheduled } = fakeScheduler();
    new JobsService(db, true, scheduler).onApplicationBootstrap();
    expect(scheduled[1]).toMatchObject({
      expression: '7 * * * *',
      options: { name: 'tree-wilt', timezone: 'Asia/Dhaka', noOverlap: true },
    });
  });

  it('schedules nothing when ENABLE_CRON is false', () => {
    const { scheduler, scheduled } = fakeScheduler();
    new JobsService(db, false, scheduler).onApplicationBootstrap();
    expect(scheduled).toEqual([]);
  });

  it('runs a job through the scheduled callback, and a failure never escapes', async () => {
    const ok = vi.fn(async () => 7);
    const boom = vi.fn(async () => {
      throw new Error('db down');
    });
    const jobs: Job[] = [
      { name: 'ok', cron: '* * * * *', timezone: 'Asia/Dhaka', run: ok },
      { name: 'boom', cron: '* * * * *', timezone: 'Asia/Dhaka', run: boom },
    ];
    const { scheduler, scheduled } = fakeScheduler();
    new JobsService(db, true, scheduler, jobs).onApplicationBootstrap();
    await scheduled[0]?.task();
    await expect(scheduled[1]?.task()).resolves.toBeUndefined();
    expect(ok).toHaveBeenCalledWith(db);
    expect(boom).toHaveBeenCalledWith(db);
  });

  it('stops every task on shutdown', async () => {
    const { scheduler, stop } = fakeScheduler();
    const svc = new JobsService(db, true, scheduler);
    svc.onApplicationBootstrap();
    await svc.onApplicationShutdown();
    expect(stop).toHaveBeenCalledTimes(JOBS.length);
  });
});
