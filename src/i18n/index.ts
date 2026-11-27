import { useCallback, useMemo } from 'react';
import { useReaderStore } from '../store/useReaderStore';
import type { AnnotationColor, AnnotationKind, ResolvedLocale, TranslationSource, UiLocaleSetting } from '../types';
import { enMessages } from './en';
import type { MessageKey } from './en';
import { zhCNMessages } from './zh-CN';

export type { MessageKey };

const catalogs: Record<ResolvedLocale, Record<MessageKey, string>> = {
  en: enMessages,
  'zh-CN': zhCNMessages,
};

export function resolveLocale(setting: UiLocaleSetting = 'auto', navigatorLang?: string): ResolvedLocale {
  if (setting === 'zh-CN' || setting === 'en') return setting;
  const raw = navigatorLang ?? (typeof navigator !== 'undefined' ? navigator.language : 'en');
  return /^zh\b/i.test(raw) ? 'zh-CN' : 'en';
}

export function translate(
  locale: ResolvedLocale,
  key: MessageKey,
  params?: Record<string, string | number>,
): string {
  const template = catalogs[locale][key] ?? enMessages[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) =>
    token in params ? String(params[token]) : `{${token}}`,
  );
}

export function createTranslator(locale: ResolvedLocale) {
  return (key: MessageKey, params?: Record<string, string | number>) => translate(locale, key, params);
}

const kindKeys: Record<AnnotationKind, MessageKey> = {
  highlight: 'annot.kindHighlight',
  underline: 'annot.kindUnderline',
  strikethrough: 'annot.kindStrikethrough',
  area: 'annot.kindArea',
  note: 'annot.kindNote',
};

const colorKeys: Record<AnnotationColor, MessageKey> = {
  amber: 'annot.colorAmber',
  mint: 'annot.colorMint',
  sky: 'annot.colorSky',
  rose: 'annot.colorRose',
  violet: 'annot.colorViolet',
};

const sourceKeys: Record<TranslationSource, MessageKey> = {
  cache: 'translate.sourceCache',
  'custom-dict': 'translate.sourceCustom',
  offline: 'translate.sourceOffline',
  'online-dict': 'translate.sourceOnlineDict',
  'online-mt': 'translate.sourceOnlineMt',
  ai: 'translate.sourceAi',
};

export function annotationKindLabel(locale: ResolvedLocale, kind: AnnotationKind) {
  return translate(locale, kindKeys[kind]);
}

export function annotationColorLabel(locale: ResolvedLocale, color: AnnotationColor) {
  return translate(locale, colorKeys[color]);
}

export function translationSourceLabel(locale: ResolvedLocale, source: TranslationSource) {
  return translate(locale, sourceKeys[source]);
}

export function useI18n() {
  let reader: ReturnType<typeof useReaderStore> | undefined;
  try {
    reader = useReaderStore();
  } catch {
    reader = undefined;
  }
  const localeSetting: UiLocaleSetting = reader?.state?.preferences?.locale ?? 'auto';
  const locale = resolveLocale(localeSetting);
  const t = useMemo(() => createTranslator(locale), [locale]);
  const setLocale = useCallback((next: UiLocaleSetting) => {
    reader?.setPreferences?.({ locale: next });
  }, [reader]);
  return { locale, localeSetting, setLocale, t };
}
