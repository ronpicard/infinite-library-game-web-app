// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCrimsonBookContent } from '../books/index.js';
import Ending from './Ending.jsx';

afterEach(cleanup);

describe('Ending', () => {
  it('shows the crimson book, the run stats, and restarts', () => {
    const onRestart = vi.fn();
    render(<Ending stats={{ rooms: 9, books: 4, fragments: 3 }} onRestart={onRestart} />);
    expect(screen.getByRole('dialog', { name: 'The Crimson Hexagon' })).toBeTruthy();
    expect(screen.getByText(getCrimsonBookContent().title)).toBeTruthy();
    expect(
      screen.getByText(/9 galleries walked · 4 books opened · 3 legible fragments found/)
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Begin Again' }));
    expect(onRestart).toHaveBeenCalledTimes(1);
  });
});
