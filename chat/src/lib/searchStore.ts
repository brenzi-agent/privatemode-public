import { derived } from 'svelte/store';
import { apiKey } from './authStore';
import { storedSecret } from './secretStore';

export const SEARCH_MCP_URL: string = import.meta.env.VITE_SEARCH_MCP_URL ?? '';

export type WebSearchState = 'off' | 'ask' | 'auto';

const storedSearchToken = storedSecret('privatemode_search_token');

export const searchToken = storedSearchToken.value;

export const saveSearchToken = storedSearchToken.save;

export const removeSearchToken = storedSearchToken.remove;

export const webSearchAvailable = derived(
  [searchToken, apiKey],
  ([$searchToken, $apiKey]) =>
    SEARCH_MCP_URL !== '' && $searchToken !== null && $apiKey !== null,
);
