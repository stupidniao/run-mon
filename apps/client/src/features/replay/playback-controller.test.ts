import { describe, expect, it } from 'vitest';
import {
  createPlaybackController,
  type PlaybackScheduler,
  type PlaybackSnapshot,
} from './playback-controller';

class ManualScheduler implements PlaybackScheduler {
  private time = 0;
  private nextHandle = 1;
  private readonly pending = new Map<number, (timestamp: number) => void>();
  private cancelled: Array<(timestamp: number) => void> = [];

  now(): number {
    return this.time;
  }

  requestFrame(callback: (timestamp: number) => void): number {
    const handle = this.nextHandle;
    this.nextHandle += 1;
    this.pending.set(handle, callback);
    return handle;
  }

  cancelFrame(handle: number): void {
    const callback = this.pending.get(handle);
    if (callback === undefined) {
      return;
    }
    this.pending.delete(handle);
    this.cancelled.push(callback);
  }

  advance(ms: number): void {
    this.advanceClock(ms);
    const due = [...this.pending.values()];
    this.pending.clear();
    for (const callback of due) {
      callback(this.time);
    }
  }

  advanceClock(ms: number): void {
    this.time += ms;
  }

  pendingFrames(): number {
    return this.pending.size;
  }

  fireCancelled(): void {
    const callbacks = this.cancelled;
    this.cancelled = [];
    for (const callback of callbacks) {
      callback(this.time);
    }
  }
}

type SetupOptions = {
  durationMs?: number;
};

function setup(options: SetupOptions = {}) {
  const scheduler = new ManualScheduler();
  const changes: PlaybackSnapshot[] = [];
  const createOptions = {
    scheduler,
    onChange: (snapshot: PlaybackSnapshot) => {
      changes.push({ ...snapshot });
    },
  };
  const controller =
    options.durationMs === undefined
      ? createPlaybackController(createOptions)
      : createPlaybackController({ ...createOptions, durationMs: options.durationMs });
  return { scheduler, changes, controller };
}

