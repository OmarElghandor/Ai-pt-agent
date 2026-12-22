export type RecordingPlatform = 'ios' | 'android' | 'web';

export type RecordingPresetLike = {
  directory?: string;
  fileName?: string;
  isMeteringEnabled?: boolean;
  extension: string;
  sampleRate: number;
  numberOfChannels: number;
  bitRate: number;
  ios?: Record<string, unknown>;
  android?: Record<string, unknown>;
  web?: Record<string, unknown>;
};

/**
 * Flatten expo-audio's platform-nested RecordingOptions so native
 * `new AudioModule.AudioRecorder(...)` receives top-level `audioQuality` (iOS)
 * and `outputFormat` / `audioEncoder` (Android).
 */
export function buildNativeRecordingOptions(
  options: RecordingPresetLike,
  os: RecordingPlatform,
): Record<string, unknown> {
  const common: Record<string, unknown> = {
    extension: options.extension,
    sampleRate: options.sampleRate,
    numberOfChannels: options.numberOfChannels,
    bitRate: options.bitRate,
    isMeteringEnabled: options.isMeteringEnabled ?? false,
  };
  if (os === 'ios') {
    return {
      ...common,
      ...(options.directory ? { directory: options.directory } : {}),
      ...(options.fileName ? { fileName: options.fileName } : {}),
      ...(options.ios ?? {}),
    };
  }
  if (os === 'android') {
    return {
      ...common,
      ...(options.directory ? { directory: options.directory } : {}),
      ...(options.fileName ? { fileName: options.fileName } : {}),
      ...(options.android ?? {}),
    };
  }
  return {
    ...common,
    ...(options.web ?? {}),
  };
}

/**
 * Map expo-audio metering (dB, typically -160..0) to a normalized 0..1 level
 * for live waveform animations. Ignores Android's initial -160 dB priming tick.
 */
export function normalizeMeteringLevel(
  meteringDb: number | null | undefined,
): number | null {
  if (meteringDb == null || !Number.isFinite(meteringDb) || meteringDb <= -159) {
    return null;
  }
  const normalized = (meteringDb + 55) / 50;
  return Math.max(0, Math.min(1, normalized));
}

/** Ensure local filesystem recording paths always include a `file://` URI scheme. */
export function normalizeFileUri(uri: string): string {
  const trimmed = uri.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return `file://${trimmed}`;
  return trimmed;
}

/**
 * When Whisper returns real, non-empty, non-artefact speech text, do not let
 * uncalibrated mobile mic gain / metering falsely reject the transcript as silent.
 */
export function shouldBypassSilenceMetering(
  transcript: string,
  isArtefact: (text: string) => boolean,
): boolean {
  const trimmed = transcript.trim();
  if (!trimmed) return false;
  return !isArtefact(trimmed);
}
