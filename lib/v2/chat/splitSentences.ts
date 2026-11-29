/**
 * @deprecated Use `parsePtSpans` — kept as a thin shim for any leftover imports.
 */
export {
  createIncrementalPtParser as createIncrementalSentenceSplitter,
  parsePtReply as splitReplyIntoSentences,
  type ChatLine as ChatSentence,
  type ChatSentenceLang,
} from './parsePtSpans';

/** Legacy script classifier — prefer line.kind from parsePtReply. */
export function classifySentenceScript(text: string): 'eg' | 'tl' {
  if (/[\u0600-\u06FF]/.test(text)) return 'eg';
  return 'tl';
}
