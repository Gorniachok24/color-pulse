import { describe, expect, it, vi } from 'vitest';
import { AudioFeedback, type AudioContextLike } from '../src/audio/AudioFeedback';
import { loadSoundEnabled, saveSoundEnabled, SOUND_PREF_KEY } from '../src/audio/soundPreference';
import { FEEDBACK } from '../src/feedback/config';

/** Minimal fake of the Web Audio graph that records what was scheduled. */
function fakeContext(initialState = 'suspended') {
  const param = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });
  const ctx = {
    currentTime: 0,
    state: initialState,
    destination: {} as AudioNode,
    oscillators: 0,
    resume: vi.fn(async function (this: { state: string }) {
      ctx.state = 'running';
    }),
    createOscillator: vi.fn(() => {
      ctx.oscillators += 1;
      return {
        type: 'sine',
        frequency: param(),
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        onended: null,
      } as unknown as OscillatorNode;
    }),
    createGain: vi.fn(() => ({ gain: param(), connect: vi.fn(), disconnect: vi.fn() }) as unknown as GainNode),
  };
  return ctx;
}

const opts = (factory: () => AudioContextLike | null, enabled = true) => ({
  masterGain: FEEDBACK.audio.masterGain,
  sounds: FEEDBACK.audio.sounds,
  factory,
  enabled,
});

describe('AudioFeedback lifecycle', () => {
  it('creates no AudioContext until unlocked by a user gesture', () => {
    const factory = vi.fn(() => fakeContext());
    const a = new AudioFeedback(opts(factory));
    a.play('hit');
    expect(factory).not.toHaveBeenCalled();
    expect(a.state).toBe('none');
    expect(a.played).toBe(0);
  });

  it('unlock creates the context once, resumes it and then plays', async () => {
    const ctx = fakeContext();
    const factory = vi.fn(() => ctx);
    const a = new AudioFeedback(opts(factory));
    a.unlock();
    a.unlock();
    await Promise.resolve();
    expect(factory).toHaveBeenCalledTimes(1);
    expect(ctx.resume).toHaveBeenCalled();
    expect(a.state).toBe('running');
    const before = ctx.oscillators;
    a.play('perfect');
    expect(ctx.oscillators - before).toBe(FEEDBACK.audio.sounds.perfect.length);
    expect(a.played).toBe(1);
  });

  it('does not play while the context is still suspended', () => {
    const ctx = fakeContext();
    ctx.resume = vi.fn(async () => undefined); // stays suspended (e.g. iOS before touchend)
    const a = new AudioFeedback(opts(() => ctx));
    a.unlock();
    a.play('hit');
    expect(a.played).toBe(0);
  });

  it('respects the Sound Off toggle', async () => {
    const ctx = fakeContext();
    const a = new AudioFeedback(opts(() => ctx, false));
    a.unlock();
    await Promise.resolve();
    a.play('miss');
    expect(a.played).toBe(0);
    a.setEnabled(true);
    a.play('miss');
    expect(a.played).toBe(1);
  });

  it('survives missing Web Audio and thrown errors', () => {
    const none = new AudioFeedback(opts(() => null));
    none.unlock();
    expect(none.state).toBe('unavailable');
    expect(() => none.play('gameOver')).not.toThrow();

    const throwing = new AudioFeedback(
      opts(() => {
        throw new Error('blocked');
      }),
    );
    expect(() => throwing.unlock()).not.toThrow();
    expect(throwing.state).toBe('unavailable');
    expect(() => throwing.play('hit')).not.toThrow();
  });
});

describe('sound preference', () => {
  it('defaults to on and round-trips', () => {
    const store = new Map<string, string>();
    const s = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    expect(loadSoundEnabled(s)).toBe(true);
    saveSoundEnabled(s, false);
    expect(store.get(SOUND_PREF_KEY)).toBe('off');
    expect(loadSoundEnabled(s)).toBe(false);
    saveSoundEnabled(s, true);
    expect(loadSoundEnabled(s)).toBe(true);
  });

  it('falls back to on when storage is unavailable or throws', () => {
    expect(loadSoundEnabled(null)).toBe(true);
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(loadSoundEnabled(broken)).toBe(true);
    expect(() => saveSoundEnabled(broken, false)).not.toThrow();
  });
});
