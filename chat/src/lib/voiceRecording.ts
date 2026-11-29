const MAX_RECORDING_MS = 3600 * 1000;
const CHUNK_MS = 1000;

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
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    recorder.addEventListener('dataavailable', (event) =>
      chunks.push(event.data),
    );
    const startedAt = new Date();
    recorder.start(CHUNK_MS);
    const stop = () => {
      if (recorder.state !== 'inactive') recorder.stop();
      release();
    };
    const limit = setTimeout(stop, MAX_RECORDING_MS);
    const file = new Promise<globalThis.File>((resolve) =>
      recorder.addEventListener(
        'stop',
        () => {
          clearTimeout(limit);
          release();
          const type = recorder.mimeType.split(';')[0] || 'audio/webm';
          const time = startedAt.toTimeString().slice(0, 8).replaceAll(':', '-');
          const name = `voice-recording-${time}.${type.split('/')[1]}`;
          resolve(new File(chunks, name, { type }));
        },
        { once: true },
      ),
    );
    return { file, stop };
  } catch (error) {
    release();
    throw error;
  }
}
