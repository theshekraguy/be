import type { StorybookConfig } from '@storybook/react-native-web-vite';

const config: StorybookConfig = {
  stories: ['../src/**/*.stories.tsx'],
  addons: ['@storybook/addon-docs'],
  framework: {
    name: '@storybook/react-native-web-vite',
    options: {},
  },
  viteFinal: (cfg) => {
    cfg.define = { ...cfg.define, __DEV__: 'true' };
    cfg.resolve = {
      ...cfg.resolve,
      alias: {
        ...cfg.resolve?.alias,
        // Same stand-in the tests use, for the same reason.
        'react-native-svg': new URL('../src/__tests__/svgWeb.tsx', import.meta.url).pathname,
        'expo-image': new URL('../src/__tests__/imageWeb.tsx', import.meta.url).pathname,
      },
    };
    return cfg;
  },
};

export default config;
