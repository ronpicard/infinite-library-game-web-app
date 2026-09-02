// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PauseMenu from './PauseMenu.jsx';

afterEach(cleanup);

function renderMenu(overrides = {}) {
  const props = {
    onResume: vi.fn(),
    onRestart: vi.fn(),
    touch: false,
    volume: 0.7,
    muted: false,
    onVolume: vi.fn(),
    onToggleMute: vi.fn(),
    brightness: 1.5,
    onBrightness: vi.fn(),
    ...overrides,
  };
  render(<PauseMenu {...props} />);
  return props;
}

describe('PauseMenu', () => {
  it('resumes and restarts', () => {
    const props = renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    fireEvent.click(screen.getByRole('button', { name: 'Restart the Search' }));
    expect(props.onResume).toHaveBeenCalledTimes(1);
    expect(props.onRestart).toHaveBeenCalledTimes(1);
  });

  it('maps the sliders back to unit ranges', () => {
    const props = renderMenu();
    fireEvent.change(screen.getByRole('slider', { name: 'volume' }), {
      target: { value: '35' },
    });
    expect(props.onVolume).toHaveBeenCalledWith(0.35);
    fireEvent.change(screen.getByRole('slider', { name: 'brightness' }), {
      target: { value: '120' },
    });
    expect(props.onBrightness).toHaveBeenCalledWith(1.2);
  });

  it('disables the volume slider while muted and flips the mute label', () => {
    const props = renderMenu({ muted: true });
    expect(screen.getByRole('slider', { name: 'volume' }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'unmute' }));
    expect(props.onToggleMute).toHaveBeenCalledTimes(1);
    cleanup();
    renderMenu({ muted: false });
    expect(screen.getByRole('button', { name: 'mute' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'volume' }).disabled).toBe(false);
  });
});
