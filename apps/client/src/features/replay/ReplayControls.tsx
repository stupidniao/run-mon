import { useRef } from 'react';
import type { JSX } from 'react';
import type { PlaybackSnapshot } from './playback-controller';

export type ReplayControlsProps = {
  snapshot: PlaybackSnapshot;
  onPlay: () => void;
  onPause: () => void;
  onSeek: (progress: number) => void;
  onBeginSeek: () => void;
  onEndSeek: () => void;
};

const SEEK_KEYS = new Set([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
]);

function actionLabel(status: PlaybackSnapshot['status']): 'Play' | 'Pause' | 'Replay' {
  if (status === 'playing') {
    return 'Pause';
  }
  if (status === 'ended') {
    return 'Replay';
  }
  return 'Play';
}

export function ReplayControls({
  snapshot,
  onPlay,
  onPause,
  onSeek,
  onBeginSeek,
  onEndSeek,
}: ReplayControlsProps): JSX.Element {
  const seekActive = useRef(false);

  function beginSeek(): void {
    if (seekActive.current) {
      return;
    }
    seekActive.current = true;
    onBeginSeek();
  }

  function endSeek(): void {
    if (!seekActive.current) {
      return;
    }
    seekActive.current = false;
    onEndSeek();
  }

  const label = actionLabel(snapshot.status);
  const percent = Math.min(100, Math.max(0, Math.round(snapshot.progress * 1000) / 10));

  return (
    <div className="replay-controls" role="group" aria-label="Replay controls">
      <button
        type="button"
        onClick={snapshot.status === 'playing' ? onPause : onPlay}
        aria-label={label}
      >
        {label}
      </button>
      <input
        type="range"
        aria-label="Replay progress"
        aria-valuetext={`${percent}%`}
        min={0}
        max={100}
        step={0.1}
        value={percent}
        onChange={(event) => onSeek(Math.round(Number(event.currentTarget.value) * 10) / 1000)}
        onPointerDown={(event) => {
          if (event.button !== 0) {
            return;
          }
          beginSeek();
        }}
        onPointerUp={endSeek}
        onPointerCancel={endSeek}
        onKeyDown={(event) => {
          if (SEEK_KEYS.has(event.key)) {
            beginSeek();
          }
        }}
        onKeyUp={(event) => {
          if (SEEK_KEYS.has(event.key)) {
            endSeek();
          }
        }}
        onBlur={endSeek}
      />
    </div>
  );
}
