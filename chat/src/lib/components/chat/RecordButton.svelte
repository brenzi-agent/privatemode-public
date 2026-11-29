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
    active = $bindable(false),
    onRecorded,
    onDiscarded,
    onError,
  }: {
    tooltip: string;
    disabled: boolean;
    active?: boolean;
    onRecorded: (file: globalThis.File) => void;
    onDiscarded: () => void;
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

  $effect(() => {
    active = phase.name !== 'idle';
  });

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
    if (phase.name !== 'recording') return;
    phase.recording.stop();
    onDiscarded();
  });
</script>

<Tooltip text={phase.name === 'recording' ? $t('chat.stopRecording') : tooltip}>
  <button
    class="attach-button"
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
      <span class="attach-label">{$t('chat.recordVoice')}</span>
    {/if}
  </button>
</Tooltip>
