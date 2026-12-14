/**
 * Client-safe surface for lesson chat.
 * Server-only helpers (Cloudinary TTS bake) live in `./chatScriptAudio`
 * and must be imported from there — never re-exported here (node:fs).
 */
export * from './types';
export * from './templateBank';
export * from './resolveFillers';
export * from './reactPolicy';
export * from './buildTurns';
export * from './modeMap';
export * from './session';
export * from './prefs';
export * from './checkChatScript';
export * from './resumeCopy';
export * from './teacherAudio';
