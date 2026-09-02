import { describe, expect, it } from 'vitest';
import { dirUnitVector } from '../world/hex.js';
import {
  PITCH_LIMIT,
  SPRINT_SPEED,
  STEP_LENGTH,
  WALK_SPEED,
  advanceStride,
  clampPitch,
  facingDirection,
  isTap,
  moveIntent,
  moveSpeed,
  stepDisplacement,
} from './movement.js';

describe('clampPitch', () => {
  it('limits looking up and down, passing normal values through', () => {
    expect(clampPitch(0.4)).toBe(0.4);
    expect(clampPitch(3)).toBe(PITCH_LIMIT);
    expect(clampPitch(-3)).toBe(-PITCH_LIMIT);
  });
});

describe('moveIntent', () => {
  it('combines WASD and arrow keys, cancelling opposites', () => {
    expect(moveIntent(new Set(['KeyW']), false, { x: 0, z: 0 })).toEqual({ mx: 0, mz: 1 });
    expect(moveIntent(new Set(['ArrowDown', 'KeyD']), false, { x: 0, z: 0 })).toEqual({
      mx: 1,
      mz: -1,
    });
    expect(moveIntent(new Set(['KeyW', 'KeyS']), false, { x: 0, z: 0 })).toEqual({
      mx: 0,
      mz: 0,
    });
  });

  it('falls back to the joystick only in touch mode with no keys held', () => {
    const stick = { x: 0.5, z: -0.25 };
    expect(moveIntent(new Set(), true, stick)).toEqual({ mx: 0.5, mz: -0.25 });
    expect(moveIntent(new Set(), false, stick)).toEqual({ mx: 0, mz: 0 });
    expect(moveIntent(new Set(['KeyW']), true, stick)).toEqual({ mx: 0, mz: 1 });
  });
});

describe('moveSpeed', () => {
  it('sprints while shift is held', () => {
    expect(moveSpeed(new Set(['KeyW']))).toBe(WALK_SPEED);
    expect(moveSpeed(new Set(['KeyW', 'ShiftLeft']))).toBe(SPRINT_SPEED);
    expect(moveSpeed(new Set(['ShiftRight']))).toBe(SPRINT_SPEED);
  });
});

describe('stepDisplacement', () => {
  it('moves forward along -z at zero yaw', () => {
    const { dx, dz } = stepDisplacement(0, 0, 1, WALK_SPEED, 1);
    expect(dx).toBeCloseTo(0);
    expect(dz).toBeCloseTo(-WALK_SPEED);
  });

  it('rotates with yaw', () => {
    const { dx, dz } = stepDisplacement(Math.PI / 2, 0, 1, 2, 1);
    expect(dx).toBeCloseTo(-2);
    expect(dz).toBeCloseTo(0);
  });

  it('normalizes diagonals so they are no faster than cardinals', () => {
    const { dx, dz } = stepDisplacement(0, 1, 1, WALK_SPEED, 1);
    expect(Math.hypot(dx, dz)).toBeCloseTo(WALK_SPEED);
  });

  it('does not boost sub-unit joystick input', () => {
    const { dx, dz } = stepDisplacement(0, 0, 0.5, WALK_SPEED, 1);
    expect(Math.hypot(dx, dz)).toBeCloseTo(WALK_SPEED / 2);
  });
});

describe('facingDirection', () => {
  it('picks the doorway whose normal matches the camera forward', () => {
    for (let d = 0; d < 6; d++) {
      const n = dirUnitVector(d);
      // forward = (-sin yaw, -cos yaw) -> yaw pointing along n
      const yaw = Math.atan2(-n.x, -n.z);
      expect(facingDirection(yaw)).toBe(d);
    }
  });

  it('is stable under full turns', () => {
    expect(facingDirection(0.3)).toBe(facingDirection(0.3 + Math.PI * 2));
  });
});

describe('advanceStride', () => {
  it('lands a footstep each STEP_LENGTH meters and resets', () => {
    let state = { accum: 0, stepped: false };
    let steps = 0;
    for (let i = 0; i < 100; i++) {
      state = advanceStride(state.accum, STEP_LENGTH / 10);
      if (state.stepped) steps += 1;
    }
    expect(steps).toBe(10);
    expect(advanceStride(0, 0.1)).toEqual({ accum: 0.1, stepped: false });
  });
});

describe('isTap', () => {
  it('accepts quick, still touches and rejects drags and holds', () => {
    expect(isTap(100, 3, 2)).toBe(true);
    expect(isTap(400, 0, 0)).toBe(false);
    expect(isTap(100, 20, 0)).toBe(false);
  });
});
