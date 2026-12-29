import { useSyncExternalStore } from 'react';

/** Reads a JSON object from this device. Broken or blocked storage counts as empty. */
export function readStore<T>(key: string): Record<string, T> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved as Record<string, T> : {};
  } catch {
    return {};
  }
}

const listeners = new Set<() => void>();
let version = 0;

export function writeStore<T>(key: string, value: Record<string, T>): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // A full storage only costs the reward on this device.
  }
  version++;
  listeners.forEach(listener => listener());
}

/** Renders again when a reward arrives, for example from the account. */
export const useRewards = (): number => useSyncExternalStore(
  listener => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  () => version,
);
