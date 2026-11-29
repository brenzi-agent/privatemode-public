import { writable } from 'svelte/store';
import { MAX_AUDIO_FILE_SIZE_BYTES } from './transcriptionStore';

const MAX_RECORDING_MS = 59 * 60 * 1000;
const MAX_RECORDING_BYTES = MAX_AUDIO_FILE_SIZE_BYTES - 1024 * 1024;
const CHUNK_MS = 1000;
const STOP_TIMEOUT_MS = 2000;
const AUDIO_BITS_PER_SECOND = 32_000;

export const unattachedRecordings = writable<globalThis.File[]>([]);

export interface VoiceRecording {
  recorded: Promise<globalThis.File>;
  stop: () => void;
}

function keepScreenOn(): () => void {
  let lock: Promise<WakeLockSentinel | undefined> | undefined;
  const request = () => {
    lock = navigator.wakeLock?.request('screen').catch(() => undefined);
  };
  const requestWhenVisible = () => {
    if (document.visibilityState === 'visible') request();
  };
  request();
  document.addEventListener('visibilitychange', requestWhenVisible);
  return () => {
    document.removeEventListener('visibilitychange', requestWhenVisible);
    lock?.then((sentinel) => sentinel?.release());
  };
}

export async function startVoiceRecording(): Promise<VoiceRecording> {
  const releaseScreen = keepScreenOn();
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    releaseScreen();
    throw error;
  }
  const release = () => {
    for (const track of stream.getTracks()) track.stop();
    releaseScreen();
  };
  try {
    const recorder = new MediaRecorder(stream, {
      audioBitsPerSecond: AUDIO_BITS_PER_SECOND,
    });
    let resolveFile: (file: globalThis.File) => void = () => {};
    const recorded = new Promise<globalThis.File>((resolve) => {
      resolveFile = resolve;
    });
    const chunks: Blob[] = [];
    let recordedBytes = 0;
    let finished = false;
    const startedAt = new Date();

    function finish() {
      if (finished) return;
      finished = true;
      clearTimeout(limit);
      release();
      const type = recorder.mimeType.split(';')[0] || 'audio/webm';
      const time = startedAt.toTimeString().slice(0, 8).replaceAll(':', '-');
      const name = `voice-recording-${time}.${type.split('/')[1]}`;
      resolveFile(new File(chunks, name, { type }));
    }

    function stop() {
      if (recorder.state !== 'inactive') recorder.stop();
      setTimeout(finish, STOP_TIMEOUT_MS);
    }

    recorder.addEventListener('dataavailable', (event) => {
      chunks.push(event.data);
      recordedBytes += event.data.size;
      if (recordedBytes >= MAX_RECORDING_BYTES) stop();
    });
    recorder.addEventListener('stop', finish, { once: true });
    recorder.start(CHUNK_MS);
    const limit = setTimeout(stop, MAX_RECORDING_MS);
    return { recorded, stop };
  } catch (error) {
    release();
    throw error;
  }
}
