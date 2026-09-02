// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BookOverlay from './BookOverlay.jsx';
import { originClueBook } from './preview.js';

afterEach(cleanup);

describe('BookOverlay', () => {
  it('renders a clue book with its legibility label and closes', () => {
    const book = originClueBook();
    const onClose = vi.fn();
    render(<BookOverlay book={book} onClose={onClose} />);
    expect(screen.getByRole('dialog', { name: book.title })).toBeTruthy();
    expect(screen.getByText('a legible account')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'esc · close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders gibberish without a legibility label', () => {
    const book = { kind: 'gibberish', title: 'xlqr vnu', body: 'zzz aaa' };
    render(<BookOverlay book={book} onClose={() => {}} />);
    expect(screen.queryByText('a legible account')).toBeNull();
    expect(screen.getByText('zzz aaa')).toBeTruthy();
  });
});
