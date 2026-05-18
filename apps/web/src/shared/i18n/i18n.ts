import { createContext, createElement, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import enUSMessages from './locales/en-US.json';
import esARMessages from './locales/es-AR.json';

export const defaultLocale = 'es-AR';
const LOCALE_STORAGE_KEY = 'barberia-manager-locale';

export type LocaleCode = 'es-AR' | 'en-US';
type Messages = typeof esARMessages;
type Primitive = string | number;
type Params = Record<string, Primitive | undefined>;

const localeMessages: Record<LocaleCode, Messages> = {
  'es-AR': esARMessages,
  'en-US': enUSMessages,
};

function resolveMessage(messages: Messages, key: string) {
  return key.split('.').reduce<unknown>((current, segment) => {
    if (current && typeof current === 'object' && segment in current) {
      return (current as Record<string, unknown>)[segment];
    }

    return undefined;
  }, messages);
}

function interpolate(template: string, params?: Params) {
  if (!params) {
    return template;
  }

  return template.replace(/\{(.*?)\}/g, (_, token: string) => String(params[token.trim()] ?? ''));
}

export type TranslateFn = (key: string, params?: Params) => string;

type I18nContextValue = {
  locale: LocaleCode;
  setLocale: (locale: LocaleCode) => void;
  t: TranslateFn;
};

const I18nContext = createContext<I18nContextValue | null>(null);

function isLocaleCode(value: string | null): value is LocaleCode {
  return value === 'es-AR' || value === 'en-US';
}

export function I18nProvider({ children, initialLocale = defaultLocale }: PropsWithChildren<{ initialLocale?: LocaleCode }>) {
  const [locale, setLocale] = useState<LocaleCode>(() => {
    const storedLocale = typeof window !== 'undefined' ? window.localStorage.getItem(LOCALE_STORAGE_KEY) : null;
    return isLocaleCode(storedLocale) ? storedLocale : initialLocale;
  });

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    document.documentElement.lang = locale;
  }, [locale]);

  const value = useMemo<I18nContextValue>(() => {
    const messages = localeMessages[locale] ?? localeMessages[defaultLocale];

    return {
      locale,
      setLocale,
      t: (key, params) => {
        const resolved = resolveMessage(messages, key);
        if (typeof resolved === 'string') {
          return interpolate(resolved, params);
        }

        const fallback = resolveMessage(localeMessages[defaultLocale], key);
        if (typeof fallback === 'string') {
          return interpolate(fallback, params);
        }

        return key;
      },
    };
  }, [locale]);

  return createElement(I18nContext.Provider, { value }, children);
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error('useI18n must be used within I18nProvider');
  }

  return context;
}