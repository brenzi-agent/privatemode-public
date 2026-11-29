import type OpenAI from 'openai';

const TIME_RANGES = ['day', 'week', 'month', 'year'] as const;
type TimeRange = (typeof TIME_RANGES)[number];

export const TOOL_CALLING_TASK = 'tool_calling';

const SEARCH_RESULTS = 5;
const READ_MAX_CHARACTERS = 12000;

export type WebToolRequest =
  | {
      tool: 'searxng_web_search';
      query: string;
      timeRange?: TimeRange;
      language?: string;
    }
  | { tool: 'web_url_read'; url: string };

export const WEB_SEARCH_TOOLS: OpenAI.ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: 'searxng_web_search',
      description:
        'Search the web. Returns the title, URL and a snippet of each result.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'The search query.' },
          time_range: { type: 'string', enum: [...TIME_RANGES] },
          language: {
            type: 'string',
            description: 'Language code of the results, such as en or de.',
          },
        },
        required: ['query'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'web_url_read',
      description: 'Read a web page and return its text as Markdown.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'The http or https URL.' },
        },
        required: ['url'],
        additionalProperties: false,
      },
    },
  },
];

const HIDDEN_CHARACTERS =
  /[\p{C}\p{Default_Ignorable_Code_Point}\p{Zl}\p{Zp}]|\p{M}{4,}/u;

function visibleText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.normalize('NFC').replace(/\p{Zs}/gu, ' ').trim();
  return text !== '' && !HIDDEN_CHARACTERS.test(text.normalize('NFD'))
    ? text
    : undefined;
}

function isTimeRange(value: unknown): value is TimeRange {
  return TIME_RANGES.some((range) => range === value);
}

function webUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !URL.canParse(value.trim())) {
    return undefined;
  }
  const { protocol, href } = new URL(value.trim());
  return protocol === 'http:' || protocol === 'https:' ? href : undefined;
}

export function parseWebToolCall(
  name: string,
  rawArguments: string,
): WebToolRequest | null {
  let args: unknown;
  try {
    args = JSON.parse(rawArguments === '' ? '{}' : rawArguments);
  } catch {
    return null;
  }
  if (typeof args !== 'object' || args === null) return null;
  const fields = args as Record<string, unknown>;
  if (name === 'searxng_web_search') {
    const query = visibleText(fields.query);
    if (query === undefined) return null;
    const request: WebToolRequest = { tool: name, query };
    if (isTimeRange(fields.time_range)) request.timeRange = fields.time_range;
    const language = visibleText(fields.language);
    if (language !== undefined) request.language = language;
    return request;
  }
  if (name === 'web_url_read') {
    const url = webUrl(fields.url);
    return url === undefined ? null : { tool: name, url };
  }
  return null;
}

export function mcpArguments(request: WebToolRequest): Record<string, unknown> {
  if (request.tool === 'web_url_read') {
    return { url: request.url, maxLength: READ_MAX_CHARACTERS };
  }
  return {
    query: request.query,
    num_results: SEARCH_RESULTS,
    result_detail: 'compact',
    ...(request.timeRange && { time_range: request.timeRange }),
    ...(request.language && { language: request.language }),
  };
}
