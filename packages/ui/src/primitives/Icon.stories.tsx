import type { Meta, StoryObj } from '@storybook/react';
import { ICONS, ICON_SIZES, Icon } from './Icon.js';
import { HStack, Stack } from './Stack.js';
import { Text } from './Text.js';

const meta: Meta<typeof Icon> = { title: 'Primitives/Icon', component: Icon };
export default meta;

type Story = StoryObj<typeof Icon>;

export const AllIcons: Story = {
  render: () => (
    <Stack gap={3}>
      {(Object.keys(ICONS) as Array<keyof typeof ICONS>).map((name) => (
        <HStack key={name} gap={3} align="center">
          <Icon name={name} />
          <Text token="body-m">{name}</Text>
        </HStack>
      ))}
    </Stack>
  ),
};

/** `xs` is 16 px for list rows — the size that shows whether a path survives
 *  being drawn small on the floor device. */
export const Sizes: Story = {
  render: () => (
    <HStack gap={4} align="center">
      {(Object.keys(ICON_SIZES) as Array<keyof typeof ICON_SIZES>).map((size) => (
        <Icon key={size} name="flame" size={size} color="reward/text" />
      ))}
    </HStack>
  ),
};
