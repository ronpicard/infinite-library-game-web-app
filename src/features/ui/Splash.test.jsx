// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Splash from './Splash.jsx';

afterEach(cleanup);

describe('Splash', () => {
  it('is a labeled modal dialog with a start button', () => {
    const onStart = vi.fn();
    render(<Splash onStart={onStart} touch={false} />);
    expect(screen.getByRole('dialog', { name: 'The Infinite Library' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Enter the Library' }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('shows keyboard hints on desktop and stick hints on touch', () => {
    render(<Splash onStart={() => {}} touch={false} />);
    expect(screen.getByText('WASD — walk')).toBeTruthy();
    expect(screen.queryByText('left stick — walk')).toBeNull();
    cleanup();
    render(<Splash onStart={() => {}} touch={true} />);
    expect(screen.getByText('left stick — walk')).toBeTruthy();
    expect(screen.queryByText('WASD — walk')).toBeNull();
  });
});
