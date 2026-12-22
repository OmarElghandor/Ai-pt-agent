import { Platform } from 'react-native';
import {
  AudioModule,
  AudioQuality,
  RecordingPresets,
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  type AudioRecorder,
  type RecordingOptions,
} from 'expo-audio';
import {
  MIN_SPEECH_DURATION_MS,
  classifySpeechResult,
  isSilenceArtefact,
  meteringDbToPeakLevel,
  type SpeechClassifyResult,
  type SpeechExpectLang,
} from '@a-z-talkie/shared/speech';
import { apiFetch } from '../lib/api';
import {
  buildNativeRecordingOptions,
  normalizeFileUri,
  normalizeMeteringLevel,
  shouldBypassSilenceMetering,
  type RecordingPlatform,
} from './recordingOptions';
import { configureAudioSession } from './session';

export {
  buildNativeRecordingOptions,
  normalizeFileUri,
  normalizeMeteringLevel,
  shouldBypassSilenceMetering,
};

export const VOICE_PRESET: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  isMeteringEnabled: true,
  numberOfChannels: 1,
  bitRate: 64000,
  sampleRate: 44100,
  ios: {
    ...RecordingPresets.HIGH_QUALITY.ios,
    audioQuality: AudioQuality.HIGH,
  },
};

export type SttUploadResult =
  | { ok: true; text: string; durationMs: number; classified: SpeechClassifyResult }
  | {
      ok: false;
      kind: 'permission' | 'too_short' | 'unclear' | 'arabic' | 'stt' | 'error';
      message: string;
      code?: string;
      canAskAgain?: boolean;
      classified?: SpeechClassifyResult;
    };

export type MicRecorderOpts = {
  language?: string;
  expectLang?: SpeechExpectLang;
  prompt?: string;
  onLevel?: (level01: number) => void;
};

export type MicPermissionResult = {
  granted: boolean;
  canAskAgain: boolean;
};

function currentRecordingPlatform(): RecordingPlatform {
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'android') return 'android';
  return 'web';
}

/**
 * Imperative AAC/m4a recorder → POST /api/v2/stt (OpenAI Whisper) → classify.
 */
export class MicRecorder {
  private recorder: AudioRecorder | null = null;
  private startedAt = 0;
  private peakLevel: number | null = null;
  private meterTimer: ReturnType<typeof setInterval> | null = null;
  private cancelled = false;
  private opts: MicRecorderOpts;

  constructor(opts: MicRecorderOpts = {}) {
    this.opts = opts;
  }

  get isRecording(): boolean {
    return this.recorder?.isRecording ?? false;
  }

  async ensurePermission(): Promise<MicPermissionResult> {
    const existing = await getRecordingPermissionsAsync();
    if (existing.granted) {
      return { granted: true, canAskAgain: true };
    }
    const asked = await requestRecordingPermissionsAsync();
    return {
      granted: asked.granted,
      canAskAgain: asked.canAskAgain ?? true,
    };
  }

  async start(): Promise<void> {
    this.cancelled = false;
    const perm = await this.ensurePermission();
    if (!perm.granted) {
      throw new Error(
        perm.canAskAgain
          ? 'microphone_permission_denied'
          : 'microphone_permission_blocked',
      );
    }
    if (this.cancelled) return;

    await configureAudioSession('recording');
    if (this.cancelled) {
      await configureAudioSession('playback').catch(() => {});
      return;
    }

    this.stopMeter();
    this.peakLevel = null;

    const nativeOptions = buildNativeRecordingOptions(
      VOICE_PRESET,
      currentRecordingPlatform(),
    );
    const recorder = new AudioModule.AudioRecorder(
      nativeOptions as unknown as Partial<RecordingOptions>,
    );

    try {
      await recorder.prepareToRecordAsync(VOICE_PRESET);
    } catch (err) {
      await configureAudioSession('playback').catch(() => {});
      throw err;
    }

    if (this.cancelled) {
      try {
        if (recorder.isRecording) await recorder.stop();
      } catch {
        // ignore mid-abort
      }
      await configureAudioSession('playback').catch(() => {});
      return;
    }

    recorder.record();
    this.recorder = recorder;
    this.startedAt = Date.now();
    this.meterTimer = setInterval(() => {
      try {
        const status = recorder.getStatus();
        const level01 = normalizeMeteringLevel(status.metering);
        if (level01 != null) {
          this.opts.onLevel?.(level01);
        }
        if (
          status.metering != null &&
          Number.isFinite(status.metering) &&
          status.metering > -159
        ) {
          const mapped = meteringDbToPeakLevel(status.metering);
          if (mapped != null) {
            this.peakLevel = Math.max(this.peakLevel ?? 0, mapped);
          }
        }
      } catch {
        // ignore mid-teardown
      }
    }, 80);
  }

