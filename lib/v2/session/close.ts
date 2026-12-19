import type { TopicMap } from './topicMap';
import type { AddressForm, NourSession, SessionEndSummary } from './types';

export function fillName(line: string, name: string): string {
  return line.replaceAll('{name}', name);
}

export function closeLine(
  map: TopicMap,
  address: AddressForm,
  name: string,
): string {
  return fillName(map.close[address], name);
}

export function buildEndSummary(
  session: NourSession,
  map: TopicMap,
): SessionEndSummary {
  return {
    used: session.word_facts.filter((fact) => fact.used > 0).map((fact) => fact.tl),
    heard: session.word_facts
      .filter((fact) => fact.heard > 0)
      .map((fact) => fact.tl),
    recalled: session.word_facts
      .filter((fact) => fact.recalled)
      .map((fact) => fact.tl),
    weak_points: session.word_facts
      .filter((fact) => fact.struggled)
      .map((fact) => fact.tl),
    next_topic: map.close.next_topic,
  };
}

export function formatOpening(
  map: TopicMap,
  address: AddressForm,
  name: string,
): string {
  const opening = map.openings[address];
  const pt = opening.tl
    .map((line) => `<pt>${fillName(line, name)}</pt>`)
    .join('\n');
  return `${pt}\n${opening.eg}`;
}
