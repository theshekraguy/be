import { describe, expect, it, vi } from 'vitest';
import type { Database } from '@boro/db';
import { createFakePushSender } from '@boro/push';
import { JOBS, JobsService, pushJob, type Job, type Scheduler } from '../jobs.service.js';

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

  it('keeps partitions ahead daily at 01:00 UTC, and once on boot (06 §13, P119)', () => {
    const job = JOBS.find((j) => j.name === 'partition-maintenance');
    expect(job).toMatchObject({ cron: '0 1 * * *', timezone: 'UTC', runOnBoot: true });
  });

  it('runs a boot job once at start-up and the others only on schedule', async () => {
    const boot = vi.fn(async () => 1);
    const later = vi.fn(async () => 1);
    const { scheduler } = fakeScheduler();
    new JobsService(db, true, scheduler, [
      { name: 'boot', cron: '* * * * *', timezone: 'UTC', run: boot, runOnBoot: true },
      { name: 'later', cron: '* * * * *', timezone: 'UTC', run: later },
    ]).onApplicationBootstrap();
    await vi.waitFor(() => expect(boot).toHaveBeenCalledTimes(1));
    expect(later).not.toHaveBeenCalled();
  });

  it('dispatches pushes every 15 minutes (T-055a)', () => {
    expect(pushJob(createFakePushSender())).toMatchObject({
      name: 'push-dispatch',
      cron: '*/15 * * * *',
      timezone: 'UTC',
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