  async cancel(): Promise<void> {
    this.cancelled = true;
    this.stopMeter();
    this.opts.onLevel?.(0);
    const recorder = this.recorder;
    this.recorder = null;
    if (recorder) {
      try {
        if (recorder.isRecording) await recorder.stop();
      } catch {
        // ignore
      }
    }
    await configureAudioSession('playback').catch(() => {});
  }

  /**
   * Stop recording, upload to `/api/v2/stt` (Whisper), classify transcript.
   */
  async stopAndTranscribe(
    override?: Partial<MicRecorderOpts>,
  ): Promise<SttUploadResult> {
    const language = override?.language ?? this.opts.language;
    const expectLang = override?.expectLang ?? this.opts.expectLang ?? 'pt';
    const prompt = override?.prompt ?? this.opts.prompt;

    const recorder = this.recorder;
    this.stopMeter();
    this.opts.onLevel?.(0);

    if (!recorder) {
      void configureAudioSession('playback').catch(() => {});
      return { ok: false, kind: 'error', message: 'not_recording' };
    }

    const durationMs = Date.now() - this.startedAt;
    const peakLevel = this.peakLevel;
    this.recorder = null;

    try {
      try {
        await recorder.stop();
      } catch (err) {
        return {
          ok: false,
          kind: 'error',
          message: err instanceof Error ? err.message : 'stop_failed',
        };
      }

      if (durationMs < MIN_SPEECH_DURATION_MS) {
        const classified = classifySpeechResult({
          durationMs,
          peakLevel,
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

      const rawUri = recorder.uri ?? '';
      const uri = normalizeFileUri(rawUri);
      if (!uri) {
        return { ok: false, kind: 'error', message: 'no_recording_uri' };
      }

      let text = '';
      try {
        text = await uploadRecordingToStt(uri, { language, prompt });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'stt_failed';
        return {
          ok: false,
          kind: 'stt',
          code: message,
          message,
        };
      }

      const bypassSilence = shouldBypassSilenceMetering(text, isSilenceArtefact);
      const classified = classifySpeechResult({
        durationMs,
        peakLevel: bypassSilence ? null : peakLevel,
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
    } finally {
      void configureAudioSession('playback').catch(() => {});
    }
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
  const normalizedUri = normalizeFileUri(fileUri);
  if (!normalizedUri) {
    throw new Error('no_recording_uri');
  }
  const form = new FormData();
  form.append('file', {
    uri: normalizedUri,
    name: 'speech.m4a',
    type: 'audio/mp4',
  } as unknown as Blob);
  if (opts?.language) form.append('language', opts.language);
  if (opts?.prompt) form.append('prompt', opts.prompt);

  const res = await apiFetch('/api/v2/stt', {
    method: 'POST',
    body: form,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as {
      code?: string;
      error?: string;
    };
    throw new Error(body.code ?? `STT_HTTP_${res.status}`);
  }
  const data = (await res.json()) as { text?: string; code?: string };
  if (typeof data.text !== 'string') {
    throw new Error(data.code ?? 'STT_FAILED');
  }
  return data.text;
}
