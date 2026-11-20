import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { translate } from '@boro/i18n';
import { Button } from '../controls/Button.js';
import { Stack } from '../primitives/Stack.js';
import { Text } from '../primitives/Text.js';
import { BothThemes } from '../learning/bothThemes.js';
import { BottomSheet } from './BottomSheet.js';

const meta: Meta<typeof BottomSheet> = {
  title: 'Containers/BottomSheet',
  component: BottomSheet,
};
export default meta;

type Story = StoryObj<typeof BottomSheet>;

function Demo(): React.ReactElement {
  const [open, setOpen] = useState(true);
  const label = translate('lesson.explain');
  return (
    <Stack gap={4}>
      <Button label={label} onPress={() => setOpen(true)} />
      <BottomSheet
        visible={open}
        onClose={() => setOpen(false)}
        accessibilityLabel={label}
        testID="story-sheet"
      >
        <Stack gap={4}>
          <Text token="title-m">{label}</Text>
          <Text token="body-m">স্ক্রিম বা ব্যাক চাপলে বন্ধ।</Text>
          <Button label={translate('lesson.explainGotIt')} onPress={() => setOpen(false)} />
        </Stack>
      </BottomSheet>
    </Stack>
  );
}

/** Open sheet in both themes. Toggle lite / reduced-motion in the toolbar. */
export const Open: Story = {
  render: () => <BothThemes render={() => <Demo />} />,
};
