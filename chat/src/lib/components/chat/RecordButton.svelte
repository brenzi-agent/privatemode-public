<script lang="ts">
  import { Mic, Square } from 'lucide-svelte';
  import { onDestroy } from 'svelte';
  import Tooltip from '../common/Tooltip.svelte';
  import { t } from '#lib/i18n.js';
  import {
    startVoiceRecording,
    unattachedRecordings,
    type VoiceRecording,
  } from '#lib/voiceRecording.js';

  let {
    tooltip,
    disabled,
    onRecordingChange,
    onRecorded,
    onError,
  }: {
    tooltip: string;
    disabled: boolean;
    onRecordingChange: (recording: boolean) => void;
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
  let attempts = 0;

  const seconds = $derived(
    phase.name === 'recording'
      ? Math.floor((now - phase.startedAt) / 1000)
      : 0,
  );
  const elapsed = $derived(
    `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
  );

  async function record() {
    const attempt = ++attempts;
    phase = { name: 'starting' };
    let recording: VoiceRecording;
    try {
      recording = await startVoiceRecording();
    } catch (error) {
      if (attempt !== attempts) return;
      phase = { name: 'idle' };
      if (!destroyed) onError(error);
      return;
    }
    if (destroyed || attempt !== attempts) {
      recording.stop();
      return;
    }
    now = Date.now();
    phase = { name: 'recording', recording, startedAt: now };
    onRecordingChange(true);
    ticker = setInterval(() => (now = Date.now()), 1000);
    const file = await recording.recorded;
    clearInterval(ticker);
    phase = { name: 'idle' };
    if (destroyed) {
      unattachedRecordings.update((files) => [...files, file]);
      return;
    }
    onRecordingChange(false);
    onRecorded(file);
  }

  function toggle() {
    if (phase.name === 'recording') {
      phase.recording.stop();
    } else if (phase.name === 'starting') {
      attempts++;
      phase = { name: 'idle' };
    } else {
      record();
    }
  }

  onDestroy(() => {
    destroyed = true;
    clearInterval(ticker);
    if (phase.name !== 'recording') return;
    phase.recording.stop();
    onRecordingChange(false);
  });
</script>

<Tooltip text={phase.name === 'recording' ? $t('chat.stopRecording') : tooltip}>
  <button
    class="attach-button"
    class:recording={phase.name === 'recording'}
    type="button"
    aria-label={phase.name === 'recording'
      ? `${$t('chat.stopRecording')} ${elapsed}`
      : undefined}
    aria-busy={phase.name === 'starting'}
    disabled={phase.name === 'idle' && disabled}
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
