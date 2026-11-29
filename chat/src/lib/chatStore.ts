import type OpenAI from 'openai';
import { get, writable } from 'svelte/store';
import type { PrivatemodeClient } from './clientStore';
import { translate } from './i18n';
import { deleteImages, loadImage, saveImage } from './imageStore';
import type { ReasoningEffort } from './models';
import { modelConfig } from './models';
import { showToast } from './toastStore';
import type { WebToolRequest } from './webSearch';

export interface AttachedFile {
  name: string;
  content: string;
  kind?: 'document' | 'audio-transcription';
}

export interface AttachedImage {
  id: string;
  name: string;
  /** May be empty before hydration from IndexedDB completes. */
  dataUrl: string;
}

/** Image reference as persisted in localStorage (without the data URL). */
type PersistedImage = Omit<AttachedImage, 'dataUrl'>;

interface MessageBase {
  id: string;
  content: string;
  reasoning?: string;
  thoughtDurationMs?: number;
  timestamp: number;
  attachedFiles?: AttachedFile[];
  isError?: boolean;
}

interface UserMessage extends MessageBase {
  role: 'user';
  attachedImages?: AttachedImage[];
}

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
}

export type ToolDecision = 'approve' | 'approveAll' | 'skip';

export type WebSearchMode = 'ask' | 'approved';

interface NonUserMessage extends MessageBase {
  role: 'assistant' | 'system';
  attachedImages?: never;
  toolSteps?: ToolStep[];
}

export type Message = UserMessage | NonUserMessage;
type NewMessage =
  | Omit<UserMessage, 'id' | 'timestamp'>
  | Omit<NonUserMessage, 'id' | 'timestamp'>;

export interface Chat {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
  lastUserMessageAt: number;
  isStreaming?: boolean;
  wordCount?: number;
  hasError?: boolean;
  modelId?: string;
  webSearch?: WebSearchMode;
}

export function countWords(text: string): number {
  return text
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0).length;
}

export interface SendOptions {
  client: PrivatemodeClient;
  chatId: string;
  modelId: string;
  userMessage: string;
  attachedFiles?: AttachedFile[];
  attachedImages?: AttachedImage[];
  systemPrompt?: string;
  reasoningEffort?: ReasoningEffort;
  thinkingToggle?: { paramName: string; enabled: boolean };
  tools?: ToolHarness;
  promptCacheSalt?: string;
  signal: AbortSignal;
}

export interface ToolHarness {
  definitions: OpenAI.ChatCompletionTool[];
  systemPrompt: string;
  parse: (name: string, rawArguments: string) => WebToolRequest | null;
  run: (request: WebToolRequest, signal: AbortSignal) => Promise<string>;
}

interface ToolCallDelta {
  index: number;
  id?: string;
  function?: { name?: string; arguments?: string };
}

const MAX_TOOL_ROUNDS = 8;

const TOOL_DECLINED =
  'The user declined this tool call. Answer without web access.';

function settleToolSteps(steps: ToolStep[]): ToolStep[] {
  return steps.map(
    (step): ToolStep =>
      step.status === 'pending'
        ? { ...step, status: 'declined' }
        : step.status === 'running'
          ? { ...step, status: 'failed' }
          : step,
  );
}

type ContentPart =
  OpenAI.ChatCompletionContentPartText | OpenAI.ChatCompletionContentPartImage;

type PrivatemodeChatCompletionCreateParams =
  OpenAI.ChatCompletionCreateParamsStreaming & {
    chat_template_kwargs?: Record<string, boolean>;
    cache_salt?: string;
  };

function textApiMessage(
  role: Message['role'],
  content: string,
): OpenAI.ChatCompletionMessageParam {
  switch (role) {
    case 'assistant':
      return { role, content };
    case 'system':
      return { role, content };
    case 'user':
      return { role, content };
  }
}

