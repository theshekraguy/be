import { describe, expect, it } from 'vitest';
import {
  applyOutcome,
  currentEntry,
  displayedProgress,
  isQueueFinished,
  startQueue,
} from '../queue';

describe('startQueue', () => {
  it('keeps the create order and starts every item at attempt 1', () => {
    const items = ['a', 'b', 'c'];
    const queue = startQueue(items);
    expect(queue.pending.map((entry) => entry.item)).toEqual(['a', 'b', 'c']);
    expect(queue.pending.map((entry) => entry.attemptNo)).toEqual([1, 1, 1]);
    expect(queue.solved).toBe(0);
    expect(queue.total).toBe(3);
    expect(currentEntry(queue)?.item).toBe('a');
    items.push('d');
    expect(queue.total).toBe(3);
  });
});

describe('applyOutcome', () => {
  it('removes a correct head and counts it solved', () => {
    const queue = applyOutcome(startQueue(['a', 'b']), true);
    expect(queue.pending.map((entry) => entry.item)).toEqual(['b']);
    expect(queue.solved).toBe(1);
    expect(isQueueFinished(queue)).toBe(false);
  });

  it('sends a wrong head to the end with the next attempt, and leaves the others', () => {
    const start = startQueue(['a', 'b', 'c']);
    const queue = applyOutcome(start, false);
    expect(queue.pending.map((entry) => [entry.item, entry.attemptNo])).toEqual([
      ['b', 1],
      ['c', 1],
      ['a', 2],
    ]);
    expect(queue.solved).toBe(0);
    expect(start.pending.map((entry) => entry.item)).toEqual(['a', 'b', 'c']);
    expect(start.pending[0]?.attemptNo).toBe(1);
  });

  it('is finished only when nothing remains, after every item was correct once', () => {
    let queue = startQueue(['a', 'b']);
    queue = applyOutcome(queue, false);
    queue = applyOutcome(queue, true);
    expect(currentEntry(queue)?.item).toBe('a');
    expect(currentEntry(queue)?.attemptNo).toBe(2);
    queue = applyOutcome(queue, true);
    expect(isQueueFinished(queue)).toBe(true);
    expect(queue.solved).toBe(2);
    expect(queue.total).toBe(2);
    expect(applyOutcome(queue, true)).toBe(queue);
  });

  it('never drops an item: a wrong keeps it, and only a correct removes it', () => {
    const items = ['a', 'b', 'c'];
    let queue = startQueue(items);
    const script = [false, false, true, false, true, true];
    for (const correct of script) {
      const before = queue.pending.map((entry) => entry.item);
      queue = applyOutcome(queue, correct);
      const after = queue.pending.map((entry) => entry.item);
      if (correct) {
        expect(after).toEqual(before.slice(1));
      } else {
        expect(after.slice(0, -1)).toEqual(before.slice(1));
        expect(after[after.length - 1]).toBe(before[0]);
      }
      expect(queue.pending.length + queue.solved).toBe(items.length);
    }
    expect(isQueueFinished(queue)).toBe(true);
  });
});

describe('displayedProgress', () => {
  it('is solved over total, counting a correct answer still on screen', () => {
    expect(displayedProgress(0, 4, false)).toBe(0);
    expect(displayedProgress(1, 4, true)).toBe(0.5);
    expect(displayedProgress(4, 4, true)).toBe(1);
    expect(displayedProgress(0, 0, true)).toBe(0);
  });
});
