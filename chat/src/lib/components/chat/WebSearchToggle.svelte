<script lang="ts">
  import { Globe } from 'lucide-svelte';
  import Tooltip from '../common/Tooltip.svelte';
  import { t } from '#lib/i18n.js';

  let { allowed, onToggle }: { allowed: boolean; onToggle: () => void } =
    $props();

  const label = $derived(
    allowed ? $t('chat.webAccessAllowed') : $t('chat.webAccessAsk'),
  );
</script>

<Tooltip text={label}>
  <button
    class="web-search-toggle"
    class:allowed
    type="button"
    aria-label={label}
    aria-pressed={allowed}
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

  .web-search-toggle.allowed {
    color: var(--color-bg-surface);
    background: var(--color-accent);
  }
</style>
