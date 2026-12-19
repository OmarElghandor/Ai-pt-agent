import type { Href } from 'expo-router';

/** Map web learner hrefs onto native Expo routes. */
export function nativeLearnerHref(href: string | null | undefined): Href | null {
  if (!href) return null;
  if (href === '/path' || href === '/') return '/(tabs)';
  if (href === '/review') return '/(tabs)/review';
  if (href.startsWith('/review?')) {
    const q = href.slice('/review?'.length);
    const params = new URLSearchParams(q);
    const week = params.get('week');
    const repeat = params.get('repeat');
    if (week) {
      return {
        pathname: '/week-review',
        params: {
          week,
          ...(repeat === '1' ? { repeat: '1' } : {}),
        },
      };
    }
    return '/(tabs)/review';
  }
  if (href === '/cards') return '/(tabs)/cards';
  if (href.startsWith('/cards?')) {
    const params = new URLSearchParams(href.slice('/cards?'.length));
    const tab = params.get('tab');
    return tab
      ? { pathname: '/(tabs)/cards', params: { tab } }
      : '/(tabs)/cards';
  }
  if (href === '/cards/create' || href.startsWith('/cards/create?')) {
    return '/cards/create';
  }
  if (href === '/cards/review' || href.startsWith('/cards/review?')) {
    const q = href.includes('?') ? href.slice(href.indexOf('?') + 1) : '';
    const params = new URLSearchParams(q);
    const out: Record<string, string> = {};
    for (const key of [
      'session',
      'deck',
      'item',
      'items',
      'group',
      'mode',
      'include_new',
      'offset',
    ]) {
      const v = params.get(key);
      if (v) out[key] = v;
    }
    return { pathname: '/cards/review', params: out };
  }
  if (href === '/talk') return '/(tabs)/talk';
  if (href === '/talk/practice' || href.startsWith('/talk/practice?')) {
    return '/talk/practice';
  }
  if (href === '/talk/chat' || href.startsWith('/talk/chat?')) {
    return '/talk/chat';
  }
  if (href === '/talk/custom' || href.startsWith('/talk/custom?')) {
    return '/talk/custom';
  }
  if (href.startsWith('/talk/custom/chat')) {
    const q = href.includes('?') ? href.slice(href.indexOf('?') + 1) : '';
    const params = new URLSearchParams(q);
    const topic = params.get('topic');
    const typed = params.get('q');
    return {
      pathname: '/talk/custom/chat',
      params: {
        ...(topic ? { topic } : {}),
        ...(typed ? { q: typed } : {}),
      },
    };
  }
  if (href === '/topics') return '/talk/custom';
  if (href === '/roleplay') return '/roleplay';
  const roleplay = href.match(/^\/roleplay\/([^/?]+)/);
  if (roleplay) {
    return {
      pathname: '/roleplay/[id]',
      params: { id: decodeURIComponent(roleplay[1]!) },
    };
  }
  const chat = href.match(/^\/day\/(\d+)\/chat$/);
  if (chat) {
    return { pathname: '/day/[day]/chat', params: { day: chat[1]! } };
  }
  const questions = href.match(/^\/day\/(\d+)\/questions$/);
  if (questions) {
    return { pathname: '/day/[day]/questions', params: { day: questions[1]! } };
  }
  const findImage = href.match(/^\/day\/(\d+)\/find-image$/);
  if (findImage) {
    return { pathname: '/day/[day]/find-image', params: { day: findImage[1]! } };
  }
  const page = href.match(/^\/day\/(\d+)\/page\/([^/?]+)/);
  if (page) {
    return {
      pathname: '/day/[day]/page/[pageId]',
      params: { day: page[1]!, pageId: decodeURIComponent(page[2]!) },
    };
  }
  const dayMap = href.match(/^\/day\/(\d+)$/);
  if (dayMap) {
    return { pathname: '/day/[day]', params: { day: dayMap[1]! } };
  }
  const deck = href.match(/^\/cards\/deck\/([^/?]+)/);
  if (deck) {
    const q = href.includes('?') ? href.slice(href.indexOf('?') + 1) : '';
    const params = new URLSearchParams(q);
    const group = params.get('group');
    return {
      pathname: '/cards/deck/[id]',
      params: {
        id: decodeURIComponent(deck[1]!),
        ...(group ? { group } : {}),
      },
    };
  }
  if (href === '/micro' || href.startsWith('/micro?')) {
    const q = href.includes('?') ? href.slice(href.indexOf('?') + 1) : '';
    const params = new URLSearchParams(q);
    const tab = params.get('tab');
    return tab ? { pathname: '/micro', params: { tab } } : '/micro';
  }
  const microClip = href.match(/^\/micro\/([^/?]+)\/([^/?]+)/);
  if (microClip) {
    const q = href.includes('?') ? href.slice(href.indexOf('?') + 1) : '';
    const params = new URLSearchParams(q);
    const mode = params.get('mode');
    return {
      pathname: '/micro/[series]',
      params: {
        series: decodeURIComponent(microClip[1]!),
        clip: decodeURIComponent(microClip[2]!),
        ...(mode ? { mode } : {}),
      },
    };
  }
  const micro = href.match(/^\/micro\/([^/?]+)/);
  if (micro) {
    const q = href.includes('?') ? href.slice(href.indexOf('?') + 1) : '';
    const params = new URLSearchParams(q);
    const clip = params.get('clip');
    const mode = params.get('mode');
    return {
      pathname: '/micro/[series]',
      params: {
        series: decodeURIComponent(micro[1]!),
        ...(clip ? { clip } : {}),
        ...(mode ? { mode } : {}),
      },
    };
  }
  return href as Href;
}

export function dayChatHref(day: number): Href {
  return { pathname: '/day/[day]/chat', params: { day: String(day) } };
}
