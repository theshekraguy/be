import type { Meta, StoryObj } from '@storybook/react';
import { Button } from './Button.js';
import { Stack } from '../primitives/Stack.js';
import { Text } from '../primitives/Text.js';

const meta: Meta<typeof Button> = {
  title: 'Controls/Button',
  component: Button,
  args: { label: 'চালিয়ে যাও' },
};
export default meta;

type Story = StoryObj<typeof Button>;

export const Variants: Story = {
  render: () => (
    <Stack gap={3}>
      {(['primary', 'secondary', 'tinted', 'plain', 'danger', 'slab'] as const).map((variant) => (
        <Button key={variant} label={variant} variant={variant} />
      ))}
    </Stack>
  ),
};

/** The lesson CTA — `04 §6.5`'s 3-D slab with a 4 px bottom edge that compresses
 *  on press. Press and hold it to see the face meet the lip. */
export const Slab: Story = {
  args: { variant: 'slab', size: 'lg', label: 'শুরু করো' },
};

export const Sizes: Story = {
  render: () => (
    <Stack gap={3}>
      {(['sm', 'md', 'lg'] as const).map((size) => (
        <Button key={size} label={`size ${size}`} size={size} />
      ))}
    </Stack>
  ),
};

export const States: Story = {
  render: () => (
    <Stack gap={3}>
      <Text token="label-m">loading, then disabled</Text>
      <Button label="জমা দিচ্ছি" loading />
      <Button label="লক করা" disabled />
      <Button label="slab disabled" variant="slab" disabled />
    </Stack>
  ),
};

/** A long Bangla label must wrap or truncate, never shrink the button below 44 pt. */
export const LongLabel: Story = {
  args: { label: 'আজকের পাঠ শুরু করে সাতটি নতুন শব্দ শেখো', variant: 'slab' },
};
