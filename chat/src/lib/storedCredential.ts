import { readonly, writable, type Readable } from 'svelte/store';

export interface StoredCredential {
  value: Readable<string | null>;
  save: (value: string) => void;
  remove: () => void;
}

export function parseCredential(raw: string | null): string | null {
  const credential = raw?.trim() ?? '';
  return credential === '' ? null : credential;
}

function readCredential(storageKey: string): string | null {
  try {
    return parseCredential(localStorage.getItem(storageKey));
  } catch {
    return null;
  }
}

export function storedCredential(storageKey: string): StoredCredential {
  const credential = writable<string | null>(readCredential(storageKey));

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.storageArea !== localStorage) return;
      if (event.key !== null && event.key !== storageKey) return;
      credential.set(parseCredential(event.newValue));
    });
  }

  return {
    value: readonly(credential),
    save: (value) => {
      const parsed = parseCredential(value);
      if (parsed === null) return;
      credential.set(parsed);
      try {
        localStorage.setItem(storageKey, parsed);
      } catch (error) {
        console.warn(`${storageKey} is kept for this page only:`, error);
      }
    },
    remove: () => {
      credential.set(null);
      try {
        localStorage.removeItem(storageKey);
      } catch (error) {
        console.warn(`${storageKey} could not be removed:`, error);
      }
    },
  };
}
