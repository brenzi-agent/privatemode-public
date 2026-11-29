const MAX_RECORDING_MS = 59 * 60 * 1000;
const CHUNK_MS = 1000;
const STOP_TIMEOUT_MS = 2000;
const AUDIO_BITS_PER_SECOND = 32_000;

export interface VoiceRecording {
  file: Promise<globalThis.File>;
  stop: () => void;
}

export async function startVoiceRecording(): Promise<VoiceRecording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const release = () => {
    for (const track of stream.getTracks()) track.stop();
  };
  try {
    const recorder = new MediaRecorder(stream, {
      audioBitsPerSecond: AUDIO_BITS_PER_SECOND,
    });
    const chunks: Blob[] = [];
    recorder.addEventListener('dataavailable', (event) =>
      chunks.push(event.data),
    );
    const startedAt = new Date();
    recorder.start(CHUNK_MS);
    const wakeLock = navigator.wakeLock
      ?.request('screen')
      .catch(() => undefined);

    let resolveFile: (file: globalThis.File) => void = () => {};
    const file = new Promise<globalThis.File>((resolve) => {
      resolveFile = resolve;
    });
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(limit);
      release();
      wakeLock?.then((lock) => lock?.release());
      const type = recorder.mimeType.split(';')[0] || 'audio/webm';
      const time = startedAt.toTimeString().slice(0, 8).replaceAll(':', '-');
      const name = `voice-recording-${time}.${type.split('/')[1]}`;
      resolveFile(new File(chunks, name, { type }));
    };
    const stop = () => {
      if (recorder.state !== 'inactive') recorder.stop();
      setTimeout(finish, STOP_TIMEOUT_MS);
    };
    recorder.addEventListener('stop', finish, { once: true });
    const limit = setTimeout(stop, MAX_RECORDING_MS);
    return { file, stop };
  } catch (error) {
    release();
    throw error;
  }
}
