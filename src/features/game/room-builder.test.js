import { beforeAll, describe, expect, it } from 'vitest';
import { axialToWorld } from '../world/hex.js';
import { getRoomData } from '../world/room-data.js';

// room-builder paints its procedural textures onto 2D canvases at import
// time. Vitest runs in Node, so stub just enough of the canvas API for the
// drawing code to run; THREE.CanvasTexture only stores the element.
function makeContext() {
  const gradient = { addColorStop() {} };
  return {
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    putImageData() {},
    createRadialGradient: () => gradient,
    translate() {},
    rotate() {},
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    stroke() {},
    fill() {},
    fillRect() {},
  };
}

let rb;

beforeAll(async () => {
  globalThis.document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => makeContext() }),
  };
  rb = await import('./room-builder.js');
});

function roomWithDoors() {
  for (let q = 0; q < 10; q++) {
    for (let r = 0; r < 10; r++) {
      const data = getRoomData(q, r);
      if (data.doors.length > 0) return data;
    }
  }
  throw new Error('no room with open doors found in the scanned patch');
}

describe('styleIndexForSeed', () => {
  it('is a pure function of the seed', () => {
    expect(rb.styleIndexForSeed(12345)).toBe(rb.styleIndexForSeed(12345));
  });

  it('yields small non-negative integers spread across seeds', () => {
    const seen = new Set();
    for (let s = 0; s < 200; s++) {
      const idx = rb.styleIndexForSeed(s * 7919 + 1);
      expect(Number.isInteger(idx)).toBe(true);
      expect(idx).toBeGreaterThanOrEqual(0);
      expect(idx).toBeLessThan(16);
      seen.add(idx);
    }
    expect(seen.size).toBeGreaterThan(2);
  });
});

describe('buildRoom', () => {
  it('places the group at the gallery center and returns engine handles', () => {
    const data = roomWithDoors();
    const room = rb.buildRoom(data);
    const center = axialToWorld(data.q, data.r);
    expect(room.group.position.x).toBeCloseTo(center.x);
    expect(room.group.position.z).toBeCloseTo(center.z);
    expect(room.group.children.length).toBeGreaterThan(0);
    expect(room.data).toBe(data);
    expect(room.books).toBeTruthy();
    expect(room.bookIndexMap.length).toBeGreaterThan(0);
    room.dispose();
  });

  it('hangs one sigil above each open doorway', () => {
    const data = roomWithDoors();
    const room = rb.buildRoom(data);
    expect(room.sigils).toHaveLength(data.doors.length);
    room.dispose();
  });

  it('populates a normal gallery with its creatures', () => {
    const data = roomWithDoors();
    const room = rb.buildRoom(data);
    expect(room.cats.length).toBeGreaterThanOrEqual(1);
    expect(room.cats.length).toBeLessThanOrEqual(2);
    expect(room.flowBeings.length).toBeGreaterThan(0);
    expect(room.owl).toBeTruthy();
    expect(room.beetle).toBeTruthy();
    expect(room.moths).toHaveLength(2);
    expect(room.pages.length).toBeGreaterThanOrEqual(2);
    expect(room.crimsonBook).toBeNull();
    expect(room.ember).toBeNull();
    expect(room.light.intensity).toBe(room.baseIntensity);
    room.dispose();
  });

  it('builds the Crimson Hexagon sealed, still, and lit red', () => {
    const data = roomWithDoors();
    const room = rb.buildRoom(data, { crimson: true });
    expect(room.crimsonBook).toBeTruthy();
    expect(room.ember).toBeTruthy();
    expect(room.cats).toHaveLength(0);
    expect(room.owl).toBeNull();
    expect(room.beetle).toBeNull();
    expect(room.pages).toHaveLength(0);
    expect(room.light.color.getHex()).toBe(0xff3840);
    room.dispose();
  });

  it('is deterministic for a given gallery', () => {
    const data = roomWithDoors();
    const a = rb.buildRoom(data);
    const b = rb.buildRoom(data);
    expect(a.runeSpin).toBe(b.runeSpin);
    expect(a.innerSpin).toBe(b.innerSpin);
    expect(a.wispSeed).toBe(b.wispSeed);
    expect(a.group.children.length).toBe(b.group.children.length);
    a.dispose();
    b.dispose();
  });

  it('disposes without touching shared style materials', () => {
    const data = roomWithDoors();
    const a = rb.buildRoom(data);
    a.dispose();
    // Shared materials survive one room's disposal: a second build still works.
    const b = rb.buildRoom(data);
    expect(b.group.children.length).toBeGreaterThan(0);
    b.dispose();
  });
});
