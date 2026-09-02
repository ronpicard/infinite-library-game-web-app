import { describe, expect, it } from 'vitest';
import { HEX_INRADIUS } from '../world/hex.js';
import { dirUnitVector } from '../world/hex.js';
import { doorFlowPull, flowBeingPose, updateFlowBeings } from './flow-beings.js';

describe('doorFlowPull', () => {
  it('is strongest facing an open door and weakest opposite it', () => {
    const n = dirUnitVector(0);
    const toward = Math.atan2(n.z, n.x);
    expect(doorFlowPull(toward, [0])).toBeGreaterThan(0.8);
    expect(doorFlowPull(toward + Math.PI, [0])).toBeLessThan(0.1);
    expect(doorFlowPull(toward, [])).toBe(0);
  });

  it('prefers the nearer of two open doors', () => {
    const n0 = dirUnitVector(0);
    const toward0 = Math.atan2(n0.z, n0.x);
    expect(doorFlowPull(toward0, [0, 3])).toBeCloseTo(doorFlowPull(toward0, [0]));
    expect(doorFlowPull(toward0, [0, 3])).toBeGreaterThan(doorFlowPull(toward0, [3]));
  });
});

describe('flowBeingPose', () => {
  const being = { phase: 0, speed: 0.25, lane: 3, height: 1.6, bob: 1.2 };

  it('stays in the gallery and rises toward a door', () => {
    const n = dirUnitVector(0);
    const toward = Math.atan2(n.z, n.x);
    const elapsed = toward / being.speed;
    const atDoor = flowBeingPose(elapsed, being, [0]);
    const away = flowBeingPose(elapsed, being, []);
    expect(Math.hypot(atDoor.x, atDoor.z)).toBeGreaterThan(Math.hypot(away.x, away.z));
    expect(Math.hypot(atDoor.x, atDoor.z)).toBeLessThan(HEX_INRADIUS);
    expect(atDoor.y).toBeGreaterThan(0.5);
    expect(atDoor.y).toBeLessThan(4.5);
  });

  it('is deterministic', () => {
    const a = flowBeingPose(4.2, being, [0, 3]);
    const b = flowBeingPose(4.2, being, [0, 3]);
    expect(a).toEqual(b);
    expect(a).toEqual(
      expect.objectContaining({
        yaw: expect.any(Number),
        flap: expect.any(Number),
        glow: expect.any(Number),
      })
    );
  });
});

describe('updateFlowBeings', () => {
  it('applies the pose to the group, wings, and glow', () => {
    const set = {};
    const b = {
      phase: 0, speed: 0.25, lane: 3, height: 1.6, bob: 1.2,
      group: {
        position: { set: (x, y, z) => Object.assign(set, { x, y, z }) },
        rotation: { y: 0 },
      },
      left: { rotation: { z: 0 } },
      right: { rotation: { z: 0 } },
      glow: {
        material: { opacity: 0 },
        scale: { setScalar: (v) => (set.glowScale = v) },
      },
    };
    updateFlowBeings([b], 2.5, [0]);
    const pose = flowBeingPose(2.5, b, [0]);
    expect(set).toEqual({
      x: pose.x,
      y: pose.y,
      z: pose.z,
      glowScale: 0.16 + pose.glow * 0.14,
    });
    expect(b.group.rotation.y).toBe(pose.yaw);
    expect(b.left.rotation.z).toBe(pose.flap);
    expect(b.right.rotation.z).toBe(-pose.flap);
    expect(b.glow.material.opacity).toBe(pose.glow);
  });
});
