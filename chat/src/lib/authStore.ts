import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import type { AuthCredential } from 'privatemode-ai';
import { derived, get, readonly, writable } from 'svelte/store';

const API_KEY_STORAGE_KEY = 'privatemode_api_key';

export interface AuthSession {
  identity: string;
  credential: AuthCredential;
}

const ANONYMOUS_SESSION: AuthSession = {
  identity: 'anonymous',
  credential: {
    type: 'anonymous',
    value: 'placeholder',
  } as unknown as AuthCredential,
};

function parseApiKey(raw: string | null): string | null {
  const key = raw?.trim() ?? '';
  return key === '' ? null : key;
}

function readStoredApiKey(): string | null {
  try {
    return parseApiKey(localStorage.getItem(API_KEY_STORAGE_KEY));
  } catch {
    return null;
  }
}

function sessionFor(key: string | null): AuthSession {
  if (key === null) return ANONYMOUS_SESSION;
  return {
    identity: `apiKey:${key}`,
    credential: { type: 'apiKey', value: key },
  };
}

const storedApiKey = writable<string | null>(readStoredApiKey());

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.storageArea !== localStorage) return;
    if (event.key !== null && event.key !== API_KEY_STORAGE_KEY) return;
    storedApiKey.set(parseApiKey(event.newValue));
  });
}

export const apiKey = readonly(storedApiKey);

export const isLimitedMode = derived(apiKey, ($apiKey) => $apiKey === null);

export const authIdentity = derived(
  apiKey,
  ($apiKey) => sessionFor($apiKey).identity,
);

export function currentAuthSession(): AuthSession {
  return sessionFor(get(apiKey));
}

export function saveApiKey(value: string): void {
  const key = parseApiKey(value);
  if (key === null) return;
  storedApiKey.set(key);
  try {
    localStorage.setItem(API_KEY_STORAGE_KEY, key);
  } catch (error) {
    console.warn('The API key is kept for this page only:', error);
  }
}

export function removeApiKey(): void {
  storedApiKey.set(null);
  try {
    localStorage.removeItem(API_KEY_STORAGE_KEY);
  } catch (error) {
    console.warn('The stored API key could not be removed:', error);
  }
}

export function signIn(): Promise<void> {
  return goto(resolve('/settings'));
}
