// Persists player settings (volume, mute, brightness) across visits.
// localStorage can be absent or throw (private windows, blocked storage),
// so every access is guarded and bad data degrades to defaults.

const KEY = 'infinite-library.settings';

/** Stored settings object, or {} when missing, malformed, or unreadable. */
export function loadSettings(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/** Merge `patch` into the stored settings; failures are silently ignored. */
export function saveSettings(patch, storage = globalThis.localStorage) {
  try {
    storage?.setItem(KEY, JSON.stringify({ ...loadSettings(storage), ...patch }));
  } catch {
    // Storage full or blocked: settings just won't persist this visit.
  }
}

/** `value` when it is a finite number within [min, max], else `fallback`. */
export function numberSetting(value, min, max, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}
