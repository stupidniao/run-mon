import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlaybackSnapshot } from './playback-controller';
import { ReplayControls } from './ReplayControls';

afterEach(cleanup);

const paused: PlaybackSnapshot = { progress: 0, status: 'paused' };
const playing: PlaybackSnapshot = { progress: 0.4, status: 'playing' };
const ended: PlaybackSnapshot = { progress: 1, status: 'ended' };

function renderControls(snapshot: PlaybackSnapshot = paused) {
  const onPlay = vi.fn();
  const onPause = vi.fn();
  const onSeek = vi.fn();
  const onBeginSeek = vi.fn();
  const onEndSeek = vi.fn();
  const renderResult = render(
    <ReplayControls
      snapshot={snapshot}
      onPlay={onPlay}
      onPause={onPause}
      onSeek={onSeek}
      onBeginSeek={onBeginSeek}
      onEndSeek={onEndSeek}
    />,
  );
  const props = { onPlay, onPause, onSeek, onBeginSeek, onEndSeek };
  return {
    ...renderResult,
    ...props,
    rerenderWith: (next: PlaybackSnapshot) =>
      renderResult.rerender(<ReplayControls snapshot={next} {...props} />),
  };
}

describe('ReplayControls', () => {
  it('renders a Play action for a paused snapshot', () => {
    const { onPlay, onPause } = renderControls(paused);

    expect(screen.getByRole('group', { name: 'Replay controls' })).toBeDefined();
    const play = screen.getByRole('button', { name: 'Play' });
    expect(play).toBeInstanceOf(HTMLButtonElement);
    expect((play as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(play);
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(onPause).not.toHaveBeenCalled();
  });

  it('renders a Pause action for a playing snapshot', () => {
    const { onPlay, onPause } = renderControls(playing);

    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(onPause).toHaveBeenCalledTimes(1);
    expect(onPlay).not.toHaveBeenCalled();
  });

  it('renders a Replay action for an ended snapshot and restarts through onPlay', () => {
    const { onPlay } = renderControls(ended);

    const replay = screen.getByRole('button', { name: 'Replay' });
    expect(replay).toBeInstanceOf(HTMLButtonElement);

    fireEvent.click(replay);
    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  it('exposes a labeled progress range with normalized bounds and step', () => {
    renderControls({ progress: 0.5, status: 'paused' });

    const range = screen.getByRole('slider', { name: 'Replay progress' });
    expect(range).toBeInstanceOf(HTMLInputElement);
    const input = range as HTMLInputElement;
    expect(input.min).toBe('0');
    expect(input.max).toBe('100');
    expect(input.step).toBe('0.1');
    expect(input.value).toBe('50');
    expect(input.disabled).toBe(false);
  });

  it('converts normalized snapshot progress into range values', () => {
    const { rerenderWith } = renderControls(paused);
    const range = screen.getByRole('slider', { name: 'Replay progress' }) as HTMLInputElement;

    expect(range.value).toBe('0');
    rerenderWith({ progress: 1, status: 'ended' });
    expect(range.value).toBe('100');
    rerenderWith({ progress: 0.3333, status: 'paused' });
    expect(range.value).toBe('33.3');
    rerenderWith({ progress: 0.25, status: 'paused' });
    expect(range.value).toBe('25');
  });

  it('converts range values back into normalized seek progress', () => {
    const fromZero = renderControls(paused);
    fireEvent.change(screen.getByRole('slider', { name: 'Replay progress' }), {
      target: { value: '25' },
    });
    expect(fromZero.onSeek).toHaveBeenLastCalledWith(0.25);

    cleanup();
    const fraction = renderControls(paused);
    fireEvent.change(screen.getByRole('slider', { name: 'Replay progress' }), {
      target: { value: '12.3' },
    });
    expect(fraction.onSeek).toHaveBeenLastCalledWith(0.123);

    cleanup();
    const toStart = renderControls({ progress: 0.5, status: 'paused' });
    fireEvent.change(screen.getByRole('slider', { name: 'Replay progress' }), {
      target: { value: '0' },
    });
    expect(toStart.onSeek).toHaveBeenLastCalledWith(0);

    cleanup();
    const toEnd = renderControls({ progress: 0.5, status: 'paused' });
    fireEvent.change(screen.getByRole('slider', { name: 'Replay progress' }), {
      target: { value: '100' },
    });
    expect(toEnd.onSeek).toHaveBeenLastCalledWith(1);
  });

  it('wraps a pointer seek gesture in one begin and one end callback', () => {
    const { onBeginSeek, onEndSeek, onSeek } = renderControls(paused);
    const range = screen.getByRole('slider', { name: 'Replay progress' });

    fireEvent.pointerDown(range, { pointerId: 1 });
    expect(onBeginSeek).toHaveBeenCalledTimes(1);

    fireEvent.change(range, { target: { value: '40' } });
    expect(onSeek).toHaveBeenLastCalledWith(0.4);

    fireEvent.pointerUp(range, { pointerId: 1 });
    expect(onEndSeek).toHaveBeenCalledTimes(1);

    fireEvent.pointerUp(range, { pointerId: 1 });
    fireEvent.blur(range);
    expect(onEndSeek).toHaveBeenCalledTimes(1);
  });

  it('finishes a pointer seek gesture when the pointer is cancelled', () => {
    const { onEndSeek } = renderControls(paused);
    const range = screen.getByRole('slider', { name: 'Replay progress' });

    fireEvent.pointerDown(range, { pointerId: 1 });
    fireEvent.change(range, { target: { value: '75' } });
    fireEvent.pointerCancel(range, { pointerId: 1 });

    expect(onEndSeek).toHaveBeenCalledTimes(1);
    fireEvent.pointerUp(range, { pointerId: 1 });
    expect(onEndSeek).toHaveBeenCalledTimes(1);
  });

  it('does not end a seek gesture that never began', () => {
    const { onBeginSeek, onEndSeek } = renderControls(paused);
    const range = screen.getByRole('slider', { name: 'Replay progress' });

    fireEvent.pointerUp(range, { pointerId: 1 });
    fireEvent.blur(range);
    fireEvent.keyUp(range, { key: 'ArrowRight' });

    expect(onBeginSeek).not.toHaveBeenCalled();
    expect(onEndSeek).not.toHaveBeenCalled();
  });

  it('wraps a keyboard seek gesture in one begin and one end callback', () => {
    const { onBeginSeek, onEndSeek, onSeek } = renderControls(paused);
    const range = screen.getByRole('slider', { name: 'Replay progress' });

    fireEvent.keyDown(range, { key: 'ArrowRight' });
    fireEvent.keyDown(range, { key: 'ArrowRight' });
    expect(onBeginSeek).toHaveBeenCalledTimes(1);

    fireEvent.change(range, { target: { value: '60' } });
    expect(onSeek).toHaveBeenLastCalledWith(0.6);

    fireEvent.keyUp(range, { key: 'ArrowRight' });
    expect(onEndSeek).toHaveBeenCalledTimes(1);

    fireEvent.keyUp(range, { key: 'ArrowRight' });
    expect(onEndSeek).toHaveBeenCalledTimes(1);
  });

  it('finishes a keyboard seek gesture on blur and ignores unrelated keys', () => {
    const { onBeginSeek, onEndSeek } = renderControls(paused);
    const range = screen.getByRole('slider', { name: 'Replay progress' });

    fireEvent.keyDown(range, { key: 'Tab' });
    fireEvent.keyUp(range, { key: 'Tab' });
    expect(onBeginSeek).not.toHaveBeenCalled();
    expect(onEndSeek).not.toHaveBeenCalled();

    fireEvent.keyDown(range, { key: 'End' });
    expect(onBeginSeek).toHaveBeenCalledTimes(1);
    fireEvent.blur(range);
    expect(onEndSeek).toHaveBeenCalledTimes(1);

    fireEvent.keyUp(range, { key: 'End' });
    expect(onEndSeek).toHaveBeenCalledTimes(1);
  });

  it('is controlled: clicks wait for a snapshot update to change the action', () => {
    const { rerenderWith } = renderControls(paused);

    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(screen.getByRole('button', { name: 'Play' })).toBeDefined();

    rerenderWith({ progress: 0, status: 'playing' });
    expect(screen.getByRole('button', { name: 'Pause' })).toBeDefined();

    rerenderWith({ progress: 1, status: 'ended' });
    expect(screen.getByRole('button', { name: 'Replay' })).toBeDefined();
  });

  it('keeps seek interaction available at the ended boundary', () => {
    const { onSeek } = renderControls(ended);
    const range = screen.getByRole('slider', { name: 'Replay progress' });

    expect((range as HTMLInputElement).disabled).toBe(false);
    fireEvent.change(range, { target: { value: '0' } });
    expect(onSeek).toHaveBeenLastCalledWith(0);
  });

  it('does not create timers during render or seek interactions', () => {
    vi.useFakeTimers();
    try {
      const { onEndSeek } = renderControls(playing);
      const range = screen.getByRole('slider', { name: 'Replay progress' });

      fireEvent.pointerDown(range, { pointerId: 1 });
      fireEvent.change(range, { target: { value: '20' } });
      fireEvent.pointerUp(range, { pointerId: 1 });

      expect(onEndSeek).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
