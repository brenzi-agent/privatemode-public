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
    busy,
    disabled,
    onRecorded,
    onError,
  }: {
    tooltip: string;
    busy: boolean;
    disabled: boolean;
    onRecorded: (file: globalThis.File) => void;
    onError: (error: unknown) => void;
  } = $props();

  type Recorder =
    | { state: 'idle' }
    | { state: 'starting' }
    | { state: 'recording'; recording: VoiceRecording; startedAt: number };

  let recorder = $state<Recorder>({ state: 'idle' });
  let now = $state(0);
  let ticker: ReturnType<typeof setInterval> | undefined;
  let destroyed = false;

  const seconds = $derived(
    recorder.state === 'recording'
      ? Math.floor((now - recorder.startedAt) / 1000)
      : 0,
  );
  const elapsed = $derived(
    `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
  );

  async function start() {
    recorder = { state: 'starting' };
    try {
      const recording = await startVoiceRecording();
      if (destroyed) {
        recording.cancel();
        return;
      }
      now = Date.now();
      recorder = { state: 'recording', recording, startedAt: now };
      ticker = setInterval(() => (now = Date.now()), 1000);
    } catch (error) {
      recorder = { state: 'idle' };
      onError(error);
    }
  }

  async function stop(recording: VoiceRecording) {
    clearInterval(ticker);
    recorder = { state: 'idle' };
    try {
      onRecorded(await recording.stop());
    } catch (error) {
      onError(error);
    }
  }

  onDestroy(() => {
    destroyed = true;
    clearInterval(ticker);
    if (recorder.state === 'recording') recorder.recording.cancel();
  });
</script>

{#if recorder.state === 'recording'}
  {@const recording = recorder.recording}
  <Tooltip text={$t('chat.stopRecording')}>
    <button
      class="record-button recording"
      type="button"
      aria-label={$t('chat.stopRecording')}
      onclick={() => stop(recording)}
    >
      <Square size={18} />
      <span>{elapsed}</span>
    </button>
  </Tooltip>
{:else}
  <Tooltip text={tooltip}>
    <button
      class="record-button"
      type="button"
      disabled={disabled || recorder.state === 'starting'}
      onclick={start}
    >
      <Mic size={18} />
      <span class="record-label"
        >{busy ? $t('chat.uploading') : $t('chat.recordVoice')}</span
      >
    </button>
  </Tooltip>
{/if}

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
