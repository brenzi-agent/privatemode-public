export interface VoiceRecording {
  stop: () => Promise<globalThis.File>;
  cancel: () => void;
}

export async function startVoiceRecording(): Promise<VoiceRecording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const release = () => {
    for (const track of stream.getTracks()) track.stop();
  };
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream);
  } catch (error) {
    release();
    throw error;
  }
  const chunks: Blob[] = [];
  recorder.addEventListener('dataavailable', (event) => chunks.push(event.data));
  const stopped = new Promise<void>((resolve) =>
    recorder.addEventListener('stop', () => resolve(), { once: true }),
  );
  const startedAt = new Date();
  recorder.start();
  return {
    stop: async () => {
      recorder.stop();
      await stopped;
      release();
      const type = recorder.mimeType.split(';')[0] || 'audio/webm';
      const time = startedAt.toTimeString().slice(0, 8).replaceAll(':', '-');
      return new File(chunks, `voice-recording-${time}.${type.split('/')[1]}`, {
        type,
      });
    },
    cancel: () => {
      recorder.stop();
      release();
    },
  };
}
