// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { revelationForProgress } from '../world/index.js';
import MysteryCutscene from './MysteryCutscene.jsx';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const revelation = revelationForProgress(1);

function renderScene() {
  const onContinue = vi.fn();
  render(
    <MysteryCutscene revelation={revelation} step={1} of={5} onContinue={onContinue} />
  );
  return onContinue;
}

describe('MysteryCutscene', () => {
  it('shows the revelation, its lines, and the progress counter', () => {
    renderScene();
    expect(screen.getByRole('dialog', { name: revelation.title })).toBeTruthy();
    for (const line of revelation.lines) expect(screen.getByText(line)).toBeTruthy();
    expect(screen.getByText(/1 of 5/)).toBeTruthy();
  });

  it('ignores dismiss keys during the ready delay, then fades out on Enter', () => {
    const onContinue = renderScene();
    fireEvent.keyDown(document, { code: 'Enter' });
    act(() => vi.advanceTimersByTime(2000)); // past READY_DELAY_MS
    expect(onContinue).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { code: 'Enter' });
    expect(onContinue).not.toHaveBeenCalled(); // fade-out still playing
    act(() => vi.advanceTimersByTime(1000)); // past FADE_OUT_MS
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('auto-dismisses after the read window even with no input', () => {
    const onContinue = renderScene();
    act(() => vi.advanceTimersByTime(60_000)); // read window elapses
    act(() => vi.advanceTimersByTime(1000)); // fade-out completes
    expect(onContinue).toHaveBeenCalledTimes(1);
  });
});
