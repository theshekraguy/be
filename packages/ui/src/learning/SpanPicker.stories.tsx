import { useState, type ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { BothThemes } from './bothThemes.js';
import { Stack } from '../primitives/Stack.js';
import { Text } from '../primitives/Text.js';
import { SpanPicker, type SpanPickerValue } from './SpanPicker.js';

const LONG =
  'Yesterday I went to the market with my friend and we bought fish, rice, and a little mustard oil for the evening meal at home.';

const meta: Meta<typeof SpanPicker> = {
  title: 'Learning/SpanPicker',
  component: SpanPicker,
};
export default meta;

type Story = StoryObj<typeof SpanPicker>;

export const States: Story = {
  render: () => (
    <BothThemes
      render={() => (
        <Stack gap={5}>
          <Text token="body-l">ভুল শব্দটা খুঁজে ঠিক করো</Text>
          <SpanPicker sentence={LONG} value={{ span: null, text: '' }} onChange={() => undefined} />
          <SpanPicker
            sentence="I  like fish."
            value={{ span: { start: 3, end: 7 }, text: '' }}
            onChange={() => undefined}
          />
          <SpanPicker
            sentence="I  like fish."
            value={{ span: { start: 0, end: 13 }, text: 'love' }}
            onChange={() => undefined}
          />
          <SpanPicker
            sentence={LONG}
            value={{ span: { start: 0, end: 9 }, text: 'Today' }}
            onChange={() => undefined}
            disabled
          />
        </Stack>
      )}
    />
  ),
};

function Demo(): ReactNode {
  const [value, setValue] = useState<SpanPickerValue>({ span: null, text: '' });
  return (
    <Stack gap={4}>
      <Text token="body-l">ভুল শব্দটা খুঁজে ঠিক করো</Text>
      <SpanPicker sentence={LONG} value={value} onChange={setValue} />
    </Stack>
  );
}

export const FindTheMistake: Story = { render: () => <Demo /> };
