import { expect, test } from '@playwright/test';
import { startVoiceRecording } from '../src/lib/voiceRecording';

interface Microphone {
  stopped: boolean;
}

function installMicrophone(
  mimeType: string,
  failingRecorder = false,
): Microphone {
  const microphone = { stopped: false };
  const stream = {
    getTracks: () => [{ stop: () => (microphone.stopped = true) }],
  };
  class FakeRecorder extends EventTarget {
    readonly mimeType = mimeType;
    private recording = false;

    constructor() {
      super();
      if (failingRecorder) throw new Error('unsupported');
    }

    start() {
      this.recording = true;
    }

    stop() {
      if (!this.recording) return;
      this.recording = false;
      setTimeout(() => {
        this.dispatchEvent(
          Object.assign(new Event('dataavailable'), {
            data: new Blob(['voice']),
          }),
        );
        this.dispatchEvent(new Event('stop'));
      });
    }
  }
  Object.defineProperty(globalThis, 'navigator', {
    value: { mediaDevices: { getUserMedia: async () => stream } },
    configurable: true,
  });
  Object.defineProperty(globalThis, 'MediaRecorder', {
    value: FakeRecorder,
    configurable: true,
  });
  return microphone;
}

test('voice recordings return an audio file and release the microphone', async () => {
  const microphone = installMicrophone('audio/webm;codecs=opus');
  const recording = await startVoiceRecording();
  expect(microphone.stopped).toBe(false);

  const file = await recording.stop();

  expect(file.name).toMatch(/^voice-recording-\d{2}-\d{2}-\d{2}\.webm$/);
  expect(file.type).toBe('audio/webm');
  expect(await file.text()).toBe('voice');
  expect(microphone.stopped).toBe(true);
});

test('voice recordings name the file by the recorded format', async () => {
  installMicrophone('audio/mp4');
  const file = await (await startVoiceRecording()).stop();

  expect(file.name).toMatch(/\.mp4$/);
  expect(file.type).toBe('audio/mp4');
});

test('voice recordings release the microphone when cancelled', async () => {
  const microphone = installMicrophone('audio/ogg;codecs=opus');
  const recording = await startVoiceRecording();

  recording.cancel();

  expect(microphone.stopped).toBe(true);
});

test('voice recordings release the microphone when recording cannot start', async () => {
  const microphone = installMicrophone('audio/webm', true);

  await expect(startVoiceRecording()).rejects.toThrow('unsupported');
  expect(microphone.stopped).toBe(true);
});
