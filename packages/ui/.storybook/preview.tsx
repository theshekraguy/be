import type { Decorator, Preview } from '@storybook/react';
import { View } from 'react-native';
import { semantic } from '@boro/tokens';
import { ThemeProvider } from '../src/theme/ThemeProvider.js';
import type { Appearance } from '../src/theme/types.js';

/**
 * Every story renders in the selected theme, at the selected font scale, with
 * `lite` and reduced-motion switchable — the four axes `22 §12` requires a
 * component to work on.
 */
const withTheme: Decorator = (Story, ctx) => {
  const appearance = (ctx.globals['theme'] as Appearance) ?? 'light';
  const resolved = appearance === 'dark' ? 'dark' : 'light';
  return (
    <ThemeProvider
      appearance={appearance}
      lite={ctx.globals['lite'] === true}
      reduceMotion={ctx.globals['reduceMotion'] === true}
      fontScale={Number(ctx.globals['fontScale'] ?? 1)}
    >
      <View
        style={{
          backgroundColor: semantic[resolved]['bg/page'],
          padding: 16,
          minHeight: 160,
          gap: 12,
        }}
      >
        <Story />
      </View>
    </ThemeProvider>
  );
};

const preview: Preview = {
  decorators: [withTheme],
  initialGlobals: { theme: 'light', lite: false, reduceMotion: false, fontScale: 1 },
  globalTypes: {
    theme: {
      description: 'Theme',
      toolbar: {
        items: [
          { value: 'light', title: 'Light' },
          { value: 'dark', title: 'Dark' },
          { value: 'system', title: 'System' },
        ],
      },
    },
    fontScale: {
      description: 'OS font scale — 2 is the 200% case 04 §4.2 requires',
      toolbar: {
        items: [
          { value: 1, title: '100%' },
          { value: 1.3, title: '130%' },
          { value: 2, title: '200%' },
        ],
      },
    },
    lite: {
      description: 'lite mode (04 §7.3)',
      toolbar: {
        items: [
          { value: false, title: 'lite off' },
          { value: true, title: 'lite on' },
        ],
      },
    },
    reduceMotion: {
      description: 'Reduced motion',
      toolbar: {
        items: [
          { value: false, title: 'motion on' },
          { value: true, title: 'reduced motion' },
        ],
      },
    },
  },
};

export default preview;
