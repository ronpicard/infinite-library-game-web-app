// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import CrimsonArrival from './CrimsonArrival.jsx';

afterEach(cleanup);

describe('CrimsonArrival', () => {
  it('announces the arrival title card politely', () => {
    render(<CrimsonArrival />);
    const card = screen.getByTestId('crimson-arrival');
    expect(card.getAttribute('aria-live')).toBe('polite');
    expect(screen.getByText('The Crimson Hexagon')).toBeTruthy();
    expect(screen.getByText('The doors close behind you. The lamps turn to embers.')).toBeTruthy();
  });
});
