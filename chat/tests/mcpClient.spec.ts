import { expect, test } from '@playwright/test';
import { McpSession } from '../src/lib/mcpClient';
import { mcpArguments } from '../src/lib/webTools';

interface SentRequest {
  method: string;
  headers: Headers;
  params: unknown;
}

type Reply = (method: string, id: unknown) => Response;

function eventStream(message: object, headers: HeadersInit = {}): Response {
  return new Response(`event: message\ndata: ${JSON.stringify(message)}\n\n`, {
    headers: { 'Content-Type': 'text/event-stream', ...headers },
  });
}

function initialized(sessionId: string): Reply {
  return (method, id) =>
    method === 'initialize'
      ? eventStream(
          {
            jsonrpc: '2.0',
            id,
            result: { protocolVersion: '2025-03-26', capabilities: {} },
          },
          { 'Mcp-Session-Id': sessionId },
        )
      : new Response(null, { status: 202 });
}

function toolResult(text: string, isError = false): Reply {
  return (_method, id) =>
    eventStream({
      jsonrpc: '2.0',
      id,
      result: { content: [{ type: 'text', text }], isError },
    });
}

async function withServer(
  replies: Reply[],
  run: (session: McpSession) => Promise<void>,
): Promise<SentRequest[]> {
  const sent: SentRequest[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
    const { id, method, params } = JSON.parse(String(init?.body));
    sent.push({ method, headers: new Headers(init?.headers), params });
    const reply = replies.shift();
    if (!reply) throw new Error(`unexpected ${method}`);
    return reply(method, id);
  }) as typeof fetch;
  try {
    await run(new McpSession('https://search.example/mcp', 'token'));
  } finally {
    globalThis.fetch = realFetch;
  }
  return sent;
}

test('mcp sessions call tools in the negotiated session', async () => {
  const outputs: unknown[] = [];
  const sent = await withServer(
    [
      initialized('session-1'),
      initialized('session-1'),
      toolResult('first'),
      toolResult('second'),
    ],
    async (session) => {
      const signal = new AbortController().signal;
      outputs.push(await session.callTool('tool', { query: 'a' }, signal));
      outputs.push(await session.callTool('tool', { query: 'b' }, signal));
    },
  );

  expect(sent.map((request) => request.method)).toEqual([
    'initialize',
    'notifications/initialized',
    'tools/call',
    'tools/call',
  ]);
  expect(sent[0].headers.get('Mcp-Session-Id')).toBeNull();
  expect(sent[0].headers.get('MCP-Protocol-Version')).toBeNull();
  for (const request of sent.slice(1)) {
    expect(request.headers.get('Authorization')).toBe('Bearer token');
    expect(request.headers.get('Mcp-Session-Id')).toBe('session-1');
    expect(request.headers.get('MCP-Protocol-Version')).toBe('2025-03-26');
  }
  expect(sent[3].params).toEqual({ name: 'tool', arguments: { query: 'b' } });
  expect(outputs).toEqual(['first', 'second']);
});

test('mcp sessions report a failed tool with its text', async () => {
  await withServer(
    [
      initialized('session-1'),
      initialized('session-1'),
      toolResult('Rate limit exceeded', true),
    ],
    async (session) => {
      await expect(
        session.callTool('tool', {}, new AbortController().signal),
      ).rejects.toThrow('Rate limit exceeded');
    },
  );
});

test('mcp sessions start again when the server no longer knows them', async () => {
  const sent = await withServer(
    [
      initialized('session-1'),
      initialized('session-1'),
      () => new Response('Session not found', { status: 404 }),
      initialized('session-2'),
      initialized('session-2'),
      toolResult('found'),
    ],
    async (session) => {
      expect(
        await session.callTool('tool', {}, new AbortController().signal),
      ).toBe('found');
    },
  );

  expect(sent.map((request) => request.method)).toEqual([
    'initialize',
    'notifications/initialized',
    'tools/call',
    'initialize',
    'notifications/initialized',
    'tools/call',
  ]);
  expect(sent[3].headers.get('Mcp-Session-Id')).toBeNull();
  expect(sent[5].headers.get('Mcp-Session-Id')).toBe('session-2');
});

test('web tool arguments contain the approved fields and fixed limits', () => {
  expect(
    mcpArguments({
      tool: 'searxng_web_search',
      query: 'news',
      timeRange: 'week',
      language: 'de',
    }),
  ).toEqual({
    query: 'news',
    time_range: 'week',
    language: 'de',
    num_results: 5,
    result_detail: 'compact',
  });
  expect(mcpArguments({ tool: 'searxng_web_search', query: 'news' })).toEqual({
    query: 'news',
    num_results: 5,
    result_detail: 'compact',
  });
  expect(
    mcpArguments({ tool: 'web_url_read', url: 'https://example.org/a' }),
  ).toEqual({ url: 'https://example.org/a', maxLength: 12000 });
});
