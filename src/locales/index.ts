import { en, type Messages } from './en';
import { zhCN } from './zh-CN';

export type { Messages } from './en';
export type LocaleId = 'en' | 'zh-CN';

export const LOCALE_STORAGE_KEY = 'ops-agent.locale';

const catalogs: Record<LocaleId, Messages> = {
  en,
  'zh-CN': zhCN,
};

export function messagesFor(locale: LocaleId): Messages {
  return catalogs[locale];
}

export function fill(template: string, vars: Record<string, string | number | null | undefined>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
    const value = vars[key];
    return value === undefined || value === null ? '' : String(value);
  });
}

export function pick(copy: { en: string; 'zh-CN': string }, locale: LocaleId): string {
  return copy[locale];
}

export function readStoredLocale(): LocaleId {
  try {
    const storage = (globalThis as { localStorage?: { getItem(key: string): string | null } }).localStorage;
    const value = storage?.getItem(LOCALE_STORAGE_KEY);
    if (value === 'zh-CN' || value === 'en') return value;
  } catch {
    /* private mode */
  }
  return 'en';
}

export function writeStoredLocale(locale: LocaleId): void {
  try {
    const storage = (globalThis as { localStorage?: { setItem(key: string, value: string): void } }).localStorage;
    storage?.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    /* private mode */
  }
}