function buildApiMessages(
  messages: Message[],
  systemPrompt: string | undefined,
): OpenAI.ChatCompletionMessageParam[] {
  const result: OpenAI.ChatCompletionMessageParam[] = [];
  if (systemPrompt) {
    result.push({ role: 'system', content: systemPrompt });
  }
  for (const msg of messages) {
    if (msg.attachedFiles && msg.attachedFiles.length > 0) {
      for (const file of msg.attachedFiles) {
        const content =
          file.kind === 'audio-transcription'
            ? `The user attached an audio file named "${file.name}". The following is the speech-to-text transcription of that audio:\n\n${file.content}`
            : `[File: ${file.name}]\n\n${file.content}`;
        result.push(textApiMessage(msg.role, content));
      }
    }
    const hasImages = msg.attachedImages && msg.attachedImages.length > 0;
    if (hasImages) {
      const parts: ContentPart[] = [];
      for (const img of msg.attachedImages!) {
        parts.push({ type: 'image_url', image_url: { url: img.dataUrl } });
      }
      if (msg.content.trim()) {
        parts.push({ type: 'text', text: msg.content });
      }
      result.push({ role: 'user', content: parts });
    } else if (msg.content.trim()) {
      result.push(textApiMessage(msg.role, msg.content));
    }
  }
  return result;
}

