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
    sampleRate: 44100,
    silentStarts: 0,
    onstatechange: null as null | (() => void),
    close: vi.fn(async () => {
      ctx.state = 'closed';
    }),
    createBuffer: vi.fn(() => ({}) as AudioBuffer),
    createBufferSource: vi.fn(
      () =>
        ({
          buffer: null,
          connect: vi.fn(),
          disconnect: vi.fn(),
          start: vi.fn(() => {
            ctx.silentStarts += 1;
          }),
          onended: null,
        }) as unknown as AudioBufferSourceNode,
    ),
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
    // A throwing constructor is retried on the next gesture rather than given up.
    expect(throwing.state).toBe('none');
    expect(throwing.diagnostics.lastError).toMatch(/blocked/);
    expect(() => throwing.play('hit')).not.toThrow();
  });
});

/** Flushes pending promise callbacks. */
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('AudioFeedback iOS unlock & recovery', () => {
  it('pointerdown (touchstart) is refused, the touchend retry starts audio', async () => {
    const ctx = fakeContext();
    let allowed = false; // iOS: only touchend/click are user activation
    ctx.resume = vi.fn(async () => {
      if (!allowed) throw Object.assign(new Error('not allowed'), { name: 'NotAllowedError' });
      ctx.state = 'running';
    });
    const a = new AudioFeedback(opts(() => ctx));
    a.unlock('pointerdown');
    await flush();
    a.play('hit');
    expect(a.played).toBe(0);
    expect(a.diagnostics.lastSkip).toBe('hit: ctx suspended');
    expect(a.diagnostics.lastError).toMatch(/NotAllowedError/);
    allowed = true;
    a.unlock('touchend');
    await flush();
    expect(a.state).toBe('running');
    a.play('hit');
    expect(a.played).toBe(1);
    const d = a.diagnostics;
    expect(d.contextsCreated).toBe(1);
    expect(d.unlockAttempts).toBe(2);
    expect(d.resumeFailed).toBe(1);
    expect(d.resumeOk).toBe(1);
    expect(d.lastUnlock).toBe('touchend: suspended → running');
    expect(d.playAttempts).toBe(2);
  });

  it('plays a silent buffer inside each unlocking gesture and is a no-op once running', async () => {
    const ctx = fakeContext();
    const a = new AudioFeedback(opts(() => ctx));
    a.unlock('touchend');
    await flush();
    expect(ctx.silentStarts).toBe(1);
    a.unlock('touchend');
    a.unlock('click');
    expect(ctx.silentStarts).toBe(1);
    expect(a.diagnostics.unlockAttempts).toBe(1);
  });

  it('recovers from an interrupted context after backgrounding', async () => {
    const ctx = fakeContext();
    const a = new AudioFeedback(opts(() => ctx));
    a.unlock('touchend');
    await flush();
    ctx.state = 'interrupted'; // WebKit: call, Siri, app switch
    a.play('miss');
    expect(a.played).toBe(0);
    expect(a.diagnostics.lastSkip).toBe('miss: ctx interrupted');
    a.onVisible();
    await flush();
    expect(ctx.resume).toHaveBeenCalledTimes(2);
    expect(a.state).toBe('running');
    a.play('miss');
    expect(a.played).toBe(1);
  });

  it('rebuilds a context that is closed or keeps refusing to resume', async () => {
    const made: ReturnType<typeof fakeContext>[] = [];
    const factory = vi.fn(() => {
      const c = fakeContext();
      c.resume = vi.fn(async () => undefined); // stays suspended
      made.push(c);
      return c;
    });
    const a = new AudioFeedback({ ...opts(factory), rebuildAfterFailedResumes: 2 });
    a.unlock('touchend');
    await flush();
    a.unlock('touchend');
    await flush();
    expect(factory).toHaveBeenCalledTimes(1);
    a.unlock('touchend'); // streak reached 2 → new context
    await flush();
    expect(factory).toHaveBeenCalledTimes(2);
    expect(made[0]!.close).toHaveBeenCalled();
    made[1]!.state = 'closed';
    a.unlock('click');
    expect(factory).toHaveBeenCalledTimes(3);
    expect(a.diagnostics.contextsCreated).toBe(3);
  });

  it('uses the playback audio session while sound is on, ambient while off', async () => {
    const session = { type: 'auto' };
    const ctx = fakeContext();
    const a = new AudioFeedback({ ...opts(() => ctx), sessionType: 'playback', session: () => session });
    a.unlock('touchend');
    expect(session.type).toBe('playback');
    a.setEnabled(false);
    expect(session.type).toBe('ambient');
    a.setEnabled(true);
    expect(session.type).toBe('playback');
    expect(a.diagnostics.session).toBe('playback');
  });

  it('keeps a short diagnostic log and never throws when the session API throws', () => {
    const ctx = fakeContext();
    const a = new AudioFeedback({
      ...opts(() => ctx),
      sessionType: 'playback',
      session: () => {
        throw new Error('no session');
      },
    });
    for (let i = 0; i < 10; i++) a.unlock('touchend');
    expect(a.diagnostics.log.length).toBeLessThanOrEqual(6);
    expect(a.diagnostics.lastError).toMatch(/audioSession/);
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

describe('AudioFeedback rebuild policy', () => {
  it('does not rebuild because of expected pointerdown refusals', async () => {
    const factory = vi.fn(() => {
      const c = fakeContext();
      c.resume = vi.fn(async () => {
        throw new Error('not allowed');
      });
      return c;
    });
    const a = new AudioFeedback({ ...opts(factory), rebuildAfterFailedResumes: 2 });
    for (let i = 0; i < 5; i++) {
      a.unlock('pointerdown');
      await flush();
    }
    expect(factory).toHaveBeenCalledTimes(1);
  });
});
