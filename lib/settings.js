import { DEFAULT_SETTINGS } from '../config.js';

export async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  const merged = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  merged.layout = { ...DEFAULT_SETTINGS.layout, ...((settings && settings.layout) || {}) };
  return merged;
}

/** Shallow-merges `patch` into the saved settings and returns the result. */
export async function saveSettings(patch) {
  const current = await getSettings();
  const next = { ...current, ...patch };
  await chrome.storage.local.set({ settings: next });
  return next;
}
