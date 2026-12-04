/**
 * Chat TTS playback — re-exports the streaming Web Audio pipeline.
 * Prefer importing from `./streamAudioPipeline` for new code.
 */
export {
  getChatTtsAnalyser,
  getPlayingSegment,
  isChatTtsSpeaking,
  playChatLineAudio,
  playChatTts,
  playLineScheduled,
  playStageSound,
  prefetchLine,
  stopChatTts,
  subscribeChatTtsSpeaking,
  subscribePlayingSegment,
  waitLinePlayable,
  TTS_SEGMENT_TIMEOUT_MS,
  type PlayingSegment,
} from './streamAudioPipeline';
