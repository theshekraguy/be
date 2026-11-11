import type { Meta, StoryObj } from '@storybook/react';
import { typography } from '@boro/tokens';
import { Text } from './Text.js';
import { Stack } from './Stack.js';

const meta: Meta<typeof Text> = {
  title: 'Primitives/Text',
  component: Text,
  args: { token: 'body-l', children: 'The quick brown fox' },
};
export default meta;

type Story = StoryObj<typeof Text>;

export const Default: Story = {};

/** `04 §4.3`'s conjunct list. If any of these shows a visible hasanta instead of a
 *  ligature, the bundled Bangla face is wrong — see `11 §8.3`. */
export const BanglaConjuncts: Story = {
  render: () => (
    <Stack gap={3}>
      <Text token="title-m">ক্ষ · ঙ্গ · ষ্ট · হ্ম · ন্ত্র · স্ত্র · ক্ত · দ্ধ</Text>
      <Text token="body-l">র্ক · ক্‌ · ব্‌ — reph and hasanta positioning</Text>
      <Text token="display-l">ইলিশ করো বড়, ইংলিশ স্কিল গড়ো</Text>
    </Stack>
  ),
};

/** A mixed run must not drop its Bangla to an OS font (`04 §4.1`). */
export const MixedScript: Story = {
  args: { children: 'তোমার streak আজ ৭ দিন — keep going!' },
};

/** Bangla prose ends in দাড়ি, not a period (`04 §4.3`). */
export const BanglaPunctuation: Story = {
  args: { token: 'body-l', children: 'আজকের পাঠ শেষ। Next lesson unlocked.' },
};

export const EveryToken: Story = {
  render: () => (
    <Stack gap={2}>
      {(Object.keys(typography) as Array<keyof typeof typography>).map((token) => (
        <Text key={token} token={token}>
          {token} — অক্ষর Aa 123
        </Text>
      ))}
    </Stack>
  ),
};

/** `04 §4.2` requires 200% to work without clipping on a 360 dp screen. Switch the
 *  font-scale toolbar to 200% and check `title-l` + `body-l` together. */
export const DynamicType: Story = {
  render: () => (
    <Stack gap={3} style={{ maxWidth: 360 }}>
      <Text token="title-l">সাপ্তাহিক লক্ষ্য পূরণ হয়েছে</Text>
      <Text token="body-l">তুমি এই সপ্তাহে সাতটি পাঠ শেষ করেছ এবং ৪২০ XP অর্জন করেছ।</Text>
    </Stack>
  ),
};
