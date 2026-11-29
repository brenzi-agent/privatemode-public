import { derived, get } from 'svelte/store';
import { apiKey } from './authStore';
import { McpSession } from './mcpClient';
import { storedText } from './storedText';
import { mcpArguments, type WebToolRequest } from './webTools';

export const SEARCH_MCP_URL: string = import.meta.env.VITE_SEARCH_MCP_URL ?? '';

const storedSearchToken = storedText('privatemode_search_token');

export const searchToken = storedSearchToken.value;

export const saveSearchToken = storedSearchToken.save;

export const removeSearchToken = storedSearchToken.remove;

const storedWebAccessInNewChats = storedText(
  'privatemode_web_access_in_new_chats',
);

export const webAccessAllowedInNewChats = {
  subscribe: derived(
    storedWebAccessInNewChats.value,
    (value) => value === 'true',
  ).subscribe,
  set: (allowed: boolean) =>
    allowed
      ? storedWebAccessInNewChats.save('true')
      : storedWebAccessInNewChats.remove(),
};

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
