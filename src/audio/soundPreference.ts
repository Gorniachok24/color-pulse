/** Persists the Sound On/Off toggle. Storage failures fall back to "on". */
export const SOUND_PREF_KEY = 'colorPulse.sound';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function loadSoundEnabled(storage: StorageLike | null | undefined): boolean {
  try {
    return storage?.getItem(SOUND_PREF_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function saveSoundEnabled(storage: StorageLike | null | undefined, on: boolean): void {
  try {
    storage?.setItem(SOUND_PREF_KEY, on ? 'on' : 'off');
  } catch {
    // Private mode / storage disabled: the toggle still works for this session.
  }
}
