/** Pause on the last frame before the loop restarts, so the outcome can be read. */
const END_HOLD = 1.2;

export interface Clock {
  readonly frame: number;
  readonly time: number;
  readonly isPlaying: boolean;
  seek(frame: number): void;
  step(delta: number): void;
  toggle(): void;
  pause(): void;
}

export function createClock(fps: number, lastFrame: number, onChange: () => void): Clock {
  let position = 0;
  let playing = false;
  let request = 0;
  let previous = 0;

  const tick = (now: number) => {
    position += (Math.max(0, now - previous) / 1000) * fps;
    previous = now;
    if (position > lastFrame + END_HOLD * fps) position = 0;
    onChange();
    request = requestAnimationFrame(tick);
  };

  const setPlaying = (next: boolean) => {
    if (next === playing) return;
    playing = next;
    cancelAnimationFrame(request);
    if (playing) {
      if (position >= lastFrame) position = 0;
      previous = performance.now();
      request = requestAnimationFrame(tick);
    }
    onChange();
  };

  const clock: Clock = {
    get frame() {
      return Math.min(lastFrame, Math.round(position));
    },
    get time() {
      return clock.frame / fps;
    },
    get isPlaying() {
      return playing;
    },
    seek(frame) {
      position = Math.min(lastFrame, Math.max(0, frame));
      previous = performance.now();
      onChange();
    },
    step(delta) {
      setPlaying(false);
      clock.seek(clock.frame + delta);
    },
    toggle: () => setPlaying(!playing),
    pause: () => setPlaying(false),
  };
  return clock;
}
