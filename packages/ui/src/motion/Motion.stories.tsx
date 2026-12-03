import type { Meta, StoryObj } from '@storybook/react';
import { BothThemes } from '../learning/bothThemes.js';
import { Stack } from '../primitives/Stack.js';
import { Text } from '../primitives/Text.js';
import { CountUp } from './CountUp.js';
import { PopIn } from './PopIn.js';

const meta: Meta<typeof PopIn> = { title: 'Motion/PopIn and CountUp', component: PopIn };
export default meta;

type Story = StoryObj<typeof PopIn>;

/** A celebration beat: the title pops, the XP counts up, a tile rises after a stagger. */
export const Celebration: Story = {
  render: () => (
    <BothThemes
      render={() => (
        <Stack gap={4}>
          <PopIn>
            <Text token="display-l">পাঠ শেষ!</Text>
          </PopIn>
          <CountUp
            value={27}
            format={(n) => `+${n} XP`}
            token="num-hero"
            color="reward/text"
            accessibilityLabel="27 XP পেলে"
          />
          <PopIn kind="rise" delayMs={160}>
            <Text token="body-m">৪ মুক্তা</Text>
          </PopIn>
        </Stack>
      )}
    />
  ),
};
