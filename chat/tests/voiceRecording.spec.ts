import { expect, test } from '@playwright/test';
import { MAX_AUDIO_FILE_SIZE_BYTES } from '../src/lib/transcriptionStore';
import { startVoiceRecording } from '../src/lib/voiceRecording';

interface Microphone {
  stopped: boolean;
  screenLocks: { released: boolean }[];
  showPage: (visible: boolean) => void;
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
  failure?: 'permission' | 'constructor' | 'start' | 'silentStop',
): Microphone {
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const microphone: Microphone = {
    stopped: false,
    screenLocks: [],
    showPage: (visible) => {
      page.visibilityState = visible ? 'visible' : 'hidden';
      if (!visible) {
        for (const lock of microphone.screenLocks) lock.released = true;
      }
      page.dispatchEvent(new Event('visibilitychange'));
    },
  };
  const stream = {
    getTracks: () => [{ stop: () => (microphone.stopped = true) }],
  };
  const getUserMedia = async () => {
    if (failure === 'permission') {
      throw new DOMException('Permission denied', 'NotAllowedError');
    }
    return stream;
  };
  const wakeLock = {
    request: async () => {
      const lock = { released: false };
      microphone.screenLocks.push(lock);
      return { release: async () => void (lock.released = true) };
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
    value: { mediaDevices: { getUserMedia }, wakeLock },
    configurable: true,
  });
  Object.defineProperty(globalThis, 'MediaRecorder', {
    value: FakeRecorder,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'document', {
    value: page,
    configurable: true,
  });
  return microphone;
}

test('voice recordings return an audio file and release the microphone', async () => {
  const microphone = installMicrophone('audio/webm;codecs=opus');
  const recording = await startVoiceRecording();
  expect(microphone.stopped).toBe(false);

  recording.stop();
  const file = await recording.recorded;

  expect(microphone.stopped).toBe(true);
  expect(file.name).toMatch(/^voice-recording-\d{2}-\d{2}-\d{2}\.webm$/);
  expect(file.type).toBe('audio/webm');
  expect(await file.text()).toBe('voice');
});

test('voice recordings finish when the recorder never reports its stop', async () => {
  const microphone = installMicrophone('audio/mp4', 'silentStop');
  const recording = await startVoiceRecording();

  recording.stop();
  const file = await recording.recorded;

  expect(microphone.stopped).toBe(true);
  expect(file.type).toBe('audio/mp4');
});

test('voice recordings name the file by the recorded format', async () => {
  installMicrophone('audio/mp4');
  const recording = await startVoiceRecording();
  recording.stop();
  const file = await recording.recorded;

  expect(file.name).toMatch(/\.mp4$/);
  expect(file.type).toBe('audio/mp4');
});

test('voice recordings return the file when the recorder ends by itself', async () => {
  const microphone = installMicrophone('audio/ogg;codecs=opus');
  const recording = await startVoiceRecording();

  microphone.recorder!.endByItself();
  const file = await recording.recorded;

  expect(await file.text()).toBe('voice');
  expect(microphone.stopped).toBe(true);
  recording.stop();
});

for (const failure of ['constructor', 'start'] as const) {
  test(`voice recordings release the microphone and screen when the recorder fails in ${failure}`, async () => {
    const microphone = installMicrophone('audio/webm', failure);

    await expect(startVoiceRecording()).rejects.toThrow();
    expect(microphone.stopped).toBe(true);
    await expect
      .poll(() => microphone.screenLocks.map((lock) => lock.released))
      .toEqual([true]);
  });
}

test('voice recordings release the screen when the microphone is refused', async () => {
  const microphone = installMicrophone('audio/webm', 'permission');

  await expect(startVoiceRecording()).rejects.toThrow('Permission denied');
  await expect
    .poll(() => microphone.screenLocks.map((lock) => lock.released))
    .toEqual([true]);
});

test('voice recordings keep the screen on until they finish', async () => {
  const microphone = installMicrophone('audio/webm');
  const recording = await startVoiceRecording();
  expect(microphone.screenLocks).toHaveLength(1);

  microphone.showPage(false);
  microphone.showPage(true);
  expect(microphone.screenLocks.map((lock) => lock.released)).toEqual([
    true,
    false,
  ]);
  recording.stop();
  await recording.recorded;

  await expect
    .poll(() => microphone.screenLocks.map((lock) => lock.released))
    .toEqual([true, true]);
  microphone.showPage(true);
  expect(microphone.screenLocks).toHaveLength(2);
});

test('voice recordings stop before they exceed the upload limit', async () => {
  const microphone = installMicrophone('audio/webm');
  const recording = await startVoiceRecording();

  microphone.recorder!.deliver(MAX_AUDIO_FILE_SIZE_BYTES - 1024 * 1024);
  const file = await recording.recorded;

  expect(microphone.stopped).toBe(true);
  expect(file.size).toBeLessThanOrEqual(MAX_AUDIO_FILE_SIZE_BYTES);
});
