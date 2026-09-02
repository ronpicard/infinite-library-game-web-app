import { describe, expect, it } from 'vitest';
import { loadSettings, numberSetting, saveSettings } from './settings-store.js';

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

describe('loadSettings and saveSettings', () => {
  it('round-trips a settings patch', () => {
    const storage = fakeStorage();
    saveSettings({ volume: 0.4, muted: true }, storage);
    saveSettings({ brightness: 1.1 }, storage);
    expect(loadSettings(storage)).toEqual({ volume: 0.4, muted: true, brightness: 1.1 });
  });

  it('returns {} with no storage, no entry, or malformed JSON', () => {
    expect(loadSettings(null)).toEqual({});
    expect(loadSettings(fakeStorage())).toEqual({});
    expect(loadSettings(fakeStorage({ 'infinite-library.settings': '{oops' }))).toEqual({});
    expect(loadSettings(fakeStorage({ 'infinite-library.settings': '[1,2]' }))).toEqual({});
  });

  it('swallows storage errors instead of throwing', () => {
    const broken = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('full');
      },
    };
    expect(loadSettings(broken)).toEqual({});
    expect(() => saveSettings({ volume: 1 }, broken)).not.toThrow();
    expect(() => saveSettings({ volume: 1 }, null)).not.toThrow();
  });
});

describe('numberSetting', () => {
  it('clamps valid numbers into range', () => {
    expect(numberSetting(0.5, 0, 1, 0.7)).toBe(0.5);
    expect(numberSetting(4, 0, 1, 0.7)).toBe(1);
    expect(numberSetting(-2, 0, 1, 0.7)).toBe(0);
  });

  it('falls back on junk from storage', () => {
    for (const junk of [undefined, null, 'loud', NaN, Infinity, {}]) {
      expect(numberSetting(junk, 0, 1, 0.7)).toBe(0.7);
    }
  });
});
