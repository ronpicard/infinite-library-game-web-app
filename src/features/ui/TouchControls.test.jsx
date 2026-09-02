// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TouchControls from './TouchControls.jsx';

afterEach(cleanup);

function renderControls(overrides = {}) {
  const props = {
    onMove: vi.fn(),
    onInteract: vi.fn(),
    onPause: vi.fn(),
    showRead: false,
    ...overrides,
  };
  render(<TouchControls {...props} />);
  return props;
}

describe('TouchControls', () => {
  it('shows the READ button only when a clue book is under the crosshair', () => {
    const props = renderControls({ showRead: true });
    fireEvent.click(screen.getByRole('button', { name: 'read' }));
    expect(props.onInteract).toHaveBeenCalledTimes(1);
    cleanup();
    renderControls({ showRead: false });
    expect(screen.queryByRole('button', { name: 'read' })).toBeNull();
  });

  it('pauses from the corner button', () => {
    const props = renderControls();
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(props.onPause).toHaveBeenCalledTimes(1);
  });

  it('maps joystick drags to a clamped move vector and recenters on release', () => {
    const props = renderControls();
    const stick = screen.getByTestId('joystick');
    // jsdom rects are all zeros, so the stick center is (0, 0).
    fireEvent.touchStart(stick, {
      changedTouches: [{ identifier: 1, clientX: 26, clientY: 0 }],
    });
    expect(props.onMove).toHaveBeenLastCalledWith(0.5, -0);
    // Dragging up (negative y) is forward; far drags clamp to unit length.
    fireEvent.touchMove(stick, {
      changedTouches: [{ identifier: 1, clientX: 0, clientY: -500 }],
    });
    expect(props.onMove).toHaveBeenLastCalledWith(0, 1);
    fireEvent.touchEnd(stick, {
      changedTouches: [{ identifier: 1, clientX: 0, clientY: -500 }],
    });
    expect(props.onMove).toHaveBeenLastCalledWith(0, 0);
  });

  it('ignores a second finger while the first drives the stick', () => {
    const props = renderControls();
    const stick = screen.getByTestId('joystick');
    fireEvent.touchStart(stick, {
      changedTouches: [{ identifier: 1, clientX: 26, clientY: 0 }],
    });
    const calls = props.onMove.mock.calls.length;
    fireEvent.touchStart(stick, {
      changedTouches: [{ identifier: 2, clientX: -52, clientY: 0 }],
    });
    expect(props.onMove.mock.calls.length).toBe(calls);
  });
});
