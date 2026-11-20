import { Tabs } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { TabBar, useLocale, type TabBarItem } from '@boro/ui';
import { TABS, isTabRoute, tabPressAction } from '../../src/shell/tabs';

/**
 * The five tab roots (`04 §6.6`). Each tab keeps its own state while another is
 * shown; full-screen flows and detail screens live outside this group, so the
 * bar is hidden there by construction.
 */
export default function TabsLayout(): React.ReactElement {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <AppTabBar {...props} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="path" />
      <Tabs.Screen name="review" />
      <Tabs.Screen name="forest" />
      <Tabs.Screen name="me" />
    </Tabs>
  );
}

function AppTabBar({ state, emitter, navigateToTab }: BottomTabBarProps): React.ReactElement {
  const { t } = useLocale();
  const activeName = state.routes[state.index]?.name ?? 'index';
  const active = isTabRoute(activeName) ? activeName : 'index';
  const items: TabBarItem[] = state.routes.flatMap((route) => {
    if (!isTabRoute(route.name)) return [];
    const spec = TABS[route.name];
    return [
      {
        key: route.key,
        label: t(spec.labelKey),
        icon: spec.icon,
        active: route.name === active,
        testID: `tab-${route.name}`,
        onPress: () => {
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          // A re-tap is handled by each root's `useScrollToTop` (react-navigation
          // listens for the same `tabPress`), so only a switch navigates here.
          if (tabPressAction(spec.route, active, event.defaultPrevented) === 'navigate') {
            navigateToTab(route.key);
          }
        },
      },
    ];
  });
  // No bottom inset here: the root layout's safe area already pads that edge.
  return <TabBar items={items} testID="tab-bar" />;
}
