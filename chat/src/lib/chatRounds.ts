import type OpenAI from 'openai';
import type { ParsedWebToolCall, WebToolRequest } from './webTools';

type StatusWithoutError = 'pending' | 'running' | 'done' | 'declined';

export interface AnswerPosition {
  content: number;
  reasoning: number;
}

export type ToolStep = {
  id: string;
  request: WebToolRequest;
  at?: AnswerPosition;
} & ({ status: StatusWithoutError } | { status: 'failed'; error: string });

export interface AnswerSegment {
  reasoning: string;
  content: string;
  steps: ToolStep[];
}

export type ToolStepStatus = ToolStep['status'];

export type ToolDecision = 'approve' | 'skip';

export type ChatRequest = OpenAI.ChatCompletionCreateParamsStreaming & {
  chat_template_kwargs?: Record<string, boolean>;
  cache_salt?: string;
};

type ChatDelta = OpenAI.ChatCompletionChunk.Choice.Delta & {
  reasoning?: string | null;
};

type ToolCallMessage = OpenAI.ChatCompletionAssistantMessageParam & {
  reasoning?: string;
};

export interface WebTools {
  definitions: OpenAI.ChatCompletionTool[];
  parse: (name: string, rawArguments: string) => ParsedWebToolCall;
  run: (request: WebToolRequest, signal: AbortSignal) => Promise<string>;
  decide: (step: ToolStep, signal: AbortSignal) => Promise<ToolDecision>;
}

export interface ChatRoundsOptions {
  request: Omit<ChatRequest, 'messages' | 'stream' | 'tools' | 'tool_choice'>;
  messages: OpenAI.ChatCompletionMessageParam[];
  stream: (
    request: ChatRequest,
    signal: AbortSignal,
  ) => Promise<AsyncIterable<OpenAI.ChatCompletionChunk>>;
  tools?: WebTools;
  onText: (content: string, reasoning: string) => void;
  onRoundEnd: (content: string, reasoning: string) => void;
  onSteps: (steps: ToolStep[]) => void;
  signal: AbortSignal;
}

export interface ChatRoundsResult {
  content: string;
  reasoning: string;
  generationMs: number;
}

const MAX_TOOL_ROUNDS = 8;

const TOOL_DECLINED =
  'The user declined this tool call. Answer without web access.';

const STOPPED = 'Stopped before it finished.';

export function settleToolSteps(steps: ToolStep[]): ToolStep[] {
  return steps.map(
    (step): ToolStep =>
      step.status === 'pending'
        ? { ...step, status: 'declined' }
        : step.status === 'running'
          ? { ...step, status: 'failed', error: STOPPED }
          : step,
  );
}

export function answerSegments(
  content: string,
  reasoning: string,
  steps: ToolStep[],
): AnswerSegment[] {
  const segments: AnswerSegment[] = [];
  let start: AnswerPosition = { content: 0, reasoning: 0 };
  for (const step of steps) {
    const at = step.at ?? start;
    const previous = segments.at(-1);
    if (
      previous &&
      at.content === start.content &&
      at.reasoning === start.reasoning
    ) {
      previous.steps.push(step);
      continue;
    }
    segments.push({
      reasoning: reasoning.slice(start.reasoning, at.reasoning),
      content: content.slice(start.content, at.content),
      steps: [step],
    });
    start = at;
  }
  segments.push({
    reasoning: reasoning.slice(start.reasoning),
    content: content.slice(start.content),
    steps: [],
  });
  return segments;
}

export async function runChatRounds(
  options: ChatRoundsOptions,
): Promise<ChatRoundsResult> {
  const { request, stream, tools, onText, onRoundEnd, onSteps, signal } =
    options;
  const messages = [...options.messages];
  let content = '';
  let reasoning = '';
  let generationMs = 0;
  let steps: ToolStep[] = [];
  let toolsAllowed = tools !== undefined;

  const replaceStep = (next: ToolStep) => {
    steps = steps.map((step) => (step.id === next.id ? next : step));
    onSteps(steps);
  };

  const callTool = async (
    webTools: WebTools,
    name: string,
    rawArguments: string,
  ): Promise<string> => {
    if (!toolsAllowed) return TOOL_DECLINED;
    const parsed = webTools.parse(name, rawArguments);
    if ('invalid' in parsed) {
      return `The call of ${name} was refused: ${parsed.invalid}.`;
    }
    const step = {
      id: crypto.randomUUID(),
      request: parsed.request,
      at: { content: content.length, reasoning: reasoning.length },
    };
    const pending: ToolStep = { ...step, status: 'pending' };
    steps = [...steps, pending];
    onSteps(steps);
    if ((await webTools.decide(pending, signal)) === 'skip') {
      toolsAllowed = false;
      replaceStep({ ...step, status: 'declined' });
      return TOOL_DECLINED;
    }
    replaceStep({ ...step, status: 'running' });
    try {
      const output = await webTools.run(parsed.request, signal);
      replaceStep({ ...step, status: 'done' });
      return output === '' ? 'No results.' : output;
    } catch (error) {
      if (signal.aborted) throw error;
      const message = error instanceof Error ? error.message : String(error);
      replaceStep({ ...step, status: 'failed', error: message });
      return `The tool failed: ${message}`;
    }
  };

  try {
    for (let round = 0; ; round++) {
      const offerTools = toolsAllowed && round < MAX_TOOL_ROUNDS;
      const body: ChatRequest = { ...request, messages, stream: true };
      if (tools) {
        body.tools = tools.definitions;
        if (!offerTools) body.tool_choice = 'none';
      }

      const startedAt = Date.now();
      const calls: { id: string; name: string; arguments: string }[] = [];
      let roundContent = '';
      let roundReasoning = '';
      for await (const chunk of await stream(body, signal)) {
        const delta = chunk.choices[0]?.delta as ChatDelta | undefined;
        if (delta?.reasoning) {
          reasoning += delta.reasoning;
          roundReasoning += delta.reasoning;
        }
        if (delta?.content) {
          content += delta.content;
          roundContent += delta.content;
        }
        for (const part of delta?.tool_calls ?? []) {
          const call = (calls[part.index] ??= {
            id: '',
            name: '',
            arguments: '',
          });
          if (part.id) call.id = part.id;
          if (part.function?.name) call.name = part.function.name;
          if (part.function?.arguments) {
            call.arguments += part.function.arguments;
          }
        }
        if (delta?.content || delta?.reasoning) {
          onText(content, reasoning);
        }
      }
      generationMs += Date.now() - startedAt;
      onRoundEnd(content, reasoning);

      const toolCalls = calls
        .filter((call) => call !== undefined)
        .map((call) => ({
          id: call.id || crypto.randomUUID(),
          type: 'function' as const,
          function: { name: call.name, arguments: call.arguments },
        }));
      if (!tools || !offerTools || toolCalls.length === 0) break;

      const toolCallMessage: ToolCallMessage = {
        role: 'assistant',
        content: roundContent === '' ? null : roundContent,
        tool_calls: toolCalls,
      };
      if (roundReasoning !== '') toolCallMessage.reasoning = roundReasoning;
      messages.push(toolCallMessage);
      for (const call of toolCalls) {
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: await callTool(
            tools,
            call.function.name,
            call.function.arguments,
          ),
        });
      }
      if (roundContent !== '') content += '\n\n';
      if (roundReasoning !== '') reasoning += '\n\n';
    }
  } catch (error) {
    if (steps.length > 0) onSteps(settleToolSteps(steps));
    throw error;
  }

  return {
    content: content.trimEnd(),
    reasoning: reasoning.trimEnd(),
    generationMs,
  };
}
