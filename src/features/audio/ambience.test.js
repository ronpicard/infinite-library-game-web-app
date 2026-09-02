import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Records every synth/effect node the mocked Tone module hands out, so tests
// can assert on gain values, triggered notes, and disposal.
const created = vi.hoisted(() => ({ nodes: [] }));

vi.mock('tone', () => {
  class FakeNode {
    constructor(...args) {
      this.args = args;
      this.disposed = false;
      this.gain = { rampTo: vi.fn() };
      this.volume = { value: 0 };
      this.frequency = { value: 0 };
      this.triggerAttackRelease = vi.fn();
      created.nodes.push(this);
    }
    connect() {
      return this;
    }
    toDestination() {
      return this;
    }
    start() {
      return this;
    }
    dispose() {
      this.disposed = true;
    }
  }
  return {
    start: vi.fn(async () => {}),
    now: () => 0,
    Gain: FakeNode,
    Reverb: FakeNode,
    Filter: FakeNode,
    Oscillator: FakeNode,
    LFO: FakeNode,
    Synth: FakeNode,
    PluckSynth: FakeNode,
    MembraneSynth: FakeNode,
    PolySynth: FakeNode,
  };
});

let ambience;
let tone;

beforeEach(async () => {
  vi.useFakeTimers();
  created.nodes.length = 0;
  vi.resetModules();
  tone = await import('tone');
  ambience = await import('./ambience.js');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('initAudio', () => {
  it('shares one graph across concurrent and repeated calls', async () => {
    const [a, b] = await Promise.all([ambience.initAudio(), ambience.initAudio()]);
    const c = await ambience.initAudio();
    expect(a).toBe(b);
    expect(a).toBe(c);
    expect(tone.start).toHaveBeenCalledTimes(1);
  });

  it('exposes the graph through getAudio only after init', async () => {
    expect(ambience.getAudio()).toBeNull();
    const ctx = await ambience.initAudio();
    expect(ambience.getAudio()).toBe(ctx);
  });

  it('starts the master gain at base gain times default volume', async () => {
    const ctx = await ambience.initAudio();
    expect(ctx.master.args[0]).toBeCloseTo(0.8 * 0.7);
  });
});

describe('setVolume and setMuted', () => {
  it('clamps volume to [0, 1] and ramps the master gain', async () => {
    const ctx = await ambience.initAudio();
    ambience.setVolume(2);
    expect(ambience.getAudioSettings().volume).toBe(1);
    expect(ctx.master.gain.rampTo).toHaveBeenLastCalledWith(expect.closeTo(0.8), 0.1);
    ambience.setVolume(-1);
    expect(ambience.getAudioSettings().volume).toBe(0);
    expect(ctx.master.gain.rampTo).toHaveBeenLastCalledWith(0, 0.1);
  });

  it('mutes to zero gain and restores the volume on unmute', async () => {
    const ctx = await ambience.initAudio();
    ambience.setMuted(true);
    expect(ambience.getAudioSettings().muted).toBe(true);
    expect(ctx.master.gain.rampTo).toHaveBeenLastCalledWith(0, 0.05);
    ambience.setMuted(false);
    expect(ambience.getAudioSettings().muted).toBe(false);
    expect(ctx.master.gain.rampTo).toHaveBeenLastCalledWith(expect.closeTo(0.8 * 0.7), 0.05);
  });

  it('applies settings changed before init to the graph built later', async () => {
    ambience.setVolume(0.5);
    expect(ambience.getAudioSettings()).toEqual({ volume: 0.5, muted: false });
    const ctx = await ambience.initAudio();
    expect(ctx.master.args[0]).toBeCloseTo(0.8 * 0.5);
  });
});

describe('sound effects', () => {
  it('each cue triggers at least one note', async () => {
    const ctx = await ambience.initAudio();
    const cues = [
      'pageOpen',
      'pageClose',
      'footstep',
      'uiClick',
      'pathAdvance',
      'revelation',
      'pathLost',
      'crimsonReveal',
      'roomStep',
      'win',
    ];
    for (const cue of cues) {
      const before = created.nodes.reduce(
        (n, node) => n + node.triggerAttackRelease.mock.calls.length,
        0
      );
      ctx[cue]();
      const after = created.nodes.reduce(
        (n, node) => n + node.triggerAttackRelease.mock.calls.length,
        0
      );
      expect(after, `${cue} should trigger a note`).toBeGreaterThan(before);
    }
  });

  it('meow pitch rises with the cat color variant', async () => {
    const ctx = await ambience.initAudio();
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
    const notes = [];
    for (const variant of [0, 3]) {
      const before = created.nodes.map((n) => n.triggerAttackRelease.mock.calls.length);
      ctx.meow(variant);
      created.nodes.forEach((n, i) => {
        for (const call of n.triggerAttackRelease.mock.calls.slice(before[i])) {
          notes.push(call[0]);
        }
      });
    }
    randomSpy.mockRestore();
    expect(notes).toHaveLength(4);
    expect(notes[2]).toBeGreaterThan(notes[0]);
  });
});

describe('echo scheduling and dispose', () => {
  it('keeps rescheduling distant echoes while running', async () => {
    await ambience.initAudio();
    expect(vi.getTimerCount()).toBe(1);
    const before = created.nodes.reduce(
      (n, node) => n + node.triggerAttackRelease.mock.calls.length,
      0
    );
    vi.advanceTimersByTime(32001);
    const after = created.nodes.reduce(
      (n, node) => n + node.triggerAttackRelease.mock.calls.length,
      0
    );
    expect(after).toBeGreaterThan(before);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('dispose tears down every node and cancels the echo timer', async () => {
    const ctx = await ambience.initAudio();
    ctx.dispose();
    expect(vi.getTimerCount()).toBe(0);
    for (const node of created.nodes) expect(node.disposed).toBe(true);
  });
});
