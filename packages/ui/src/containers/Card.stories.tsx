import type { Meta, StoryObj } from '@storybook/react';
import { Card } from './Card.js';
import { Stack } from '../primitives/Stack.js';
import { Text } from '../primitives/Text.js';

const meta: Meta<typeof Card> = { title: 'Containers/Card', component: Card };
export default meta;

type Story = StoryObj<typeof Card>;

/** Switch the theme toolbar to Dark: `04 §6.3` says elevation becomes surface
 *  lightness there, so the shadows disappear and the surface lifts instead. */
export const Levels: Story = {
  render: () => (
    <Stack gap={4}>
      {(['flat', 'raised', 'overlay'] as const).map((level) => (
        <Card key={level} level={level}>
          <Text token="title-s">{level}</Text>
          <Text token="body-m">তিনটি গাছ আজ বেড়েছে</Text>
        </Card>
      ))}
    </Stack>
  ),
};
