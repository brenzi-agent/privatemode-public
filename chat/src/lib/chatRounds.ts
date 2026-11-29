import type OpenAI from 'openai';
import type { WebToolRequest } from './webTools';

export type ToolStepStatus =
  | 'pending'
  | 'running'
  | 'done'
  | 'declined'
  | 'failed';

export interface ToolStep {
  id: string;
  request: WebToolRequest;
  status: ToolStepStatus;
  error?: string;
}

export type ToolDecision = 'approve' | 'approveAll' | 'skip';

export type ChatRequest = OpenAI.ChatCompletionCreateParamsStreaming & {
  chat_template_kwargs?: Record<string, boolean>;
  cache_salt?: string;
};

type ChatDelta = OpenAI.ChatCompletionChunk.Choice.Delta & {
  reasoning?: string | null;
};

export interface WebTools {
  definitions: OpenAI.ChatCompletionTool[];
  parse: (name: string, rawArguments: string) => WebToolRequest | null;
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
  onSteps: (steps: ToolStep[]) => void;
  signal: AbortSignal;
}

export interface ChatRoundsResult {
  content: string;
  reasoning: string;
  generationMs: number;
}

export const MAX_TOOL_ROUNDS = 8;

const TOOL_DECLINED =
  'The user declined this tool call. Answer without web access.';

export function settleToolSteps(steps: ToolStep[]): ToolStep[] {
  return steps.map(
    (step): ToolStep =>
      step.status === 'pending'
        ? { ...step, status: 'declined' }
        : step.status === 'running'
          ? { ...step, status: 'failed' }
          : step,
  );
}

export async function runChatRounds(
  options: ChatRoundsOptions,
): Promise<ChatRoundsResult> {
  const { request, stream, tools, onText, onSteps, signal } = options;
  const messages = [...options.messages];
  let content = '';
  let reasoning = '';
  let generationMs = 0;
  let steps: ToolStep[] = [];
  let toolsAllowed = tools !== undefined;
  let allApproved = false;

  const setSteps = (next: ToolStep[]) => {
    steps = next;
    onSteps(steps);
  };

  const updateStep = (id: string, change: Partial<ToolStep>) => {
    setSteps(
      steps.map((step) => (step.id === id ? { ...step, ...change } : step)),
    );
  };

  const callTool = async (
    webTools: WebTools,
    name: string,
    rawArguments: string,
  ): Promise<string> => {
    if (!toolsAllowed) return TOOL_DECLINED;
    const parsed = webTools.parse(name, rawArguments);
    if (parsed === null) return `The call of ${name} was invalid.`;
    const step: ToolStep = {
      id: crypto.randomUUID(),
      request: parsed,
      status: 'pending',
    };
    setSteps([...steps, step]);
    const decision = allApproved
      ? 'approve'
      : await webTools.decide(step, signal);
    if (decision === 'approveAll') allApproved = true;
    if (decision === 'skip') {
      toolsAllowed = false;
      updateStep(step.id, { status: 'declined' });
      return TOOL_DECLINED;
    }
    updateStep(step.id, { status: 'running' });
    try {
      const output = await webTools.run(parsed, signal);
      updateStep(step.id, { status: 'done' });
      return output === '' ? 'No results.' : output;
    } catch (error) {
      if (signal.aborted) throw error;
      const message = error instanceof Error ? error.message : String(error);
      updateStep(step.id, { status: 'failed', error: message });
      return `The tool failed: ${message}`;
    }
  };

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
    for await (const chunk of await stream(body, signal)) {
      const delta = chunk.choices[0]?.delta as ChatDelta | undefined;
      if (delta?.reasoning) reasoning += delta.reasoning;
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
      if (delta?.content || delta?.reasoning) onText(content, reasoning);
    }
    generationMs += Date.now() - startedAt;

    const toolCalls = calls
      .filter((call) => call !== undefined)
      .map((call) => ({
        id: call.id || crypto.randomUUID(),
        type: 'function' as const,
        function: { name: call.name, arguments: call.arguments },
      }));
    if (!tools || !offerTools || toolCalls.length === 0) break;

    messages.push({
      role: 'assistant',
      content: roundContent === '' ? null : roundContent,
      tool_calls: toolCalls,
    });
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
  }

  return { content: content.trimEnd(), reasoning, generationMs };
}
