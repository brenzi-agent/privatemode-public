import type OpenAI from 'openai';

const TIME_RANGES = ['day', 'week', 'month', 'year'] as const;
export type TimeRange = (typeof TIME_RANGES)[number];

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

export type ParsedWebToolCall =
  | { request: WebToolRequest }
  | { invalid: string };

const HIDDEN_CHARACTERS =
  /[\p{C}\p{Default_Ignorable_Code_Point}\p{Zl}\p{Zp}\u{2800}]|\p{M}{4,}/u;

function visibleText(
  value: unknown,
  field: string,
): { text: string } | { invalid: string } {
  if (typeof value !== 'string') return { invalid: `${field} must be text` };
  const text = value.normalize('NFC').replace(/\p{Zs}/gu, ' ').trim();
  if (text === '') return { invalid: `${field} must not be empty` };
  if (HIDDEN_CHARACTERS.test(text.normalize('NFD'))) {
    return {
      invalid: `${field} contains invisible or formatting characters; use plain text`,
    };
  }
  return { text };
}

function isTimeRange(value: unknown): value is TimeRange {
  return TIME_RANGES.some((range) => range === value);
}

function webUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  try {
    const { protocol, href } = new URL(value.trim());
    return protocol === 'http:' || protocol === 'https:' ? href : undefined;
  } catch {
    return undefined;
  }
}

export function parseWebToolCall(
  name: string,
  rawArguments: string,
): ParsedWebToolCall {
  let args: unknown;
  try {
    args = JSON.parse(rawArguments === '' ? '{}' : rawArguments);
  } catch {
    return { invalid: 'the arguments are not valid JSON' };
  }
  if (typeof args !== 'object' || args === null) {
    return { invalid: 'the arguments must be a JSON object' };
  }
  const fields = args as Record<string, unknown>;
  if (name === 'searxng_web_search') {
    const query = visibleText(fields.query, 'query');
    if ('invalid' in query) return query;
    const request: WebToolRequest = { tool: name, query: query.text };
    const timeRange = fields.time_range ?? undefined;
    if (timeRange !== undefined) {
      if (!isTimeRange(timeRange)) {
        return { invalid: `time_range must be one of ${TIME_RANGES.join(', ')}` };
      }
      request.timeRange = timeRange;
    }
    const languageField = fields.language ?? undefined;
    if (languageField !== undefined) {
      const language = visibleText(languageField, 'language');
      if ('invalid' in language) return language;
      request.language = language.text;
    }
    return { request };
  }
  if (name === 'web_url_read') {
    const url = webUrl(fields.url);
    if (url === undefined) return { invalid: 'url must be an http or https URL' };
    return { request: { tool: name, url } };
  }
  return { invalid: 'this tool does not exist' };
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
