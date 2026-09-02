// Pure first-person movement math: input intent, yaw-relative displacement,
// stride/footstep accumulation, pitch clamping, and compass facing. The
// engine applies these to the player; nothing here touches THREE or the DOM.

import { dirUnitVector } from '../world/hex.js';

export const WALK_SPEED = 3.1;
export const SPRINT_SPEED = 5.0;
export const STEP_LENGTH = 1.25; // meters walked per footstep sound
export const PITCH_LIMIT = 1.45;

export function clampPitch(pitch) {
  return Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, pitch));
}

/** Raw move intent from held keys, falling back to the touch joystick. */
export function moveIntent(keys, touchMode, touchMove) {
  let mx = 0;
  let mz = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) mz += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) mz -= 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
  if (touchMode && mx === 0 && mz === 0) {
    mx = touchMove.x;
    mz = touchMove.z;
  }
  return { mx, mz };
}

export function moveSpeed(keys) {
  return keys.has('ShiftLeft') || keys.has('ShiftRight') ? SPRINT_SPEED : WALK_SPEED;
}

/**
 * Ground-plane displacement for one frame. Forward is (-sin yaw, -cos yaw);
 * right is (cos yaw, -sin yaw). Diagonal intent is normalized so it is never
 * faster than a cardinal move.
 */
export function stepDisplacement(yaw, mx, mz, speed, dt) {
  const len = Math.max(1, Math.hypot(mx, mz));
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  return {
    dx: ((-sin * mz + cos * mx) / len) * speed * dt,
    dz: ((-cos * mz - sin * mx) / len) * speed * dt,
  };
}

/** Compass direction index whose doorway normal best matches the camera yaw. */
export function facingDirection(yaw) {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  let best = -1;
  let bestDot = -Infinity;
  for (let d = 0; d < 6; d++) {
    const n = dirUnitVector(d);
    const dot = fx * n.x + fz * n.z;
    if (dot > bestDot) {
      bestDot = dot;
      best = d;
    }
  }
  return best;
}

/** Accumulate distance walked; a step lands each STEP_LENGTH meters. */
export function advanceStride(accum, moved, stepLength = STEP_LENGTH) {
  const next = accum + moved;
  if (next >= stepLength) return { accum: 0, stepped: true };
  return { accum: next, stepped: false };
}

/** A touch counts as a tap when it is short and nearly stationary. */
export function isTap(durationMs, dx, dy) {
  return durationMs < 350 && Math.hypot(dx, dy) < 12;
}
