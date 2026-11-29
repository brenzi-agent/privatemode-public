import { expect, test } from '@playwright/test';
import type { ToolDecision, ToolStep } from '../src/lib/chatRounds';
import { createToolApprovals } from '../src/lib/toolApprovals';

const WAITING = 'waiting';

function approvalsWithMemory() {
  const allowed = new Set<string>();
  const approvals = createToolApprovals({
    isAlwaysAllowed: (chatId) => allowed.has(chatId),
    saveAlwaysAllowed: (chatId, allow) => {
      if (allow) allowed.add(chatId);
      else allowed.delete(chatId);
    },
  });
  return { allowed, approvals };
}

function pendingStep(id: string): ToolStep {
  return {
    id,
    request: { tool: 'searxng_web_search', query: 'privatemode' },
    status: 'pending',
  };
}

function stateOf(
  decision: Promise<ToolDecision>,
): Promise<ToolDecision | typeof WAITING> {
  return Promise.race([
    decision,
    new Promise<typeof WAITING>((resolve) =>
      setTimeout(() => resolve(WAITING), 20),
    ),
  ]);
}

test('tool approvals approve at once in a chat that always allows them', async () => {
  const { allowed, approvals } = approvalsWithMemory();
  allowed.add('chat');

  const decision = approvals.decide(
    'chat',
    pendingStep('a'),
    new AbortController().signal,
  );

  expect(await stateOf(decision)).toBe('approve');
});

test('tool approvals wait for the card in a chat that asks', async () => {
  const { approvals } = approvalsWithMemory();
  const signal = new AbortController().signal;
  const approved = approvals.decide('chat', pendingStep('a'), signal);
  const skipped = approvals.decide('chat', pendingStep('b'), signal);

  expect(await stateOf(approved)).toBe(WAITING);
  approvals.choose('a', 'approve');
  approvals.choose('b', 'skip');

  expect(await approved).toBe('approve');
  expect(await skipped).toBe('skip');
});

test('tool approvals always allow only the chat whose card says so', async () => {
  const { allowed, approvals } = approvalsWithMemory();
  const signal = new AbortController().signal;
  const first = approvals.decide('first', pendingStep('a'), signal);
  const second = approvals.decide('second', pendingStep('b'), signal);

  approvals.choose('a', 'approveAll');

  expect(await first).toBe('approve');
  expect(await stateOf(second)).toBe(WAITING);
  expect([...allowed]).toEqual(['first']);
});

test('tool approvals follow the globe while a call waits', async () => {
  const { approvals } = approvalsWithMemory();
  const signal = new AbortController().signal;
  const waiting = approvals.decide('chat', pendingStep('a'), signal);

  approvals.setAlwaysAllowed('chat', true);
  expect(await waiting).toBe('approve');

  approvals.setAlwaysAllowed('chat', false);
  const next = approvals.decide('chat', pendingStep('b'), signal);
  expect(await stateOf(next)).toBe(WAITING);
});

test('tool approvals end a waiting call when the answer stops', async () => {
  const { approvals } = approvalsWithMemory();
  const controller = new AbortController();
  const waiting = approvals.decide('chat', pendingStep('a'), controller.signal);

  controller.abort();

  await expect(waiting).rejects.toThrow('Aborted');
  approvals.choose('a', 'approve');
});
