import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import type { AuthCredential } from 'privatemode-ai';
import { derived, get } from 'svelte/store';
import { storedCredential } from './storedCredential';

export interface Authentication {
  identity: string;
  apiKey: string | null;
}

const ANONYMOUS_CREDENTIAL = {
  type: 'anonymous',
  value: 'placeholder',
} as unknown as AuthCredential;

const FNV_OFFSET_BASIS = BigInt('0xcbf29ce484222325');
const FNV_PRIME = BigInt('0x100000001b3');
const UINT64_MASK = BigInt('0xffffffffffffffff');

function fingerprint(text: string): string {
  let hash = FNV_OFFSET_BASIS;
  for (const byte of new TextEncoder().encode(text)) {
    hash = ((hash ^ BigInt(byte)) * FNV_PRIME) & UINT64_MASK;
  }
  return hash.toString(16).padStart(16, '0');
}

function authenticationFor(key: string | null): Authentication {
  return {
    identity: key === null ? 'anonymous' : `apiKey:${fingerprint(key)}`,
    apiKey: key,
  };
}

export function sdkCredential(key: string | null): AuthCredential {
  return key === null ? ANONYMOUS_CREDENTIAL : { type: 'apiKey', value: key };
}

const storedApiKey = storedCredential('privatemode_api_key');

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

export function openKeySettings(): Promise<void> {
  return goto(resolve('/settings'));
}
