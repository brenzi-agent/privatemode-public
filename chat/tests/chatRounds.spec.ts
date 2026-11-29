import { expect, test } from '@playwright/test';
import type OpenAI from 'openai';
import {
  answerSegments,
  runChatRounds,
  type AnswerPosition,
  type ChatRequest,
  type ToolDecision,
  type ToolStep,
  type WebTools,
} from '../src/lib/chatRounds';
import { WEB_SEARCH_TOOLS, parseWebToolCall } from '../src/lib/webTools';

type Delta = OpenAI.ChatCompletionChunk.Choice.Delta;

async function* replay(
  deltas: Delta[],
): AsyncIterable<OpenAI.ChatCompletionChunk> {
  for (const delta of deltas) {
    yield {
      choices: [{ index: 0, delta, finish_reason: null }],
    } as unknown as OpenAI.ChatCompletionChunk;
  }
}

function searchCalls(...queries: string[]): Delta {
  return {
    tool_calls: queries.map((query, index) => ({
      index,
      id: `call-${query}`,
      function: {
        name: 'searxng_web_search',
        arguments: JSON.stringify({ query }),
      },
    })),
  };
}

function searchCall(id: string, query: string): Delta {
  return {
    tool_calls: [
      {
        index: 0,
        id,
        function: {
          name: 'searxng_web_search',
          arguments: JSON.stringify({ query }),
        },
      },
    ],
  };
}

interface Harness {
  bodies: ChatRequest[];
  steps: ToolStep[];
  runs: string[];
  decisions: number;
  start: (
    decide: WebTools['decide'],
    signal?: AbortSignal,
  ) => ReturnType<typeof runChatRounds>;
}

function harness(rounds: Delta[][]): Harness {
  const state: Harness = {
    bodies: [],
    steps: [],
    runs: [],
    decisions: 0,
    start: (decide, signal = new AbortController().signal) =>
      runChatRounds({
        request: { model: 'test-model' },
        messages: [{ role: 'user', content: 'Question' }],
        stream: async (body) => {
          state.bodies.push(structuredClone(body));
          return replay(rounds[state.bodies.length - 1] ?? []);
        },
        tools: {
          definitions: WEB_SEARCH_TOOLS,
          parse: parseWebToolCall,
          run: async (request) => {
            state.runs.push(
              request.tool === 'searxng_web_search'
                ? request.query
                : request.url,
            );
            return `results for ${state.runs.length}`;
          },
          decide: (step, decisionSignal) => {
            state.decisions++;
            return decide(step, decisionSignal);
          },
        },
        onText: () => {},
        onRoundEnd: () => {},
        onSteps: (steps) => {
          state.steps = steps;
        },
        signal,
      }),
  };
  return state;
}

test('chat rounds run no web tool before its approval', async () => {
  const chat = harness([
    [searchCall('call-1', 'privatemode')],
    [{ content: 'Answer' }],
  ]);
  let approve: (decision: ToolDecision) => void = () => {};
  const answer = chat.start(
    () =>
      new Promise<ToolDecision>((resolve) => {
        approve = resolve;
      }),
  );

  await expect.poll(() => chat.steps.map((step) => step.status)).toEqual([
    'pending',
  ]);
  expect(chat.runs).toEqual([]);
  expect(chat.bodies).toHaveLength(1);

  approve('approve');
  const result = await answer;

  expect(chat.runs).toEqual(['privatemode']);
  expect(result.content).toBe('Answer');
  expect(chat.steps.map((step) => step.status)).toEqual(['done']);
  expect(chat.bodies[1].messages.at(-1)).toEqual({
    role: 'tool',
    tool_call_id: 'call-1',
    content: 'results for 1',
  });
});

test('chat rounds answer without tools after a skipped call', async () => {
  const chat = harness([
    [searchCall('call-1', 'first')],
    [{ content: 'Answer without search' }],
  ]);

  const result = await chat.start(async () => 'skip');

  expect(chat.runs).toEqual([]);
  expect(chat.steps.map((step) => step.status)).toEqual(['declined']);
  expect(result.content).toBe('Answer without search');
  expect(chat.bodies[1].tools).toEqual(WEB_SEARCH_TOOLS);
  expect(chat.bodies[1].tool_choice).toBe('none');
});

test('chat rounds ask for the decision of every call', async () => {
  const chat = harness([
    [searchCalls('first', 'second')],
    [searchCall('call-3', 'third')],
    [{ content: 'Answer' }],
  ]);

  await chat.start(async () => 'approve');

  expect(chat.decisions).toBe(3);
  expect(chat.runs).toEqual(['first', 'second', 'third']);
});

test('chat rounds run no further call of a round after a skipped call', async () => {
  const chat = harness([
    [searchCalls('first', 'second')],
    [{ content: 'Answer without search' }],
  ]);

  await chat.start(async () => 'skip');

  expect(chat.decisions).toBe(1);
  expect(chat.runs).toEqual([]);
  expect(chat.steps.map((step) => step.status)).toEqual(['declined']);
  expect(
    chat.bodies[1].messages
      .filter(
        (message): message is OpenAI.ChatCompletionToolMessageParam =>
          message.role === 'tool',
      )
      .map((message) => message.tool_call_id),
  ).toEqual(['call-first', 'call-second']);
  expect(chat.bodies[1].tool_choice).toBe('none');
});

