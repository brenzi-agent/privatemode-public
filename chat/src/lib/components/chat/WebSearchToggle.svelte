<script lang="ts">
  import { Globe } from 'lucide-svelte';
  import Tooltip from '../common/Tooltip.svelte';
  import { t } from '#lib/i18n.js';

  let {
    active,
    disabled = false,
    onToggle,
  }: { active: boolean; disabled?: boolean; onToggle: () => void } = $props();

  const label = $derived(
    active ? $t('chat.webSearchOn') : $t('chat.webSearchOff'),
  );
</script>

<Tooltip text={label}>
  <button
    class="web-search-toggle"
    class:active
    type="button"
    {disabled}
    aria-label={label}
    aria-pressed={active}
    onclick={onToggle}
  >
    <Globe size={18} />
  </button>
</Tooltip>

<style>
  .web-search-toggle {
    background: none;
    border: none;
    cursor: pointer;
    display: flex;
    align-items: center;
    color: var(--color-text-secondary);
    transition: color 0.2s;
    height: 32px;
  }

  .web-search-toggle:hover {
    color: var(--color-text-primary);
  }

  .web-search-toggle.active {
    color: var(--color-accent);
  }

  .web-search-toggle:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
</style>
