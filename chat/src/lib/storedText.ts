import { readonly, writable, type Readable } from 'svelte/store';

export interface StoredText {
  value: Readable<string | null>;
  save: (value: string) => void;
  remove: () => void;
}

export function trimmedText(raw: string | null): string | null {
  const text = raw?.trim() ?? '';
  return text === '' ? null : text;
}

function readText(storageKey: string): string | null {
  try {
    return trimmedText(localStorage.getItem(storageKey));
  } catch {
    return null;
  }
}

export function storedText(storageKey: string): StoredText {
  const text = writable<string | null>(readText(storageKey));

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.storageArea !== localStorage) return;
      if (event.key !== null && event.key !== storageKey) return;
      text.set(trimmedText(event.newValue));
    });
  }

  return {
    value: readonly(text),
    save: (value) => {
      const trimmed = trimmedText(value);
      if (trimmed === null) return;
      text.set(trimmed);
      try {
        localStorage.setItem(storageKey, trimmed);
      } catch (error) {
        console.warn(`${storageKey} is kept for this page only:`, error);
      }
    },
    remove: () => {
      text.set(null);
      try {
        localStorage.removeItem(storageKey);
      } catch (error) {
        console.warn(`${storageKey} could not be removed:`, error);
      }
    },
  };
}
