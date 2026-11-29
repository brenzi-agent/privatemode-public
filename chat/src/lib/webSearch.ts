import { derived, get, writable } from 'svelte/store';
import { apiKey } from './authStore';
import { McpSession } from './mcpClient';
import { storedCredential } from './storedCredential';
import { mcpArguments, type WebToolRequest } from './webTools';

export const SEARCH_MCP_URL: string = import.meta.env.VITE_SEARCH_MCP_URL ?? '';

const storedSearchToken = storedCredential('privatemode_search_token');

export const searchToken = storedSearchToken.value;

export const saveSearchToken = storedSearchToken.save;

export const removeSearchToken = storedSearchToken.remove;

const WEB_ACCESS_IN_NEW_CHATS_KEY = 'privatemode_web_access_in_new_chats';

function createWebAccessInNewChatsStore() {
  const store = writable<boolean>(
    typeof localStorage !== 'undefined' &&
      localStorage.getItem(WEB_ACCESS_IN_NEW_CHATS_KEY) === 'allowed',
  );

  return {
    subscribe: store.subscribe,
    set(allowed: boolean) {
      store.set(allowed);
      if (allowed) {
        localStorage.setItem(WEB_ACCESS_IN_NEW_CHATS_KEY, 'allowed');
      } else {
        localStorage.removeItem(WEB_ACCESS_IN_NEW_CHATS_KEY);
      }
    },
  };
}

export const webAccessAllowedInNewChats = createWebAccessInNewChatsStore();

export const webSearchAvailable = derived(
  [searchToken, apiKey],
  ([$searchToken, $apiKey]) =>
    SEARCH_MCP_URL !== '' && $searchToken !== null && $apiKey !== null,
);

let session: { token: string; mcp: McpSession } | null = null;

export async function runWebTool(
  request: WebToolRequest,
  signal: AbortSignal,
): Promise<string> {
  const token = get(searchToken);
  if (SEARCH_MCP_URL === '' || token === null) {
    throw new Error('Web search is not configured.');
  }
  if (session?.token !== token) {
    session = { token, mcp: new McpSession(SEARCH_MCP_URL, token) };
  }
  return session.mcp.callTool(request.tool, mcpArguments(request), signal);
}
