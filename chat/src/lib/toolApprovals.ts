import type { ToolDecision, ToolStep } from './chatRounds';

export type ApprovalChoice = ToolDecision | 'approveAll';

export interface AlwaysAllowedStore {
  isAlwaysAllowed: (chatId: string) => boolean;
  saveAlwaysAllowed: (chatId: string, allowed: boolean) => void;
}

export interface ToolApprovals {
  decide: (
    chatId: string,
    step: ToolStep,
    signal: AbortSignal,
  ) => Promise<ToolDecision>;
  choose: (stepId: string, choice: ApprovalChoice) => void;
  setAlwaysAllowed: (chatId: string, allowed: boolean) => void;
}

interface PendingApproval {
  chatId: string;
  resolve: (decision: ToolDecision) => void;
}

export function createToolApprovals(store: AlwaysAllowedStore): ToolApprovals {
  const pending = new Map<string, PendingApproval>();

  const setAlwaysAllowed = (chatId: string, allowed: boolean) => {
    store.saveAlwaysAllowed(chatId, allowed);
    if (!allowed) return;
    for (const approval of [...pending.values()]) {
      if (approval.chatId === chatId) approval.resolve('approve');
    }
  };

  const decide = (
    chatId: string,
    step: ToolStep,
    signal: AbortSignal,
  ): Promise<ToolDecision> => {
    if (store.isAlwaysAllowed(chatId)) return Promise.resolve('approve');
    return new Promise((resolve, reject) => {
      const abort = () => {
        pending.delete(step.id);
        reject(new DOMException('Aborted', 'AbortError'));
      };
      if (signal.aborted) {
        abort();
        return;
      }
      signal.addEventListener('abort', abort, { once: true });
      pending.set(step.id, {
        chatId,
        resolve: (decision) => {
          signal.removeEventListener('abort', abort);
          pending.delete(step.id);
          resolve(decision);
        },
      });
    });
  };

  const choose = (stepId: string, choice: ApprovalChoice) => {
    const approval = pending.get(stepId);
    if (!approval) return;
    if (choice === 'approveAll') setAlwaysAllowed(approval.chatId, true);
    else approval.resolve(choice);
  };

  return { decide, choose, setAlwaysAllowed };
}
