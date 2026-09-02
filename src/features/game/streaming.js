// Pure room-streaming and hover-target logic shared with the engine.

import { neighbor, roomKey } from '../world/hex.js';

/**
 * Keys of the rooms that should be loaded: the player's gallery plus its six
 * neighbors — or only the sealed chamber once the Crimson Hexagon takes over.
 */
export function wantedRoomKeys(q, r, sealedKey = null) {
  const wanted = new Set();
  if (sealedKey) {
    wanted.add(sealedKey);
    return wanted;
  }
  wanted.add(roomKey(q, r));
  for (let d = 0; d < 6; d++) {
    const n = neighbor(q, r, d);
    wanted.add(roomKey(n.q, n.r));
  }
  return wanted;
}

/**
 * Split the missing wanted rooms into what must exist this frame (the gallery
 * the player stands in) and what can stream in over the following frames.
 */
export function splitBuildWork(wanted, existing, hereKey) {
  const now = [];
  const later = [];
  for (const key of wanted) {
    if (existing.has(key)) continue;
    (key === hereKey ? now : later).push(key);
  }
  return { now, later };
}

/** Two hover targets refer to the same book (or both to nothing). */
export function sameHover(a, b) {
  if (a === null && b === null) return true;
  return Boolean(
    a &&
      b &&
      a.crimson === b.crimson &&
      a.room === b.room &&
      a.markedInstance === b.markedInstance
  );
}
