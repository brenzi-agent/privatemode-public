import { expect, test } from '@playwright/test';
import { startVoiceRecording } from '../src/lib/voiceRecording';

interface Microphone {
  stopped: boolean;
  recorder?: { endByItself: () => void };
}

const realNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
const realRecorder = Object.getOwnPropertyDescriptor(
  globalThis,
  'MediaRecorder',
);

test.afterEach(() => {
  for (const [name, descriptor] of [
    ['navigator', realNavigator],
    ['MediaRecorder', realRecorder],
  ] as const) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

function installMicrophone(
  mimeType: string,
  failure?: 'constructor' | 'start' | 'silentStop',
): Microphone {
  const microphone: Microphone = { stopped: false };
  const stream = {
    getTracks: () => [{ stop: () => (microphone.stopped = true) }],
  };
  class FakeRecorder extends EventTarget {
    readonly mimeType = mimeType;
    state: 'inactive' | 'recording' = 'inactive';

    constructor() {
      super();
      if (failure === 'constructor') throw new Error('unsupported');
      microphone.recorder = { endByItself: () => this.stop() };
    }

    start() {
      if (failure === 'start') throw new Error('cannot record');
      this.state = 'recording';
    }

    stop() {
      if (this.state === 'inactive') throw new Error('already inactive');
      this.state = 'inactive';
      if (failure === 'silentStop') return;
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

  recording.stop();
  const file = await recording.file;

  expect(microphone.stopped).toBe(true);
  expect(file.name).toMatch(/^voice-recording-\d{2}-\d{2}-\d{2}\.webm$/);
  expect(file.type).toBe('audio/webm');
  expect(await file.text()).toBe('voice');
});

test('voice recordings finish when the recorder never reports its stop', async () => {
  const microphone = installMicrophone('audio/mp4', 'silentStop');
  const recording = await startVoiceRecording();

  recording.stop();
  const file = await recording.file;

  expect(microphone.stopped).toBe(true);
  expect(file.type).toBe('audio/mp4');
});

test('voice recordings name the file by the recorded format', async () => {
  installMicrophone('audio/mp4');
  const recording = await startVoiceRecording();
  recording.stop();
  const file = await recording.file;

  expect(file.name).toMatch(/\.mp4$/);
  expect(file.type).toBe('audio/mp4');
});

test('voice recordings return the file when the recorder ends by itself', async () => {
  const microphone = installMicrophone('audio/ogg;codecs=opus');
  const recording = await startVoiceRecording();

  microphone.recorder!.endByItself();
  const file = await recording.file;

  expect(await file.text()).toBe('voice');
  expect(microphone.stopped).toBe(true);
  recording.stop();
});

for (const failure of ['constructor', 'start'] as const) {
  test(`voice recordings release the microphone when the recorder fails in ${failure}`, async () => {
    const microphone = installMicrophone('audio/webm', failure);

    await expect(startVoiceRecording()).rejects.toThrow();
    expect(microphone.stopped).toBe(true);
  });
}
