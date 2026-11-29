import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import type { AuthCredential } from 'privatemode-ai';
import { derived, get, writable } from 'svelte/store';

const API_KEY_STORAGE_KEY = 'privatemode_api_key';

function readStoredApiKey(): string | null {
  try {
    return localStorage.getItem(API_KEY_STORAGE_KEY);
  } catch {
    return null;
  }
}

export const apiKey = writable<string | null>(readStoredApiKey());

export const isSignedIn = derived(apiKey, ($apiKey) => $apiKey !== null);

export const isLimitedMode = derived(isSignedIn, ($isSignedIn) => !$isSignedIn);

export const authIdentity = derived(apiKey, ($apiKey) =>
  $apiKey === null ? 'anonymous' : `apiKey:${$apiKey}`,
);

export function getAuthCredential(): AuthCredential {
  const key = get(apiKey);
  if (key !== null) {
    return { type: 'apiKey', value: key };
  }
  return { type: 'anonymous', value: 'placeholder' } as unknown as AuthCredential;
}

export function saveApiKey(value: string): void {
  const key = value.trim();
  apiKey.set(key);
  try {
    localStorage.setItem(API_KEY_STORAGE_KEY, key);
  } catch (error) {
    console.warn('The API key is kept for this page only:', error);
  }
}

export function removeApiKey(): void {
  apiKey.set(null);
  try {
    localStorage.removeItem(API_KEY_STORAGE_KEY);
  } catch (error) {
    console.warn('The stored API key could not be removed:', error);
  }
}

export function signIn(): Promise<void> {
  return goto(resolve('/settings'));
}
