import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { messagesFor, type LocaleId, type Messages } from '../locales';

const I18nContext = createContext<{ locale: LocaleId; m: Messages } | null>(null);

export function I18nProvider({ locale, children }: { locale: LocaleId; children: ReactNode }) {
  const value = useMemo(() => ({ locale, m: messagesFor(locale) }), [locale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): { locale: LocaleId; m: Messages } {
  const value = useContext(I18nContext);
  if (!value) throw new Error('Missing locale.');
  return value;
}
