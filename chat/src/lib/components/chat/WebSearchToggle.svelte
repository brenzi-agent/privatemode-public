<script lang="ts">
  import { Globe } from 'lucide-svelte';
  import Tooltip from '../common/Tooltip.svelte';
  import { t } from '#lib/i18n.js';
  import type { WebSearchState } from '#lib/searchStore.js';

  let {
    state,
    disabled = false,
    onToggle,
  }: {
    state: WebSearchState;
    disabled?: boolean;
    onToggle: () => void;
  } = $props();

  const label = $derived(
    state === 'off'
      ? $t('chat.webSearchOff')
      : state === 'ask'
        ? $t('chat.webSearchOn')
        : $t('chat.webSearchAuto'),
  );
</script>

<Tooltip text={label}>
  <button
    class="web-search-toggle"
    class:active={state !== 'off'}
    class:auto={state === 'auto'}
    type="button"
    {disabled}
    aria-label={label}
    aria-pressed={state !== 'off'}
    onclick={onToggle}
  >
    <Globe size={18} />
  </button>
</Tooltip>

<style>
  .web-search-toggle {
    background: none;
    border: none;
    border-radius: 999px;
    cursor: pointer;
    display: flex;
    align-items: center;
    color: var(--color-text-secondary);
    transition: color 0.2s;
    height: 32px;
    padding: 0 6px;
  }

  .web-search-toggle:hover {
    color: var(--color-text-primary);
  }

  .web-search-toggle.active {
    color: var(--color-accent);
  }

  .web-search-toggle.auto {
    color: var(--color-bg-surface);
    background: var(--color-accent);
  }

  .web-search-toggle:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
</style>
