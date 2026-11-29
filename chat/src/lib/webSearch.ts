import { get } from 'svelte/store';
import { McpSession } from './mcpClient';
import { SEARCH_MCP_URL, searchToken } from './searchStore';
import { mcpArguments, type WebToolRequest } from './webTools';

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
  const output = await session.mcp.callTool(
    request.tool,
    mcpArguments(request),
    signal,
  );
  if (output.isError) throw new Error(output.text || 'The tool failed.');
  return output.text;
}
