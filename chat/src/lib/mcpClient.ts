const PROTOCOL_VERSION = '2025-06-18';

interface JsonRpcMessage {
  jsonrpc: '2.0';
  id?: number | string;
  result?: unknown;
  error?: { code: number; message: string };
}

interface ToolCallResult {
  content?: { type: string; text?: string }[];
  isError?: boolean;
}

export interface McpToolOutput {
  text: string;
  isError: boolean;
}

export class McpError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'McpError';
  }
}

function eventStreamMessages(body: string): JsonRpcMessage[] {
  return body
    .split(/\r?\n\r?\n/)
    .map((event) =>
      event
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice('data:'.length).trimStart())
        .join('\n'),
    )
    .filter((data) => data !== '')
    .map((data) => JSON.parse(data) as JsonRpcMessage);
}

async function responseMessage(
  response: Response,
  id: number,
): Promise<JsonRpcMessage> {
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('text/event-stream')) {
    return (await response.json()) as JsonRpcMessage;
  }
  const message = eventStreamMessages(await response.text()).find(
    (candidate) => candidate.id === id,
  );
  if (!message) throw new McpError('The MCP server sent no response.');
  return message;
}

function toolOutput(result: unknown): McpToolOutput {
  const { content = [], isError = false } = (result ?? {}) as ToolCallResult;
  const text = content
    .filter((part) => part.type === 'text' && part.text !== undefined)
    .map((part) => part.text)
    .join('\n');
  return { text, isError };
}

export class McpSession {
  private sessionId: string | null = null;
  private negotiatedVersion: string | null = null;
  private nextId = 1;

  constructor(
    private readonly url: string,
    private readonly token: string,
  ) {}

  private post(body: object, signal: AbortSignal): Promise<Response> {
    const headers = new Headers({
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${this.token}`,
      'Content-Type': 'application/json',
    });
    if (this.negotiatedVersion !== null) {
      headers.set('MCP-Protocol-Version', this.negotiatedVersion);
    }
    if (this.sessionId !== null) headers.set('Mcp-Session-Id', this.sessionId);
    return fetch(this.url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    });
  }

  private async request(
    method: string,
    params: object,
    signal: AbortSignal,
  ): Promise<{ result: unknown; response: Response }> {
    const id = this.nextId++;
    const response = await this.post(
      { jsonrpc: '2.0', id, method, params },
      signal,
    );
    if (!response.ok) {
      throw new McpError(`${method}: HTTP ${response.status}`, response.status);
    }
    const message = await responseMessage(response, id);
    if (message.error) {
      throw new McpError(`${method}: ${message.error.message}`);
    }
    return { result: message.result, response };
  }

  private async initialize(signal: AbortSignal): Promise<void> {
    this.sessionId = null;
    this.negotiatedVersion = null;
    const { result, response } = await this.request(
      'initialize',
      {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'privatemode-chat', version: '1' },
      },
      signal,
    );
    this.sessionId = response.headers.get('mcp-session-id');
    const { protocolVersion } = (result ?? {}) as { protocolVersion?: unknown };
    this.negotiatedVersion =
      typeof protocolVersion === 'string' ? protocolVersion : PROTOCOL_VERSION;
    const notified = await this.post(
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      signal,
    );
    if (!notified.ok) {
      this.negotiatedVersion = null;
      throw new McpError(
        `notifications/initialized: HTTP ${notified.status}`,
        notified.status,
      );
    }
  }

  async callTool(
    name: string,
    args: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<McpToolOutput> {
    if (this.negotiatedVersion === null) await this.initialize(signal);
    const params = { name, arguments: args };
    try {
      const { result } = await this.request('tools/call', params, signal);
      return toolOutput(result);
    } catch (error) {
      if (!(error instanceof McpError) || error.status !== 404) throw error;
      await this.initialize(signal);
      const { result } = await this.request('tools/call', params, signal);
      return toolOutput(result);
    }
  }
}
