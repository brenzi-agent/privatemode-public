import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import type { AuthCredential } from 'privatemode-ai';
import { derived, get } from 'svelte/store';
import { storedSecret } from './secretStore';

export interface Authentication {
  identity: string;
  credential: AuthCredential;
}

const ANONYMOUS: Authentication = {
  identity: 'anonymous',
  credential: {
    type: 'anonymous',
    value: 'placeholder',
  } as unknown as AuthCredential,
};

function authenticationFor(key: string | null): Authentication {
  if (key === null) return ANONYMOUS;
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
  ($apiKey) => authenticationFor($apiKey).identity,
);

export function currentAuthentication(): Authentication {
  return authenticationFor(get(apiKey));
}

export const saveApiKey = storedApiKey.save;

export const removeApiKey = storedApiKey.remove;

export function signIn(): Promise<void> {
  return goto(resolve('/settings'));
}