test('chat rounds run nothing when the answer is stopped during approval', async () => {
  const chat = harness([[searchCall('call-1', 'privatemode')]]);
  const controller = new AbortController();
  const answer = chat.start(
    (_step, signal) =>
      new Promise<ToolDecision>((_resolve, reject) => {
        signal.addEventListener('abort', () =>
          reject(new DOMException('Aborted', 'AbortError')),
        );
      }),
    controller.signal,
  );

  await expect.poll(() => chat.steps.length).toBe(1);
  controller.abort();

  await expect(answer).rejects.toThrow('Aborted');
  expect(chat.runs).toEqual([]);
  expect(chat.steps.map((step) => step.status)).toEqual(['declined']);
});

test('web tool calls reject hidden characters and normalize addresses', () => {
  for (const hidden of [
    '\\u200b',
    '\\u202e',
    '\\u034f',
    '\\u115f',
    '\\u17b4',
    '\\u3164',
    '\\uffa0',
    '\\u2028',
    '\\u2800',
    '\\u0301\\u0301\\u0301\\u0301',
  ]) {
    expect(
      parseWebToolCall('searxng_web_search', `{"query":"a${hidden}b"}`),
    ).toEqual({
      invalid:
        'query contains invisible or formatting characters; use plain text',
    });
  }
  expect(
    parseWebToolCall(
      'searxng_web_search',
      '{"query":"cafe\\u0301\\u00a0news\\u3000today"}',
    ),
  ).toEqual({
    request: { tool: 'searxng_web_search', query: 'café news today' },
  });
  expect(
    parseWebToolCall(
      'searxng_web_search',
      '{"query":" news ","time_range":"week","language":"de"}',
    ),
  ).toEqual({
    request: {
      tool: 'searxng_web_search',
      query: 'news',
      timeRange: 'week',
      language: 'de',
    },
  });
  expect(
    parseWebToolCall('searxng_web_search', '{"query":"x","time_range":"ever"}'),
  ).toEqual({ invalid: 'time_range must be one of day, week, month, year' });
  expect(
    parseWebToolCall(
      'searxng_web_search',
      '{"query":"x","time_range":null,"language":null}',
    ),
  ).toEqual({ request: { tool: 'searxng_web_search', query: 'x' } });
  expect(
    parseWebToolCall('web_url_read', '{"url":"https://exämple.org/a b"}'),
  ).toEqual({
    request: { tool: 'web_url_read', url: 'https://xn--exmple-cua.org/a%20b' },
  });
  expect(
    parseWebToolCall('web_url_read', '{"url":"javascript:alert(1)"}'),
  ).toEqual({ invalid: 'url must be an http or https URL' });
  expect(parseWebToolCall('searxng_instance_info', '{}')).toEqual({
    invalid: 'this tool does not exist',
  });
});

test('chat rounds return the reasoning of a tool round to the model', async () => {
  const chat = harness([
    [
      { reasoning: 'Need current data.' } as unknown as Delta,
      searchCall('call-1', 'q'),
    ],
    [{ content: 'Answer' }],
  ]);

  await chat.start(async () => 'approve');

  expect(chat.bodies[1].messages.at(-2)).toMatchObject({
    role: 'assistant',
    reasoning: 'Need current data.',
  });
});

test('chat rounds record where in the answer each web step happens', async () => {
  const chat = harness([
    [
      { reasoning: 'Plan' } as unknown as Delta,
      { content: 'Let me check.' },
      searchCall('call-1', 'q'),
    ],
    [{ content: 'Answer' }],
  ]);

  await chat.start(async () => 'approve');

  expect(chat.steps[0].at).toEqual({ content: 13, reasoning: 4 });
});

test('answer segments put the thoughts and text of each round before its web steps', () => {
  const step = (id: string, at?: AnswerPosition): ToolStep => ({
    id,
    request: { tool: 'searxng_web_search', query: id },
    status: 'done',
    ...(at && { at }),
  });
  const first = step('first', { content: 13, reasoning: 4 });
  const second = step('second', { content: 13, reasoning: 4 });

  expect(
    answerSegments('Let me check.\n\nAnswer', 'Plan\n\nRead results', [
      first,
      second,
    ]),
  ).toEqual([
    { reasoning: 'Plan', content: 'Let me check.', steps: [first, second] },
    { reasoning: '\n\nRead results', content: '\n\nAnswer', steps: [] },
  ]);

  const unplaced = step('unplaced');
  expect(answerSegments('Answer', '', [unplaced])).toEqual([
    { reasoning: '', content: '', steps: [unplaced] },
    { reasoning: '', content: 'Answer', steps: [] },
  ]);
});
