import { describe, expect, it } from 'vitest';
import { neighbor, roomKey } from '../world/hex.js';
import { sameHover, splitBuildWork, wantedRoomKeys } from './streaming.js';

describe('wantedRoomKeys', () => {
  it('loads the current room and its six neighbors', () => {
    const wanted = wantedRoomKeys(2, -1);
    expect(wanted.size).toBe(7);
    expect(wanted.has(roomKey(2, -1))).toBe(true);
    for (let d = 0; d < 6; d++) {
      const n = neighbor(2, -1, d);
      expect(wanted.has(roomKey(n.q, n.r))).toBe(true);
    }
  });

  it('loads only the sealed chamber once the Crimson Hexagon takes over', () => {
    expect([...wantedRoomKeys(2, -1, '5,5')]).toEqual(['5,5']);
  });
});

describe('splitBuildWork', () => {
  it('builds the room the player stands in now and streams the rest later', () => {
    const wanted = new Set(['0,0', '1,0', '0,1']);
    const existing = new Map([['0,1', {}]]);
    expect(splitBuildWork(wanted, existing, '0,0')).toEqual({
      now: ['0,0'],
      later: ['1,0'],
    });
  });

  it('returns no work when every wanted room exists', () => {
    const wanted = new Set(['0,0']);
    const existing = new Map([['0,0', {}]]);
    expect(splitBuildWork(wanted, existing, '0,0')).toEqual({ now: [], later: [] });
  });
});

describe('sameHover', () => {
  it('treats two empty targets as the same', () => {
    expect(sameHover(null, null)).toBe(true);
  });

  it('differs when one side is empty', () => {
    expect(sameHover(null, { room: '0,0', markedInstance: 1 })).toBe(false);
    expect(sameHover({ crimson: true }, null)).toBe(false);
  });

  it('matches on room and instance, and on the crimson book', () => {
    const a = { room: '0,0', markedInstance: 2 };
    expect(sameHover(a, { room: '0,0', markedInstance: 2 })).toBe(true);
    expect(sameHover(a, { room: '0,0', markedInstance: 3 })).toBe(false);
    expect(sameHover(a, { room: '1,0', markedInstance: 2 })).toBe(false);
    expect(sameHover({ crimson: true }, { crimson: true })).toBe(true);
    expect(sameHover({ crimson: true }, a)).toBe(false);
  });
});
