export type PlaybackStatus = 'paused' | 'playing' | 'ended';

export type PlaybackSnapshot = {
  progress: number;
  status: PlaybackStatus;
};

export type PlaybackScheduler = {
  now(): number;
  requestFrame(callback: (timestamp: number) => void): number;
  cancelFrame(handle: number): void;
};

export type PlaybackController = {
  getSnapshot(): PlaybackSnapshot;
  play(): void;
  pause(): void;
  seek(progress: number): void;
  beginSeek(): void;
  endSeek(): void;
  background(): void;
  dispose(): void;
};

const DEFAULT_DURATION_MS = 30000;

export function createPlaybackController(options: {
  durationMs?: number;
  scheduler: PlaybackScheduler;
  onChange: (snapshot: PlaybackSnapshot) => void;
}): PlaybackController {
  const durationMs = options.durationMs ?? DEFAULT_DURATION_MS;
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    throw new RangeError('durationMs must be a finite positive number');
  }

  const { scheduler, onChange } = options;

  let progress = 0;
  let status: PlaybackStatus = 'paused';
  let disposed = false;
  let seeking = false;
  let resumeAfterSeek = false;
  let frameHandle: number | null = null;
  let frameToken = 0;
  let anchorTime = 0;
  let anchorProgress = 0;

  function snapshot(): PlaybackSnapshot {
    return { progress, status };
  }

  function emit(): void {
    if (!disposed) {
      onChange(snapshot());
    }
  }

  function update(nextProgress: number, nextStatus: PlaybackStatus): void {
    if (nextProgress === progress && nextStatus === status) {
      return;
    }
    progress = nextProgress;
    status = nextStatus;
    emit();
  }

  function progressAt(timestamp: number): number {
    const elapsed = Math.max(0, timestamp - anchorTime);
    return Math.min(1, anchorProgress + elapsed / durationMs);
  }

  function stopFrame(): void {
    frameToken += 1;
    if (frameHandle !== null) {
      const handle = frameHandle;
      frameHandle = null;
      scheduler.cancelFrame(handle);
    }
  }

  function scheduleFrame(): void {
    if (disposed || status !== 'playing' || frameHandle !== null) {
      return;
    }
    const token = frameToken;
    frameHandle = scheduler.requestFrame((timestamp) => {
      if (disposed || token !== frameToken || status !== 'playing') {
        return;
      }
      frameHandle = null;
      const nextProgress = progressAt(timestamp);
      if (nextProgress >= 1) {
        stopFrame();
        update(1, 'ended');
        return;
      }
      update(nextProgress, 'playing');
      scheduleFrame();
    });
  }

  function play(): void {
    if (disposed) {
      return;
    }
    if (seeking) {
      resumeAfterSeek = true;
      return;
    }
    if (status === 'playing') {
      return;
    }
    if (status === 'ended' || progress >= 1) {
      progress = 0;
    }
    status = 'playing';
    anchorProgress = progress;
    anchorTime = scheduler.now();
    scheduleFrame();
    emit();
  }

  function pause(): void {
    if (disposed) {
      return;
    }
    resumeAfterSeek = false;
    if (status === 'playing') {
      const nextProgress = progressAt(scheduler.now());
      stopFrame();
      if (nextProgress >= 1) {
        update(1, 'ended');
      } else {
        update(nextProgress, 'paused');
      }
      return;
    }
    stopFrame();
  }

  function seek(value: number): void {
    if (disposed) {
      return;
    }
    if (!Number.isFinite(value)) {
      throw new RangeError('progress must be a finite number');
    }
    const nextProgress = Math.min(1, Math.max(0, value));

    if (seeking) {
      if (nextProgress >= 1) {
        stopFrame();
        update(1, 'ended');
      } else {
        stopFrame();
        update(nextProgress, 'paused');
      }
      return;
    }

    if (status === 'playing') {
      if (nextProgress >= 1) {
        stopFrame();
        update(1, 'ended');
        return;
      }
      anchorProgress = nextProgress;
      anchorTime = scheduler.now();
      update(nextProgress, 'playing');
      scheduleFrame();
      return;
    }

    stopFrame();
    if (nextProgress >= 1) {
      update(1, 'ended');
    } else {
      update(nextProgress, 'paused');
    }
  }

  function beginSeek(): void {
    if (disposed || seeking) {
      return;
    }
    seeking = true;
    if (status === 'playing') {
      const nextProgress = progressAt(scheduler.now());
      stopFrame();
      if (nextProgress >= 1) {
        resumeAfterSeek = false;
        update(1, 'ended');
      } else {
        resumeAfterSeek = true;
        update(nextProgress, 'paused');
      }
      return;
    }
    resumeAfterSeek = false;
  }

  function endSeek(): void {
    if (disposed || !seeking) {
      return;
    }
    seeking = false;
    const shouldResume = resumeAfterSeek;
    resumeAfterSeek = false;

    if (progress >= 1) {
      stopFrame();
      update(1, 'ended');
      return;
    }

    if (shouldResume) {
      status = 'playing';
      anchorProgress = progress;
      anchorTime = scheduler.now();
      scheduleFrame();
      emit();
    } else {
      update(progress, 'paused');
    }
  }

  function background(): void {
    if (disposed) {
      return;
    }
    resumeAfterSeek = false;
    if (status === 'playing') {
      const nextProgress = progressAt(scheduler.now());
      stopFrame();
      if (nextProgress >= 1) {
        update(1, 'ended');
      } else {
        update(nextProgress, 'paused');
      }
      return;
    }
    stopFrame();
  }

  function dispose(): void {
    if (disposed) {
      return;
    }
    disposed = true;
    resumeAfterSeek = false;
    stopFrame();
    if (status === 'playing') {
      status = 'paused';
    }
  }

  return { getSnapshot: snapshot, play, pause, seek, beginSeek, endSeek, background, dispose };
}