function createChatStore() {
  const STORAGE_KEY = 'privatemode_chats';
  const CURRENT_CHAT_KEY = 'privatemode_current_chat';

  const calculateChatWordCount = (messages: Message[]): number => {
    return messages.reduce((total, msg) => {
      let count = countWords(msg.content);
      if (msg.attachedFiles) {
        count += msg.attachedFiles.reduce(
          (fileTotal, file) => fileTotal + countWords(file.content),
          0,
        );
      }
      return total + count;
    }, 0);
  };

  const loadChats = (): Chat[] => {
    if (typeof window === 'undefined') return [];
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return [];

    try {
      const chats = JSON.parse(stored) as Chat[];
      return chats.map((chat) => ({
        ...chat,
        isStreaming: false,
        lastUserMessageAt:
          chat.lastUserMessageAt ?? chat.updatedAt ?? chat.createdAt,
        messages: chat.messages.map((msg): Message => {
          if (msg.role !== 'user') {
            const { attachedImages, ...message } = msg as Omit<
              NonUserMessage,
              'attachedImages'
            > & { attachedImages?: AttachedImage[] };
            if (attachedImages && attachedImages.length > 0) {
              console.warn('Ignoring images attached to a non-user message.');
            }
            if (!message.toolSteps) return message;
            return {
              ...message,
              toolSteps: settleToolSteps(message.toolSteps),
            };
          }
          return {
            ...msg,
            attachedImages: msg.attachedImages?.map((img) => ({
              ...img,
              dataUrl: img.dataUrl ?? '',
            })),
          };
        }),
      }));
    } catch {
      console.error('Failed to parse stored chats, resetting');
      localStorage.removeItem(STORAGE_KEY);
      return [];
    }
  };

  const loadCurrentChatId = (): string | null => {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(CURRENT_CHAT_KEY);
  };

  const { subscribe, set, update } = writable<Chat[]>(loadChats());
  const currentChatId = writable<string | null>(loadCurrentChatId());

  /** Returns false if the chats didn't fit into localStorage. */
  const saveToStorage = (chats: Chat[]): boolean => {
    if (typeof window === 'undefined') return true;
    // Persist image data in IndexedDB and strip dataUrl from
    // localStorage to avoid exceeding its ~5 MB quota.
    const stripped = chats.map((chat) => ({
      ...chat,
      messages: chat.messages.map((msg) => {
        if (!msg.attachedImages || msg.attachedImages.length === 0) return msg;
        return {
          ...msg,
          attachedImages: msg.attachedImages.map(
            ({ dataUrl, ...rest }): PersistedImage => {
              saveImage(rest.id, dataUrl).catch((e) =>
                console.error('Failed to persist image to IndexedDB:', e),
              );
              return rest;
            },
          ),
        };
      }),
    }));
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stripped));
      return true;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'QuotaExceededError') {
        console.error('localStorage quota exceeded');
        showToast(translate('storage.full'), { type: 'error' });
        return false;
      }
      throw e;
    }
  };

  const pendingDecisions = new Map<string, (decision: ToolDecision) => void>();

  const awaitDecision = (
    stepId: string,
    signal: AbortSignal,
  ): Promise<ToolDecision> =>
    new Promise((resolve, reject) => {
      const abort = () => {
        pendingDecisions.delete(stepId);
        reject(new DOMException('Aborted', 'AbortError'));
      };
      if (signal.aborted) {
        abort();
        return;
      }
      signal.addEventListener('abort', abort, { once: true });
      pendingDecisions.set(stepId, (decision) => {
        signal.removeEventListener('abort', abort);
        pendingDecisions.delete(stepId);
        resolve(decision);
      });
    });

  const setWebSearch = (chatId: string, mode: WebSearchMode | null) => {
    update((chats) => {
      const updated = chats.map((chat) => {
        if (chat.id !== chatId) return chat;
        const next: Chat = { ...chat };
        if (mode === null) delete next.webSearch;
        else next.webSearch = mode;
        return next;
      });
      saveToStorage(updated);
      return updated;
    });
  };

  const saveCurrentChatId = (chatId: string | null) => {
    if (typeof window !== 'undefined') {
      if (chatId) {
        localStorage.setItem(CURRENT_CHAT_KEY, chatId);
      } else {
        localStorage.removeItem(CURRENT_CHAT_KEY);
      }
    }
  };

  const hydrateImages = async () => {
    const chats = get({ subscribe });
    let changed = false;
    const hydrated = await Promise.all(
      chats.map(async (chat) => ({
        ...chat,
        messages: await Promise.all(
          chat.messages.map(async (msg) => {
            if (!msg.attachedImages || msg.attachedImages.length === 0)
              return msg;
            const images = await Promise.all(
              msg.attachedImages.map(async (img) => {
                if (img.dataUrl) return img;
                const dataUrl = await loadImage(img.id);
                if (dataUrl) {
                  changed = true;
                  return { ...img, dataUrl };
                }
                return img;
              }),
            );
            return { ...msg, attachedImages: images };
          }),
        ),
      })),
    );
    if (changed) {
      set(hydrated);
    }
  };

  return {
    subscribe,
    hydrateImages,
    currentChatId: {
      subscribe: currentChatId.subscribe,
      set: (id: string | null) => {
        currentChatId.set(id);
        saveCurrentChatId(id);
      },
    },

    createChat: () => {
      const now = Date.now();
      const newChat: Chat = {
        id: crypto.randomUUID(),
        title: translate('storage.newChat'),
        messages: [],
        createdAt: now,
        updatedAt: now,
        lastUserMessageAt: now,
        wordCount: 0,
      };

      update((chats) => {
        const updated = [...chats, newChat];
        saveToStorage(updated);
        return updated;
      });

      currentChatId.set(newChat.id);
      saveCurrentChatId(newChat.id);

      return newChat.id;
    },

    addMessage: (chatId: string, message: NewMessage) => {
      const newMessage: Message = {
        ...message,
        id: crypto.randomUUID(),
        timestamp: Date.now(),
      };

      update((chats) => {
        const updated = chats.map((chat) => {
          if (chat.id === chatId) {
            const updatedMessages = [...chat.messages, newMessage];
            const now = Date.now();
            const updatedChat = {
              ...chat,
              messages: updatedMessages,
              updatedAt: now,
              lastUserMessageAt:
                message.role === 'user' ? now : chat.lastUserMessageAt,
              wordCount: calculateChatWordCount(updatedMessages),
            };

            if (chat.messages.length === 0 && message.role === 'user') {
              updatedChat.title =
                message.content.trim().slice(0, 50) ||
                message.attachedFiles?.[0]?.name ||
                message.attachedImages?.[0]?.name ||
                translate('storage.newChat');
            }

            return updatedChat;
          }
          return chat;
        });
        saveToStorage(updated);
        return updated;
      });

      return newMessage.id;
    },

    updateMessage: (
      chatId: string,
      messageId: string,
      content: string,
      reasoning?: string | null,
      thoughtDurationMs?: number | null,
      isError?: boolean,
    ) => {
      update((chats) => {
        const updated = chats.map((chat) => {
          if (chat.id === chatId) {
            const updatedMessages = chat.messages.map((msg) =>
              msg.id === messageId
                ? (() => {
                    const updatedMessage: Message = { ...msg, content };

                    if (reasoning !== undefined) {
                      if (reasoning === null) {
                        delete updatedMessage.reasoning;
                      } else {
                        updatedMessage.reasoning = reasoning;
                      }
                    }

                    if (thoughtDurationMs !== undefined) {
                      if (thoughtDurationMs === null) {
                        delete updatedMessage.thoughtDurationMs;
                      } else {
                        updatedMessage.thoughtDurationMs = thoughtDurationMs;
                      }
                    }

                    if (isError) {
                      updatedMessage.isError = true;
                    }

                    return updatedMessage;
                  })()
                : msg,
            );
            return {
              ...chat,
              messages: updatedMessages,
              updatedAt: Date.now(),
              wordCount: calculateChatWordCount(updatedMessages),
            };
          }
          return chat;
        });
        saveToStorage(updated);
        return updated;
      });
    },

    setStreaming: (chatId: string, isStreaming: boolean) => {
      update((chats) => {
        return chats.map((chat) => {
          if (chat.id === chatId) {
            return { ...chat, isStreaming };
          }
          return chat;
        });
      });
    },

    setModelId: (chatId: string, modelId: string) => {
      update((chats) => {
        const updated = chats.map((chat) => {
          if (chat.id === chatId && !chat.modelId) {
            return { ...chat, modelId };
          }
          return chat;
        });
        saveToStorage(updated);
        return updated;
      });
    },

    setWebSearch: (chatId: string, mode: WebSearchMode | null) => {
      setWebSearch(chatId, mode);
    },

    decideToolStep: (stepId: string, decision: ToolDecision) => {
      pendingDecisions.get(stepId)?.(decision);
    },

    setChatError: (chatId: string, hasError: boolean) => {
      update((chats) => {
        const updated = chats.map((chat) => {
          if (chat.id === chatId) {
            return { ...chat, hasError };
          }
          return chat;
        });
        saveToStorage(updated);
        return updated;
      });
    },

    renameChat: (chatId: string, newTitle: string) => {
      update((chats) => {
        const updated = chats.map((chat) => {
          if (chat.id === chatId) {
            return {
              ...chat,
              title: newTitle,
            };
          }
          return chat;
        });
        saveToStorage(updated);
        return updated;
      });
    },

    deleteChat: (chatId: string) => {
      const chats = get({ subscribe });
      const chat = chats.find((c) => c.id === chatId);
      if (chat) {
        const imageIds = chat.messages.flatMap(
          (msg) => msg.attachedImages?.map((img) => img.id) ?? [],
        );
        deleteImages(imageIds).catch((e) =>
          console.error('Failed to delete images from IndexedDB:', e),
        );
      }

      update((chats) => {
        const updated = chats.filter((c) => c.id !== chatId);
        saveToStorage(updated);
        return updated;
      });

      currentChatId.update((current) => {
        if (current === chatId) {
          saveCurrentChatId(null);
          return null;
        }
        return current;
      });
    },

    branchChat: (
      sourceChatId: string,
      atMessageId: string,
      includeMessage: boolean,
    ): { chatId: string; message: Message } | null => {
      const chats = get({ subscribe });
      const sourceChat = chats.find((c) => c.id === sourceChatId);
      if (!sourceChat) return null;

      const messageIndex = sourceChat.messages.findIndex(
        (m) => m.id === atMessageId,
      );
      if (messageIndex === -1) return null;

      const sourceMessage = sourceChat.messages[messageIndex];
      const sliceEnd = includeMessage ? messageIndex + 1 : messageIndex;

      const branchedMessages = sourceChat.messages
        .slice(0, sliceEnd)
        .filter((m) => !m.isError)
        .map((m): Message =>
          m.role === 'user'
            ? {
                ...m,
                id: crypto.randomUUID(),
                attachedImages: m.attachedImages?.map((img) => ({
                  ...img,
                  id: crypto.randomUUID(),
                })),
              }
            : { ...m, id: crypto.randomUUID() },
        );

      // A retired model has no config left. Don't carry it over, so the branch
      // can continue with a currently offered model instead of inheriting the
      // source chat's "model unavailable" state.
      const sourceModelId = sourceChat.modelId;
      const modelId =
        sourceModelId && Object.hasOwn(modelConfig, sourceModelId)
          ? sourceModelId
          : undefined;

      const now = Date.now();
      const newChat: Chat = {
        id: crypto.randomUUID(),
        title: `${sourceChat.title} (branch)`,
        messages: branchedMessages,
        createdAt: now,
        updatedAt: now,
        lastUserMessageAt: now,
        wordCount: calculateChatWordCount(branchedMessages),
        modelId,
      };

      let saved = false;
      update((chats) => {
        const updated = [...chats, newChat];
        saved = saveToStorage(updated);
        // Keep the in-memory list in sync with storage. Otherwise every later
        // save, including deleting chats to free up space, fails again because
        // the unpersisted branch is serialized along with everything else.
        return saved ? updated : chats;
      });
      if (!saved) return null;

      currentChatId.set(newChat.id);
      saveCurrentChatId(newChat.id);

      return { chatId: newChat.id, message: sourceMessage };
    },

    getChat: (chatId: string): Chat | undefined => {
      const chats = get({ subscribe });
      return chats.find((chat) => chat.id === chatId);
    },

    send: async function (options: SendOptions): Promise<void> {
      const {
        client,
        chatId,
        modelId,
        userMessage,
        attachedFiles,
        attachedImages,
        systemPrompt,
        reasoningEffort,
        thinkingToggle,
        tools,
        promptCacheSalt,
        signal,
      } = options;

      const now = Date.now();
      const userMsg: Message = {
        id: crypto.randomUUID(),
        role: 'user',
        content: userMessage,
        attachedFiles:
          attachedFiles && attachedFiles.length > 0 ? attachedFiles : undefined,
        attachedImages:
          attachedImages && attachedImages.length > 0
            ? attachedImages
            : undefined,
        timestamp: now,
      };
      const assistantMsg: Message = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: '',
        timestamp: now + 1,
      };

      update((chats) => {
        const updated = chats.map((chat) => {
          if (chat.id !== chatId) return chat;
          const updatedMessages = [...chat.messages, userMsg, assistantMsg];
          const titleSeed =
            chat.messages.length === 0
              ? userMessage.trim().slice(0, 50) ||
                attachedFiles?.[0]?.name ||
                attachedImages?.[0]?.name ||
                translate('storage.newChat')
              : chat.title;
          return {
            ...chat,
            title: titleSeed,
            modelId: chat.modelId ?? modelId,
            messages: updatedMessages,
            updatedAt: now,
            lastUserMessageAt: now,
            wordCount: calculateChatWordCount(updatedMessages),
            isStreaming: true,
          };
        });
        saveToStorage(updated);
        return updated;
      });

      const assistantMessageId = assistantMsg.id;
      const startedAt = Date.now();
      let accumulatedContent = '';
      let accumulatedReasoning = '';

      const updateAssistantMessage = (
        change: (message: Message) => Message,
      ) => {
        update((chats) => {
          const updated = chats.map((chat) => {
            if (chat.id !== chatId) return chat;
            const updatedMessages = chat.messages.map((m) =>
              m.id === assistantMessageId ? change(m) : m,
            );
            return {
              ...chat,
              messages: updatedMessages,
              updatedAt: Date.now(),
              wordCount: calculateChatWordCount(updatedMessages),
            };
          });
          saveToStorage(updated);
          return updated;
        });
      };

      const writeMessage = (
        content: string,
        reasoning: string,
        thoughtDurationMs?: number,
      ) => {
        updateAssistantMessage((m) => {
          const next: Message = { ...m, content };
          if (reasoning) next.reasoning = reasoning;
          else delete next.reasoning;
          if (thoughtDurationMs !== undefined) {
            next.thoughtDurationMs = thoughtDurationMs;
          }
          return next;
        });
      };

      const updateToolSteps = (change: (steps: ToolStep[]) => ToolStep[]) => {
        updateAssistantMessage((m) =>
          m.role === 'user'
            ? m
            : { ...m, toolSteps: change(m.toolSteps ?? []) },
        );
      };

      const setStepStatus = (stepId: string, status: ToolStepStatus) => {
        updateToolSteps((steps) =>
          steps.map((step) =>
            step.id === stepId ? { ...step, status } : step,
          ),
        );
      };

      let toolsOffered = false;
      let stepsAdded = false;

      const runToolCall = async (
        harness: ToolHarness,
        name: string,
        rawArguments: string,
      ): Promise<string> => {
        if (!toolsOffered) return TOOL_DECLINED;
        const request = harness.parse(name, rawArguments);
        if (request === null) return `The call of ${name} was invalid.`;
        const step: ToolStep = {
          id: crypto.randomUUID(),
          request,
          status: 'pending',
        };
        updateToolSteps((steps) => [...steps, step]);
        stepsAdded = true;
        const mode = get({ subscribe }).find((c) => c.id === chatId)?.webSearch;
        const decision =
          mode === 'approved'
            ? 'approve'
            : await awaitDecision(step.id, signal);
        if (decision === 'skip') {
          toolsOffered = false;
          setStepStatus(step.id, 'declined');
          return TOOL_DECLINED;
        }
        if (decision === 'approveAll') setWebSearch(chatId, 'approved');
        setStepStatus(step.id, 'running');
        try {
          const output = await harness.run(request, signal);
          setStepStatus(step.id, 'done');
          return output === '' ? 'No results.' : output;
        } catch (error) {
          if (signal.aborted) throw error;
          setStepStatus(step.id, 'failed');
          return `The tool failed: ${
            error instanceof Error ? error.message : String(error)
          }`;
        }
      };

      try {
        const chat = get({ subscribe }).find((c) => c.id === chatId);
        if (!chat) throw new Error(translate('error.chatNotFound'));
        const messagesToSend = chat.messages.filter(
          (m) => m.id !== assistantMessageId,
        );
        toolsOffered = tools !== undefined && chat.webSearch !== undefined;
        const apiMessages = buildApiMessages(
          messagesToSend,
          toolsOffered && tools
            ? [systemPrompt, tools.systemPrompt].filter(Boolean).join('\n\n')
            : systemPrompt,
        );

        const UPDATE_THROTTLE_MS = 100;
        let lastUpdate = 0;

        for (let round = 0; ; round++) {
          const offeredTools =
            toolsOffered && round < MAX_TOOL_ROUNDS ? tools : undefined;
          const requestBody: PrivatemodeChatCompletionCreateParams = {
            model: modelId,
            messages: apiMessages,
            stream: true,
          };
          if (offeredTools) {
            requestBody.tools = offeredTools.definitions;
          }
          if (promptCacheSalt) {
            requestBody.cache_salt = promptCacheSalt;
          }
          if (reasoningEffort) {
            requestBody.reasoning_effort = reasoningEffort;
          }
          if (thinkingToggle) {
            requestBody.chat_template_kwargs = {
              [thinkingToggle.paramName]: thinkingToggle.enabled,
            };
          }

          const stream = await client.chat.completions.create(requestBody, {
            signal,
          });
          const calls: { id: string; name: string; arguments: string }[] = [];
          let roundContent = '';
          for await (const chunk of stream) {
            const delta = chunk.choices[0]?.delta as
              | {
                  content?: string | null;
                  reasoning?: string | null;
                  tool_calls?: ToolCallDelta[];
                }
              | undefined;
            if (delta?.reasoning) accumulatedReasoning += delta.reasoning;
            if (delta?.content) {
              accumulatedContent += delta.content;
              roundContent += delta.content;
            }
            for (const part of delta?.tool_calls ?? []) {
              const call = (calls[part.index] ??= {
                id: '',
                name: '',
                arguments: '',
              });
              if (part.id) call.id = part.id;
              if (part.function?.name) call.name += part.function.name;
              if (part.function?.arguments) {
                call.arguments += part.function.arguments;
              }
            }
            if (delta?.content || delta?.reasoning) {
              const t = Date.now();
              if (t - lastUpdate >= UPDATE_THROTTLE_MS) {
                writeMessage(accumulatedContent, accumulatedReasoning);
                lastUpdate = t;
              }
            }
          }

          const toolCalls = calls
            .filter((call) => call !== undefined)
            .map((call) => ({
              id: call.id || crypto.randomUUID(),
              type: 'function' as const,
              function: { name: call.name, arguments: call.arguments },
            }));
          if (!offeredTools || toolCalls.length === 0) break;
          apiMessages.push({
            role: 'assistant',
            content: roundContent === '' ? null : roundContent,
            tool_calls: toolCalls,
          });
          for (const call of toolCalls) {
            apiMessages.push({
              role: 'tool',
              tool_call_id: call.id,
              content: await runToolCall(
                offeredTools,
                call.function.name,
                call.function.arguments,
              ),
            });
          }
          if (roundContent !== '') accumulatedContent += '\n\n';
        }

        const thoughtDurationMs =
          accumulatedReasoning.trim().length > 0
            ? Date.now() - startedAt
            : undefined;
        writeMessage(
          accumulatedContent.trimEnd(),
          accumulatedReasoning,
          thoughtDurationMs,
        );
      } catch (error) {
        if (
          signal.aborted ||
          (error instanceof Error && error.name === 'AbortError')
        ) {
          throw error;
        }
        let errorMessage = `${translate('chat.error')}: ${
          error instanceof Error ? error.message : translate('error.unknown')
        }`;
        if (
          error &&
          typeof error === 'object' &&
          'status' in error &&
          (error as { status: unknown }).status === 401
        ) {
          errorMessage += `\n\n${translate('error.apiKeyInvalidMarkdown')}`;
        }
        update((chats) => {
          const updated = chats.map((chat) => {
            if (chat.id !== chatId) return chat;
            const updatedMessages = chat.messages.map((m) => {
              if (m.id !== assistantMessageId) return m;
              const next: Message = {
                ...m,
                content: errorMessage,
                isError: true,
              };
              delete next.reasoning;
              delete next.thoughtDurationMs;
              return next;
            });
            return {
              ...chat,
              hasError: true,
              messages: updatedMessages,
              updatedAt: Date.now(),
              wordCount: calculateChatWordCount(updatedMessages),
            };
          });
          saveToStorage(updated);
          return updated;
        });
        throw error;
      } finally {
        if (stepsAdded) {
          updateToolSteps(settleToolSteps);
        }
        update((chats) =>
          chats.map((c) =>
            c.id === chatId ? { ...c, isStreaming: false } : c,
          ),
        );
      }
    },

    clear: () => {
      const chats = get({ subscribe });
      const imageIds = chats.flatMap((chat) =>
        chat.messages.flatMap(
          (msg) => msg.attachedImages?.map((img) => img.id) ?? [],
        ),
      );
      deleteImages(imageIds).catch((e) =>
        console.error('Failed to delete images from IndexedDB:', e),
      );
      set([]);
      saveToStorage([]);
      currentChatId.set(null);
      saveCurrentChatId(null);
    },
  };
}

export const chatStore = createChatStore();
