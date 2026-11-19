import type { ReactNode } from 'react';
import { View } from 'react-native';
import { layout, semantic } from '@boro/tokens';
import { Text } from '../primitives/Text.js';
import { ThemeProvider } from '../theme/ThemeProvider.js';

/**
 * Renders `render` twice, once per theme, so a story shows every state in both
 * without depending on the toolbar. `render` must not call hooks — it runs twice
 * per paint, and the same element tree cannot be mounted in two parents.
 */
export function BothThemes({ render }: { readonly render: () => ReactNode }): ReactNode {
  return (
    <View style={{ gap: layout.sectionGap }}>
      {(['light', 'dark'] as const).map((appearance) => (
        <ThemeProvider key={appearance} appearance={appearance}>
          <View
            style={{
              backgroundColor: semantic[appearance]['bg/page'],
              padding: layout.gutterMobile,
              gap: layout.itemGap,
            }}
          >
            <Text token="label-s" color="text/secondary">
              {appearance}
            </Text>
            {render()}
          </View>
        </ThemeProvider>
      ))}
    </View>
  );
}
