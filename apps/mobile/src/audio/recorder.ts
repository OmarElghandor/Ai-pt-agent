import {
  AudioModule,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  type AudioRecorder,
  type RecordingOptions,
} from 'expo-audio';
import {
  MIN_SPEECH_DURATION_MS,
  classifySpeechResult,
  meteringDbToPeakLevel,
  type SpeechClassifyResult,
  type SpeechExpectLang,
} from '@a-z-talkie/shared/speech';
import { apiFetch } from '../lib/api';
import { configureAudioSession } from './session';

const VOICE_PRESET: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  isMeteringEnabled: true,
  numberOfChannels: 1,
  bitRate: 64000,
  sampleRate: 16000,
};

export type SttUploadResult =
  | { ok: true; text: string; durationMs: number; classified: SpeechClassifyResult }
  | {
      ok: false;
      kind: 'permission' | 'too_short' | 'unclear' | 'arabic' | 'stt' | 'error';
      message: string;
      classified?: SpeechClassifyResult;
    };

export type MicRecorderOpts = {
  language?: string;
  expectLang?: SpeechExpectLang;
  prompt?: string;
};

/**
 * Imperative AAC/m4a recorder → POST /api/v2/stt → classify.
 * Screens can wrap this in a hook later; MB4 ships the service.
 */
export class MicRecorder {
  private recorder: AudioRecorder | null = null;
  private startedAt = 0;
  private peakLevel: number | null = null;
  private meterTimer: ReturnType<typeof setInterval> | null = null;
  private opts: MicRecorderOpts;

  constructor(opts: MicRecorderOpts = {}) {
    this.opts = opts;
  }

  get isRecording(): boolean {
    return this.recorder?.isRecording ?? false;
  }

  async ensurePermission(): Promise<boolean> {
    const { granted } = await requestRecordingPermissionsAsync();
    return granted;
  }

  async start(): Promise<void> {
    const ok = await this.ensurePermission();
    if (!ok) {
      throw new Error('microphone_permission_denied');
    }
    await configureAudioSession('recording');
    this.stopMeter();
    this.peakLevel = 0;
    const recorder = new AudioModule.AudioRecorder(VOICE_PRESET);
    await recorder.prepareToRecordAsync(VOICE_PRESET);
    recorder.record();
    this.recorder = recorder;
    this.startedAt = Date.now();
    this.meterTimer = setInterval(() => {
      try {
        const status = recorder.getStatus();
        const mapped = meteringDbToPeakLevel(status.metering);
        if (mapped != null) {
          this.peakLevel = Math.max(this.peakLevel ?? 0, mapped);
        }
      } catch {
        // ignore mid-teardown
      }
    }, 100);
  }

  async cancel(): Promise<void> {
    this.stopMeter();
    if (!this.recorder) return;
    try {
      if (this.recorder.isRecording) await this.recorder.stop();
    } catch {
      // ignore
    }
    this.recorder = null;
  }

  /**
   * Stop recording, upload to `/api/v2/stt`, classify.
   * Returns scored/classified text for the practice grader path.
   */
  async stopAndTranscribe(
    override?: Partial<MicRecorderOpts>,
  ): Promise<SttUploadResult> {
    const language = override?.language ?? this.opts.language;
    const expectLang = override?.expectLang ?? this.opts.expectLang ?? 'pt';
    const prompt = override?.prompt ?? this.opts.prompt;

    const recorder = this.recorder;
    if (!recorder) {
      return { ok: false, kind: 'error', message: 'not_recording' };
    }

    this.stopMeter();
    const durationMs = Date.now() - this.startedAt;
    try {
      await recorder.stop();
    } catch (err) {
      this.recorder = null;
      return {
        ok: false,
        kind: 'error',
        message: err instanceof Error ? err.message : 'stop_failed',
      };
    }

    const uri = recorder.uri;
    this.recorder = null;

    if (durationMs < MIN_SPEECH_DURATION_MS) {
      const classified = classifySpeechResult({
        durationMs,
        peakLevel: this.peakLevel,
        transcript: '',
        expectLang,
      });
      return {
        ok: false,
        kind: 'too_short',
        message: 'recording_too_short',
        classified,
      };
    }

    if (!uri) {
      return { ok: false, kind: 'error', message: 'no_recording_uri' };
    }

    let text = '';
    try {
      text = await uploadRecordingToStt(uri, { language, prompt });
    } catch (err) {
      return {
        ok: false,
        kind: 'stt',
        message: err instanceof Error ? err.message : 'stt_failed',
      };
    }

    const classified = classifySpeechResult({
      durationMs,
      peakLevel: this.peakLevel,
      transcript: text,
      expectLang,
    });

    if (classified.kind === 'unclear') {
      return {
        ok: false,
        kind: 'unclear',
        message: classified.reason ?? 'unclear',
        classified,
      };
    }
    if (classified.kind === 'arabic') {
      return {
        ok: false,
        kind: 'arabic',
        message: 'wrong_language',
        classified,
      };
    }

    return { ok: true, text, durationMs, classified };
  }

  private stopMeter(): void {
    if (this.meterTimer) {
      clearInterval(this.meterTimer);
      this.meterTimer = null;
    }
  }
}

export async function uploadRecordingToStt(
  fileUri: string,
  opts?: { language?: string; prompt?: string },
): Promise<string> {
  const form = new FormData();
  form.append('file', {
    uri: fileUri,
    name: 'speech.m4a',
    type: 'audio/m4a',
  } as unknown as Blob);
  if (opts?.language) form.append('language', opts.language);
  if (opts?.prompt) form.append('prompt', opts.prompt);

  const res = await apiFetch('/api/v2/stt', {
    method: 'POST',
    body: form,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { code?: string };
    throw new Error(body.code ?? `STT_HTTP_${res.status}`);
  }
  const data = (await res.json()) as { text?: string; code?: string };
  if (typeof data.text !== 'string') {
    throw new Error(data.code ?? 'STT_FAILED');
  }
  return data.text;
}
