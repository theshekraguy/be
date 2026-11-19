import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { createTranslator, type Locale, type Translator } from '@boro/i18n';

/**
 * Strings are injected, the same way haptics are. `packages/ui` must not decide
 * the learner's language: `01 §9` makes Bangla the default and English a toggle
 * the app owns. A tree with no provider still speaks Bangla — an English string
 * in a Bangla UI is a worse failure than a slightly stale one (I1).
 */
const defaultTranslator = createTranslator('bn');

export const LocaleContext = createContext<Translator>(defaultTranslator);

export function LocaleProvider({
  locale,
  banglaNumerals = false,
  children,
}: {
  readonly locale: Locale;
  /** `04 §4.3`. Off unless the app passes the learner's setting. */
  readonly banglaNumerals?: boolean;
  readonly children: ReactNode;
}): ReactNode {
  const translator = useMemo(
    () => createTranslator(locale, banglaNumerals),
    [locale, banglaNumerals],
  );
  return <LocaleContext.Provider value={translator}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Translator {
  return useContext(LocaleContext);
}
