import { expect, test } from '@playwright/test';
import {
  MAX_AUDIO_FILE_SIZE_BYTES,
  startVoiceRecording,
} from '../src/lib/voiceRecording';

interface Microphone {
  stopped: boolean;
  screenLocks: number;
  screenReleases: number;
  page: EventTarget & { visibilityState: string };
  recorder?: { endByItself: () => void; deliver: (size: number) => void };
}

const realGlobals = (['navigator', 'MediaRecorder', 'document'] as const).map(
  (name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const,
);

test.afterEach(() => {
  for (const [name, descriptor] of realGlobals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

function installMicrophone(
  mimeType: string,
  failure?: 'constructor' | 'start' | 'silentStop',
): Microphone {
  const microphone: Microphone = {
    stopped: false,
    screenLocks: 0,
    screenReleases: 0,
    page: Object.assign(new EventTarget(), { visibilityState: 'visible' }),
  };
  const stream = {
    getTracks: () => [{ stop: () => (microphone.stopped = true) }],
  };
  const wakeLock = {
    request: async () => {
      microphone.screenLocks++;
      return { release: async () => void microphone.screenReleases++ };
    },
  };
  class FakeRecorder extends EventTarget {
    readonly mimeType = mimeType;
    state: 'inactive' | 'recording' = 'inactive';

    constructor() {
      super();
      if (failure === 'constructor') throw new Error('unsupported');
      microphone.recorder = {
        endByItself: () => this.stop(),
        deliver: (size) =>
          this.dispatchEvent(
            Object.assign(new Event('dataavailable'), {
              data: new Blob([new Uint8Array(size)]),
            }),
          ),
      };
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
    value: { mediaDevices: { getUserMedia: async () => stream }, wakeLock },
    configurable: true,
  });
  Object.defineProperty(globalThis, 'MediaRecorder', {
    value: FakeRecorder,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'document', {
    value: microphone.page,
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

test('voice recordings keep the screen on until they finish', async () => {
  const microphone = installMicrophone('audio/webm');
  const recording = await startVoiceRecording();
  await expect.poll(() => microphone.screenLocks).toBe(1);

  microphone.page.dispatchEvent(new Event('visibilitychange'));
  await expect.poll(() => microphone.screenLocks).toBe(2);
  recording.stop();
  await recording.file;

  await expect.poll(() => microphone.screenReleases).toBe(1);
  microphone.page.dispatchEvent(new Event('visibilitychange'));
  expect(microphone.screenLocks).toBe(2);
});

test('voice recordings stop before they exceed the upload limit', async () => {
  const microphone = installMicrophone('audio/webm');
  const recording = await startVoiceRecording();

  microphone.recorder!.deliver(MAX_AUDIO_FILE_SIZE_BYTES - 1024 * 1024);
  await recording.file;

  expect(microphone.stopped).toBe(true);
});
