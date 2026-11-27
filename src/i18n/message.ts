import type { ResolvedLocale } from '../types';
import { enMessages } from './en';
import type { MessageKey } from './en';
import { zhCNMessages } from './zh-CN';

export type LocalizedMessage = string | {
  key: MessageKey;
  params?: Record<string, number | LocalizedMessage>;
};

type MessageParams = Record<string, string | number>;
type Translator = (key: MessageKey, params?: MessageParams) => string;

const catalogs: Record<ResolvedLocale, Record<MessageKey, string>> = {
  en: enMessages,
  'zh-CN': zhCNMessages,
};

export function translate(locale: ResolvedLocale, key: MessageKey, params?: MessageParams): string {
  const template = catalogs[locale][key] ?? enMessages[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) =>
    token in params ? String(params[token]) : `{${token}}`,
  );
}

export function createTranslator(locale: ResolvedLocale): Translator {
  return (key, params) => translate(locale, key, params);
}

export function formatLocalizedMessage(t: Translator, message: LocalizedMessage): string {
  if (typeof message === 'string') return message;
  const params = message.params && Object.fromEntries(
    Object.entries(message.params).map(([key, value]) =>
      [key, typeof value === 'number' ? value : formatLocalizedMessage(t, value)],
    ),
  );
  return t(message.key, params);
}

export class LocalizedError extends Error {
  constructor(readonly localizedMessage: Exclude<LocalizedMessage, string>) {
    super(formatLocalizedMessage(createTranslator('en'), localizedMessage));
  }
}

export function messageFromError(error: unknown, fallback: LocalizedMessage): LocalizedMessage {
  if (error instanceof LocalizedError) return error.localizedMessage;
  return error instanceof Error && error.message ? error.message : fallback;
}
