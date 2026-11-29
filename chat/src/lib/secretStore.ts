import { readonly, writable, type Readable } from 'svelte/store';

export interface StoredSecret {
  value: Readable<string | null>;
  save: (value: string) => void;
  remove: () => void;
}

function parseSecret(raw: string | null): string | null {
  const secret = raw?.trim() ?? '';
  return secret === '' ? null : secret;
}

function readSecret(storageKey: string): string | null {
  try {
    return parseSecret(localStorage.getItem(storageKey));
  } catch {
    return null;
  }
}

export function storedSecret(storageKey: string): StoredSecret {
  const secret = writable<string | null>(readSecret(storageKey));

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.storageArea !== localStorage) return;
      if (event.key !== null && event.key !== storageKey) return;
      secret.set(parseSecret(event.newValue));
    });
  }

  return {
    value: readonly(secret),
    save: (value) => {
      const parsed = parseSecret(value);
      if (parsed === null) return;
      secret.set(parsed);
      try {
        localStorage.setItem(storageKey, parsed);
      } catch (error) {
        console.warn(`${storageKey} is kept for this page only:`, error);
      }
    },
    remove: () => {
      secret.set(null);
      try {
        localStorage.removeItem(storageKey);
      } catch (error) {
        console.warn(`${storageKey} could not be removed:`, error);
      }
    },
  };
}
