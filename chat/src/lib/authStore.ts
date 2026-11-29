import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import type { AuthCredential } from 'privatemode-ai';
import { derived, get } from 'svelte/store';
import { rotatePromptCacheSalt } from './promptCacheSalt';
import { storedSecret } from './secretStore';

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

function sessionFor(key: string | null): AuthSession {
  if (key === null) return ANONYMOUS_SESSION;
  return {
    identity: `apiKey:${key}`,
    credential: { type: 'apiKey', value: key },
  };
}

const storedApiKey = storedSecret('privatemode_api_key');

export const apiKey = storedApiKey.value;

export const isLimitedMode = derived(apiKey, ($apiKey) => $apiKey === null);

export const authIdentity = derived(
  apiKey,
  ($apiKey) => sessionFor($apiKey).identity,
);

export function currentAuthSession(): AuthSession {
  return sessionFor(get(apiKey));
}

export function saveApiKey(value: string): void {
  storedApiKey.save(value);
  rotatePromptCacheSalt();
}

export function removeApiKey(): void {
  storedApiKey.remove();
  rotatePromptCacheSalt();
}

export function signIn(): Promise<void> {
  return goto(resolve('/settings'));
}
