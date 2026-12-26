import { providerFetch } from '../../platform/providerFetch';
import type { TranslationMeaning } from '../../types';
import { audioAddress, fetchJson, list, nonempty, object, strings, withTimeout } from './providerHttp';

export interface DictionaryDetails {
  phonetic?: string;
  audioUrl?: string;
  meanings: TranslationMeaning[];
  synonyms: string[];
}

const ONLINE_TIMEOUT = 6000;

export async function fetchOnlineDictionary(word: string, signal?: AbortSignal): Promise<DictionaryDetails | undefined> {
  return withTimeout(signal, ONLINE_TIMEOUT, async (requestSignal) => {
    const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`;
    const response = await providerFetch(url, { signal: requestSignal });
    if (response.status === 404) return;
    if (!response.ok) throw new Error(`Dictionary lookup failed (HTTP ${response.status}).`);
    const entries = list(await response.json()).map(object);
    let phonetic: string | undefined;
    let audioUrl: string | undefined;
    const meanings: TranslationMeaning[] = [];
    const synonyms = new Set<string>();
    const definitions = new Set<string>();
    for (const entry of entries) {
      phonetic ??= nonempty(entry.phonetic);
      for (const record of list(entry.phonetics).map(object)) {
        phonetic ??= nonempty(record.text);
        audioUrl ??= audioAddress(record.audio);
      }
      for (const meaning of list(entry.meanings).map(object)) {
        const partOfSpeech = nonempty(meaning.partOfSpeech);
        strings(meaning.synonyms).forEach((word) => synonyms.add(word));
        for (const definition of list(meaning.definitions).map(object)) {
          strings(definition.synonyms).forEach((word) => synonyms.add(word));
          const en = nonempty(definition.definition);
          const example = nonempty(definition.example);
          const key = JSON.stringify([partOfSpeech, en]);
          if (!en || definitions.has(key)) continue;
          definitions.add(key);
          meanings.push({ partOfSpeech, en, examples: example ? [example] : undefined });
        }
      }
    }
    if (!meanings.length && !phonetic && !audioUrl) return;
    return { phonetic, audioUrl, meanings, synonyms: [...synonyms] };
  });
}

const encoder = new TextEncoder();

export function myMemoryChunks(text: string) {
  const chunks: string[] = [];
  let chunk = '';
  let size = 0;
  let breakAt = 0;
  for (const char of text) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 500) {
      const split = breakAt || chunk.length;
      chunks.push(chunk.slice(0, split).trim());
      chunk = chunk.slice(split).trimStart();
      size = encoder.encode(chunk).length;
      breakAt = 0;
    }
    chunk += char;
    size += bytes;
    if (/\s/u.test(char)) breakAt = chunk.length;
  }
  if (chunk.trim()) chunks.push(chunk.trim());
  return chunks.filter(Boolean);
}

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(text: string) {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] !== '#') {
      const name = entity.toLowerCase();
      return Object.hasOwn(entities, name) ? entities[name] : match;
    }
    const code = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : match;
  });
}

export async function fetchMachineTranslation(text: string, targetLang: string, signal?: AbortSignal) {
  return withTimeout(signal, ONLINE_TIMEOUT, async (requestSignal) => {
    const translated: string[] = [];
    for (const query of myMemoryChunks(text)) {
      const url = new URL('https://api.mymemory.translated.net/get');
      url.search = new URLSearchParams({ q: query, langpair: `en|${targetLang}` }).toString();
      const payload = object(await fetchJson(url.href, { signal: requestSignal }));
      const value = nonempty(object(payload.responseData).translatedText);
      if (!value || payload.quotaFinished === true || (payload.responseStatus != null && Number(payload.responseStatus) !== 200)) {
        throw new Error('Online translation is temporarily unavailable.');
      }
      translated.push(decodeEntities(value));
    }
    return translated.join(/^(zh|ja)(-|$)/i.test(targetLang) ? '' : ' ');
  });
}
