<script lang="ts">
  import { Mic, Square } from 'lucide-svelte';
  import { onDestroy } from 'svelte';
  import Tooltip from '../common/Tooltip.svelte';
  import { t } from '#lib/i18n.js';
  import {
    startVoiceRecording,
    type VoiceRecording,
  } from '#lib/voiceRecording.js';

  let {
    tooltip,
    disabled,
    onRecorded,
    onError,
  }: {
    tooltip: string;
    disabled: boolean;
    onRecorded: (file: globalThis.File) => void;
    onError: (error: unknown) => void;
  } = $props();

  type Phase =
    | { name: 'idle' }
    | { name: 'starting' }
    | { name: 'recording'; recording: VoiceRecording; startedAt: number };

  let phase = $state<Phase>({ name: 'idle' });
  let now = $state(0);
  let ticker: ReturnType<typeof setInterval> | undefined;
  let destroyed = false;

  const seconds = $derived(
    phase.name === 'recording'
      ? Math.floor((now - phase.startedAt) / 1000)
      : 0,
  );
  const elapsed = $derived(
    `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
  );

  async function record() {
    phase = { name: 'starting' };
    let recording: VoiceRecording;
    try {
      recording = await startVoiceRecording();
    } catch (error) {
      phase = { name: 'idle' };
      if (!destroyed) onError(error);
      return;
    }
    if (destroyed) {
      recording.stop();
      return;
    }
    now = Date.now();
    phase = { name: 'recording', recording, startedAt: now };
    ticker = setInterval(() => (now = Date.now()), 1000);
    const file = await recording.file;
    clearInterval(ticker);
    phase = { name: 'idle' };
    if (!destroyed) onRecorded(file);
  }

  function toggle() {
    if (phase.name === 'recording') phase.recording.stop();
    else record();
  }

  onDestroy(() => {
    destroyed = true;
    clearInterval(ticker);
    if (phase.name === 'recording') phase.recording.stop();
  });
</script>

<Tooltip text={phase.name === 'recording' ? $t('chat.stopRecording') : tooltip}>
  <button
    class="record-button"
    class:recording={phase.name === 'recording'}
    type="button"
    aria-label={phase.name === 'recording'
      ? $t('chat.stopRecording')
      : undefined}
    disabled={phase.name === 'starting' || (phase.name === 'idle' && disabled)}
    onclick={toggle}
  >
    {#if phase.name === 'recording'}
      <Square size={18} />
      <span>{elapsed}</span>
    {:else}
      <Mic size={18} />
      <span class="record-label">{$t('chat.recordVoice')}</span>
    {/if}
  </button>
</Tooltip>

<style>
  .record-button {
    background: none;
    border: none;
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    color: var(--color-text-secondary);
    transition: color 0.2s;
    font-size: 0.875rem;
    height: 32px;
  }

  .record-button:hover {
    color: var(--color-text-primary);
  }

  .record-button.recording {
    color: var(--color-danger-text);
    font-variant-numeric: tabular-nums;
  }

  .record-button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  @media (max-width: 768px) {
    .record-label {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }
  }
</style>
