<script lang="ts">
  import { FileText, Search } from 'lucide-svelte';
  import { chatStore } from '#lib/chatStore.js';
  import type { ToolStep, ToolStepStatus } from '#lib/chatRounds.js';
  import { t } from '#lib/i18n.js';
  import type { TranslationKey } from '#lib/locales/en.js';
  import type { TimeRange } from '#lib/webTools.js';

  let { steps }: { steps: ToolStep[] } = $props();

  const TIME_RANGE_LABELS: Record<TimeRange, TranslationKey> = {
    day: 'webSearch.day',
    week: 'webSearch.week',
    month: 'webSearch.month',
    year: 'webSearch.year',
  };

  const STATUS_LABELS: Record<ToolStepStatus, TranslationKey> = {
    pending: 'webSearch.pending',
    running: 'webSearch.running',
    done: 'webSearch.done',
    declined: 'webSearch.declined',
    failed: 'webSearch.failed',
  };
</script>

<ul
  class="tool-steps"
  aria-label={$t('webSearch.steps')}
>
  {#each steps as step (step.id)}
    <li
      class="tool-step"
      data-status={step.status}
    >
      {#if step.request.tool === 'searxng_web_search'}
        <div class="tool-step-header">
          <Search
            size={14}
            aria-hidden="true"
          />
          <span class="tool-step-kind">{$t('webSearch.search')}</span>
          <span
            class="tool-step-status"
            role="status">{$t(STATUS_LABELS[step.status])}</span
          >
        </div>
        <p
          class="tool-step-target"
          id="tool-step-{step.id}"
        >
          {step.request.query}
        </p>
        {#if step.request.timeRange}
          <p class="tool-step-detail">
            {$t('webSearch.timeRange', {
              value: $t(TIME_RANGE_LABELS[step.request.timeRange]),
            })}
          </p>
        {/if}
        {#if step.request.language}
          <p class="tool-step-detail">
            {$t('webSearch.language', { value: step.request.language })}
          </p>
        {/if}
      {:else}
        <div class="tool-step-header">
          <FileText
            size={14}
            aria-hidden="true"
          />
          <span class="tool-step-kind">{$t('webSearch.read')}</span>
          <span
            class="tool-step-status"
            role="status">{$t(STATUS_LABELS[step.status])}</span
          >
        </div>
        <p
          class="tool-step-target"
          id="tool-step-{step.id}"
        >
          {step.request.url}
        </p>
      {/if}
      {#if step.status === 'failed'}
        <p class="tool-step-detail">{step.error}</p>
      {/if}
      {#if step.status === 'pending'}
        <div
          class="tool-step-actions"
          role="group"
          aria-labelledby="tool-step-{step.id}"
        >
          <button
            type="button"
            class="approve"
            onclick={() => chatStore.chooseToolStep(step.id, 'approve')}
          >
            {$t('webSearch.approve')}
          </button>
          <button
            type="button"
            onclick={() => chatStore.chooseToolStep(step.id, 'approveAll')}
          >
            {$t('webSearch.approveAll')}
          </button>
          <button
            type="button"
            onclick={() => chatStore.chooseToolStep(step.id, 'skip')}
          >
            {$t('webSearch.skip')}
          </button>
        </div>
      {/if}
    </li>
  {/each}
</ul>

<style>
  .tool-steps {
    list-style: none;
    margin: 0.75rem 0 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .tool-step {
    border: 1px solid var(--color-border);
    border-radius: 8px;
    padding: 0.5rem 0.75rem;
    font-size: 0.875rem;
  }

  .tool-step[data-status='pending'] {
    border-color: var(--color-accent);
  }

  .tool-step-header {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    color: var(--color-text-secondary);
  }

  .tool-step-kind {
    font-weight: 500;
    color: var(--color-text-primary);
  }

  .tool-step-status {
    margin-left: auto;
  }

  .tool-step-target {
    margin: 0.375rem 0 0 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-family: ui-monospace, monospace;
    color: var(--color-text-primary);
  }

  .tool-step-detail {
    margin: 0.25rem 0 0 0;
    color: var(--color-text-secondary);
    overflow-wrap: anywhere;
  }

  .tool-step-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }

  .tool-step-actions button {
    border: 1px solid var(--color-border);
    border-radius: 999px;
    padding: 0.25rem 0.75rem;
    background: var(--color-bg-surface);
    color: var(--color-text-primary);
    font: inherit;
    cursor: pointer;
  }

  .tool-step-actions button.approve {
    border-color: var(--color-accent);
    color: var(--color-accent);
  }

  .tool-step-actions button:hover {
    border-color: var(--color-accent);
  }
</style>