describe('createPlaybackController', () => {
  it('starts paused at zero without emitting or scheduling', () => {
    const { controller, changes, scheduler } = setup();

    expect(controller.getSnapshot()).toEqual({ progress: 0, status: 'paused' });
    expect(changes).toEqual([]);
    expect(scheduler.pendingFrames()).toBe(0);
  });

  it('uses a 30000 ms default duration', () => {
    const { controller, scheduler } = setup();

    controller.play();
    scheduler.advance(15000);
    expect(controller.getSnapshot().progress).toBeCloseTo(0.5, 10);

    scheduler.advance(15000);
    expect(controller.getSnapshot()).toEqual({ progress: 1, status: 'ended' });
    expect(scheduler.pendingFrames()).toBe(0);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'rejects invalid duration %s',
    (durationMs) => {
      const scheduler = new ManualScheduler();
      expect(() =>
        createPlaybackController({ durationMs, scheduler, onChange: () => undefined }),
      ).toThrow(RangeError);
    },
  );

  it('clamps finite seeks and rejects nonfinite seeks', () => {
    const { controller, scheduler } = setup();

    controller.seek(-0.5);
    expect(controller.getSnapshot()).toEqual({ progress: 0, status: 'paused' });

    controller.seek(0.25);
    expect(controller.getSnapshot()).toEqual({ progress: 0.25, status: 'paused' });

    controller.seek(1.5);
    expect(controller.getSnapshot()).toEqual({ progress: 1, status: 'ended' });
    expect(scheduler.pendingFrames()).toBe(0);

    controller.seek(0.5);
    expect(controller.getSnapshot()).toEqual({ progress: 0.5, status: 'paused' });

    for (const invalid of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() => controller.seek(invalid)).toThrow(RangeError);
    }
    expect(controller.getSnapshot()).toEqual({ progress: 0.5, status: 'paused' });
  });

  it('advances by elapsed scheduler time while playing', () => {
    const { controller, scheduler } = setup();

    controller.play();
    expect(controller.getSnapshot()).toEqual({ progress: 0, status: 'playing' });
    expect(scheduler.pendingFrames()).toBe(1);

    scheduler.advance(3000);
    expect(controller.getSnapshot().progress).toBeCloseTo(0.1, 10);
    expect(controller.getSnapshot().status).toBe('playing');
    expect(scheduler.pendingFrames()).toBe(1);

    scheduler.advance(6000);
    expect(controller.getSnapshot().progress).toBeCloseTo(0.3, 10);
  });

  it('reaches ended exactly at the duration and cancels scheduling', () => {
    const { controller, scheduler, changes } = setup();

    controller.play();
    scheduler.advance(29999);
    expect(controller.getSnapshot().status).toBe('playing');
    expect(controller.getSnapshot().progress).toBeCloseTo(29999 / 30000, 10);
    expect(scheduler.pendingFrames()).toBe(1);

    scheduler.advance(1);
    expect(controller.getSnapshot()).toEqual({ progress: 1, status: 'ended' });
    expect(scheduler.pendingFrames()).toBe(0);

    const emittedAtEnd = changes.length;
    scheduler.advance(5000);
    expect(controller.getSnapshot()).toEqual({ progress: 1, status: 'ended' });
    expect(changes.length).toBe(emittedAtEnd);
  });

  it('restarts from zero when played after ending', () => {
    const { controller, scheduler } = setup();

    controller.play();
    scheduler.advance(30000);
    expect(controller.getSnapshot()).toEqual({ progress: 1, status: 'ended' });

    controller.play();
    expect(controller.getSnapshot()).toEqual({ progress: 0, status: 'playing' });
    expect(scheduler.pendingFrames()).toBe(1);

    scheduler.advance(3000);
    expect(controller.getSnapshot().progress).toBeCloseTo(0.1, 10);
  });

  it('does not schedule a second frame when play is repeated', () => {
    const { controller, scheduler } = setup();

    controller.play();
    controller.play();
    controller.play();
    expect(scheduler.pendingFrames()).toBe(1);

    scheduler.advance(3000);
    expect(scheduler.pendingFrames()).toBe(1);
    expect(controller.getSnapshot().progress).toBeCloseTo(0.1, 10);
  });

  it('freezes the latest elapsed progress on pause and resumes from there', () => {
    const { controller, scheduler } = setup();

    controller.play();
    scheduler.advance(9000);
    expect(controller.getSnapshot().progress).toBeCloseTo(0.3, 10);

    controller.pause();
    expect(controller.getSnapshot()).toEqual({ progress: 0.3, status: 'paused' });
    expect(scheduler.pendingFrames()).toBe(0);

    scheduler.advance(12000);
    expect(controller.getSnapshot()).toEqual({ progress: 0.3, status: 'paused' });

    controller.play();
    expect(controller.getSnapshot()).toEqual({ progress: 0.3, status: 'playing' });
    scheduler.advance(3000);
    expect(controller.getSnapshot().progress).toBeCloseTo(0.4, 10);
  });

  it('reanchors the clock when seeking while playing', () => {
    const { controller, scheduler } = setup();

    controller.play();
    scheduler.advance(6000);
    expect(controller.getSnapshot().progress).toBeCloseTo(0.2, 10);

    controller.seek(0.5);
    expect(controller.getSnapshot()).toEqual({ progress: 0.5, status: 'playing' });
    expect(scheduler.pendingFrames()).toBe(1);

    scheduler.advance(3000);
    expect(controller.getSnapshot().progress).toBeCloseTo(0.6, 10);
    expect(controller.getSnapshot().status).toBe('playing');
  });

  it('resumes only a previously playing seek gesture', () => {
    const playing = setup();
    playing.controller.play();
    playing.scheduler.advance(3000);
    playing.controller.beginSeek();
    expect(playing.controller.getSnapshot()).toEqual({ progress: 0.1, status: 'paused' });
    expect(playing.scheduler.pendingFrames()).toBe(0);

    playing.controller.seek(0.4);
    playing.scheduler.advance(5000);
    expect(playing.controller.getSnapshot()).toEqual({ progress: 0.4, status: 'paused' });

    playing.controller.endSeek();
    expect(playing.controller.getSnapshot()).toEqual({ progress: 0.4, status: 'playing' });
    expect(playing.scheduler.pendingFrames()).toBe(1);
    playing.scheduler.advance(3000);
    expect(playing.controller.getSnapshot().progress).toBeCloseTo(0.5, 10);

    const paused = setup();
    paused.controller.beginSeek();
    paused.controller.seek(0.2);
    paused.controller.endSeek();
    expect(paused.controller.getSnapshot()).toEqual({ progress: 0.2, status: 'paused' });
    expect(paused.scheduler.pendingFrames()).toBe(0);
  });

  it('ends when seeked to one', () => {
    const { controller, scheduler, changes } = setup();

    controller.play();
    controller.beginSeek();
    controller.seek(1);
    expect(controller.getSnapshot()).toEqual({ progress: 1, status: 'ended' });
    expect(scheduler.pendingFrames()).toBe(0);

    const emitted = changes.length;
    controller.endSeek();
    expect(controller.getSnapshot()).toEqual({ progress: 1, status: 'ended' });
    expect(scheduler.pendingFrames()).toBe(0);
    expect(changes.length).toBe(emitted);

    controller.play();
    expect(controller.getSnapshot()).toEqual({ progress: 0, status: 'playing' });
  });

  it('clears resume intent on manual pause during a seek', () => {
    const { controller, scheduler } = setup();

    controller.play();
    scheduler.advance(3000);
    controller.beginSeek();
    controller.pause();
    controller.seek(0.2);
    controller.endSeek();

    expect(controller.getSnapshot()).toEqual({ progress: 0.2, status: 'paused' });
    expect(scheduler.pendingFrames()).toBe(0);
    scheduler.advance(9000);
    expect(controller.getSnapshot()).toEqual({ progress: 0.2, status: 'paused' });
  });

  it('clears resume intent on background during a seek', () => {
    const { controller, scheduler } = setup();

    controller.play();
    scheduler.advance(3000);
    controller.beginSeek();
    controller.background();
    controller.seek(0.2);
    controller.endSeek();

    expect(controller.getSnapshot()).toEqual({ progress: 0.2, status: 'paused' });
    expect(scheduler.pendingFrames()).toBe(0);
  });

  it('records play intent during a seek but schedules only after endSeek', () => {
    const { controller, scheduler } = setup();

    controller.beginSeek();
    controller.play();
    expect(controller.getSnapshot()).toEqual({ progress: 0, status: 'paused' });
    expect(scheduler.pendingFrames()).toBe(0);

    controller.seek(0.25);
    expect(controller.getSnapshot()).toEqual({ progress: 0.25, status: 'paused' });
    expect(scheduler.pendingFrames()).toBe(0);

    controller.endSeek();
    expect(controller.getSnapshot()).toEqual({ progress: 0.25, status: 'playing' });
    expect(scheduler.pendingFrames()).toBe(1);

    scheduler.advance(3000);
    expect(controller.getSnapshot().progress).toBeCloseTo(0.35, 10);
  });

  it('treats repeated begin and end seek calls as harmless', () => {
    const paused = setup();
    paused.controller.beginSeek();
    paused.controller.beginSeek();
    paused.controller.seek(0.25);
    const afterPreview = paused.changes.length;
    paused.controller.endSeek();
    paused.controller.endSeek();
    expect(paused.controller.getSnapshot()).toEqual({ progress: 0.25, status: 'paused' });
    expect(paused.scheduler.pendingFrames()).toBe(0);
    expect(paused.changes.length).toBe(afterPreview);

    const playing = setup();
    playing.controller.play();
    playing.controller.beginSeek();
    playing.controller.beginSeek();
    playing.controller.seek(0.25);
    playing.controller.endSeek();
    expect(playing.controller.getSnapshot()).toEqual({ progress: 0.25, status: 'playing' });
    expect(playing.scheduler.pendingFrames()).toBe(1);
    const afterResume = playing.changes.length;
    playing.controller.endSeek();
    expect(playing.controller.getSnapshot()).toEqual({ progress: 0.25, status: 'playing' });
    expect(playing.scheduler.pendingFrames()).toBe(1);
    expect(playing.changes.length).toBe(afterResume);
  });

  it('background pauses without automatic resume', () => {
    const { controller, scheduler } = setup();

    controller.play();
    scheduler.advance(6000);
    controller.background();
    expect(controller.getSnapshot()).toEqual({ progress: 0.2, status: 'paused' });
    expect(scheduler.pendingFrames()).toBe(0);

    scheduler.advance(10000);
    expect(controller.getSnapshot()).toEqual({ progress: 0.2, status: 'paused' });

    controller.play();
    expect(controller.getSnapshot()).toEqual({ progress: 0.2, status: 'playing' });
    scheduler.advance(3000);
    expect(controller.getSnapshot().progress).toBeCloseTo(0.3, 10);
  });

  it('ignores stale callbacks after cancellation', () => {
    const { controller, scheduler, changes } = setup();

    controller.play();
    scheduler.advance(3000);
    controller.pause();
    const emitted = changes.length;

    scheduler.advance(9000);
    scheduler.fireCancelled();

    expect(controller.getSnapshot()).toEqual({ progress: 0.1, status: 'paused' });
    expect(changes.length).toBe(emitted);
    expect(scheduler.pendingFrames()).toBe(0);
  });

  it('ignores stale callbacks after disposal and keeps methods harmless', () => {
    const { controller, scheduler, changes } = setup();

    controller.play();
    controller.dispose();
    expect(scheduler.pendingFrames()).toBe(0);
    const emitted = changes.length;

    scheduler.advance(9000);
    scheduler.fireCancelled();
    expect(changes.length).toBe(emitted);
    expect(controller.getSnapshot()).toEqual({ progress: 0, status: 'paused' });

    controller.play();
    controller.pause();
    controller.seek(0.5);
    controller.beginSeek();
    controller.endSeek();
    controller.background();
    controller.dispose();

    expect(controller.getSnapshot()).toEqual({ progress: 0, status: 'paused' });
    expect(scheduler.pendingFrames()).toBe(0);
    expect(changes.length).toBe(emitted);
  });

  it('returns snapshots isolated from caller mutation', () => {
    const scheduler = new ManualScheduler();
    const received: PlaybackSnapshot[] = [];
    const controller = createPlaybackController({
      scheduler,
      onChange: (snapshot) => received.push(snapshot),
    });

    controller.play();
    const emitted = received[0];
    if (emitted === undefined) {
      throw new Error('expected a play emission');
    }
    emitted.progress = 0.9;
    emitted.status = 'paused';
    expect(controller.getSnapshot()).toEqual({ progress: 0, status: 'playing' });

    const lookedUp = controller.getSnapshot();
    lookedUp.progress = 0.75;
    lookedUp.status = 'ended';
    expect(controller.getSnapshot()).toEqual({ progress: 0, status: 'playing' });
  });

  it.each(['pause', 'beginSeek', 'background'] as const)(
    '%s captures elapsed time even when no frame has been delivered',
    (method) => {
      const { controller, scheduler, changes } = setup();

      controller.play();
      scheduler.advanceClock(3000);
      expect(controller.getSnapshot()).toEqual({ progress: 0, status: 'playing' });

      controller[method]();

      expect(controller.getSnapshot().progress).toBeCloseTo(0.1, 10);
      expect(controller.getSnapshot().status).toBe('paused');
      expect(scheduler.pendingFrames()).toBe(0);
      expect(changes.map((change) => change.status)).toEqual(['playing', 'paused']);
      expect(changes[changes.length - 1]?.progress).toBeCloseTo(0.1, 10);
    },
  );

  it.each(['pause', 'background'] as const)(
    '%s ends playback that reached the duration between frames',
    (method) => {
      const { controller, scheduler, changes } = setup();

      controller.play();
      scheduler.advanceClock(30000);

      controller[method]();

      expect(controller.getSnapshot()).toEqual({ progress: 1, status: 'ended' });
      expect(scheduler.pendingFrames()).toBe(0);
      expect(changes.map((change) => change.status)).toEqual(['playing', 'ended']);
    },
  );

  it('ends a between-frame duration when a seek begins without resume intent', () => {
    const { controller, scheduler } = setup();

    controller.play();
    scheduler.advanceClock(30000);
    controller.beginSeek();
    expect(controller.getSnapshot()).toEqual({ progress: 1, status: 'ended' });
    expect(scheduler.pendingFrames()).toBe(0);

    controller.seek(0.4);
    expect(controller.getSnapshot()).toEqual({ progress: 0.4, status: 'paused' });

    controller.endSeek();
    expect(controller.getSnapshot()).toEqual({ progress: 0.4, status: 'paused' });
    expect(scheduler.pendingFrames()).toBe(0);
  });

  it('resumes from frozen between-frame progress', () => {
    const { controller, scheduler } = setup();

    controller.play();
    scheduler.advanceClock(3000);
    controller.pause();
    expect(controller.getSnapshot().progress).toBeCloseTo(0.1, 10);

    controller.play();
    expect(controller.getSnapshot()).toEqual({ progress: 0.1, status: 'playing' });
    expect(scheduler.pendingFrames()).toBe(1);

    scheduler.advance(3000);
    expect(controller.getSnapshot().progress).toBeCloseTo(0.2, 10);
  });

  it('suppresses a cancelled frame after freezing between-frame progress', () => {
    const { controller, scheduler, changes } = setup();

    controller.play();
    scheduler.advanceClock(3000);
    controller.pause();
    const emitted = changes.length;

    scheduler.advanceClock(9000);
    scheduler.fireCancelled();

    expect(controller.getSnapshot().progress).toBeCloseTo(0.1, 10);
    expect(controller.getSnapshot().status).toBe('paused');
    expect(changes.length).toBe(emitted);
    expect(scheduler.pendingFrames()).toBe(0);
  });

  it('keeps repeated freezes idempotent after capturing elapsed time', () => {
    const { controller, scheduler, changes } = setup();

    controller.play();
    scheduler.advanceClock(3000);
    controller.pause();
    const emitted = changes.length;

    controller.pause();
    controller.background();

    expect(controller.getSnapshot().progress).toBeCloseTo(0.1, 10);
    expect(controller.getSnapshot().status).toBe('paused');
    expect(changes.length).toBe(emitted);
    expect(scheduler.pendingFrames()).toBe(0);
  });

  it('preserves playing resume intent when a seek gesture touches the end and returns', () => {
    const { controller, scheduler } = setup();

    controller.play();
    controller.beginSeek();
    controller.seek(1);
    expect(controller.getSnapshot()).toEqual({ progress: 1, status: 'ended' });

    controller.seek(0.5);
    expect(controller.getSnapshot()).toEqual({ progress: 0.5, status: 'paused' });

    controller.endSeek();
    expect(controller.getSnapshot()).toEqual({ progress: 0.5, status: 'playing' });
    expect(scheduler.pendingFrames()).toBe(1);

    scheduler.advance(3000);
    expect(controller.getSnapshot().progress).toBeCloseTo(0.6, 10);
    expect(controller.getSnapshot().status).toBe('playing');
  });

  it('ends when a seek gesture finishes at the end', () => {
    const { controller, scheduler } = setup();

    controller.play();
    controller.beginSeek();
    controller.seek(0.5);
    controller.seek(1);
    controller.endSeek();

    expect(controller.getSnapshot()).toEqual({ progress: 1, status: 'ended' });
    expect(scheduler.pendingFrames()).toBe(0);
  });

  it.each(['pause', 'background'] as const)(
    '%s during a seek clears resume intent after touching the end',
    (method) => {
      const { controller, scheduler } = setup();

      controller.play();
      controller.beginSeek();
      controller.seek(1);
      controller[method]();
      controller.seek(0.4);
      controller.endSeek();

      expect(controller.getSnapshot()).toEqual({ progress: 0.4, status: 'paused' });
      expect(scheduler.pendingFrames()).toBe(0);
    },
  );

  it('does not resume a paused seek gesture that touches the end and returns', () => {
    const { controller, scheduler } = setup();

    controller.beginSeek();
    controller.seek(1);
    controller.seek(0.5);
    controller.endSeek();

    expect(controller.getSnapshot()).toEqual({ progress: 0.5, status: 'paused' });
    expect(scheduler.pendingFrames()).toBe(0);
  });

  it('ends on a direct seek to one while playing', () => {
    const { controller, scheduler } = setup();

    controller.play();
    scheduler.advanceClock(3000);
    controller.seek(1);

    expect(controller.getSnapshot()).toEqual({ progress: 1, status: 'ended' });
    expect(scheduler.pendingFrames()).toBe(0);
  });
});
