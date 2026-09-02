// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PATH_LENGTH } from '../world/index.js';
import Hud from './Hud.jsx';

afterEach(cleanup);

const BASE = {
  stats: { rooms: 4, books: 2, fragments: 1 },
  questProgress: 0,
  facingName: 'the rising dust',
  showCrosshair: false,
  showInteract: false,
  showResumeHint: false,
  toast: null,
};

describe('Hud', () => {
  it('shows the stats and the facing direction', () => {
    render(<Hud {...BASE} />);
    expect(screen.getByText('4 galleries')).toBeTruthy();
    expect(screen.getByText('2 books opened')).toBeTruthy();
    expect(screen.getByText('1 legible fragments')).toBeTruthy();
    expect(screen.getByText('the rising dust')).toBeTruthy();
  });

  it('lights one path dot per quest step', () => {
    const { container } = render(<Hud {...BASE} questProgress={3} />);
    expect(container.querySelectorAll('.path-dot')).toHaveLength(PATH_LENGTH);
    expect(container.querySelectorAll('.path-dot.lit')).toHaveLength(3);
  });

  it('shows crosshair, interact prompt, resume hint, and toast only when asked', () => {
    const { container } = render(<Hud {...BASE} />);
    expect(container.querySelector('.crosshair')).toBeNull();
    expect(screen.queryByText('read — E')).toBeNull();
    expect(screen.queryByText('click to walk again')).toBeNull();
    cleanup();
    const shown = render(
      <Hud
        {...BASE}
        showCrosshair
        showInteract
        showResumeHint
        toast={{ text: 'The path holds.', at: 1 }}
      />
    );
    expect(shown.container.querySelector('.crosshair')).toBeTruthy();
    expect(screen.getByText('read — E')).toBeTruthy();
    expect(screen.getByText('click to walk again')).toBeTruthy();
    expect(screen.getByText('The path holds.')).toBeTruthy();
  });
});
