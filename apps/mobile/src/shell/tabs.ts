import type { BnKey } from '@boro/i18n';
import type { IconName } from '@boro/ui';

/**
 * The five MVP tabs (`04 §6.6`, `01 §5` minus Social, which ships with
 * tournaments in v0.2). Route names are the files in `app/(tabs)/`.
 */
export const TAB_ROUTES = ['index', 'path', 'review', 'forest', 'me'] as const;
export type TabRoute = (typeof TAB_ROUTES)[number];

export interface TabSpec {
  readonly route: TabRoute;
  readonly labelKey: BnKey;
  readonly icon: IconName;
}

export const TABS: Readonly<Record<TabRoute, TabSpec>> = {
  index: { route: 'index', labelKey: 'nav.home', icon: 'home' },
  path: { route: 'path', labelKey: 'nav.learn', icon: 'path' },
  review: { route: 'review', labelKey: 'nav.review', icon: 'review' },
  forest: { route: 'forest', labelKey: 'nav.forest', icon: 'tree' },
  me: { route: 'me', labelKey: 'nav.me', icon: 'profile' },
};

export function isTabRoute(name: string): name is TabRoute {
  return (TAB_ROUTES as readonly string[]).includes(name);
}

/** What a tap on a tab does: switch to it, or — already there — scroll its root to the top. */
export function tabPressAction(
  pressed: TabRoute,
  active: TabRoute,
  prevented: boolean,
): 'navigate' | 'scrollTop' | 'none' {
  if (prevented) return 'none';
  return pressed === active ? 'scrollTop' : 'navigate';
}
