import type { Meta, StoryObj } from '@storybook/react';
import { BothThemes } from '../learning/bothThemes.js';
import { HStack } from '../primitives/Stack.js';
import { HilsaMark } from './HilsaMark.js';

const meta: Meta<typeof HilsaMark> = { title: 'Illustration/HilsaMark', component: HilsaMark };
export default meta;

type Story = StoryObj<typeof HilsaMark>;

/** The brand fish: solid, as a faint background mark, and with bubbles for an empty state. */
export const Marks: Story = {
  render: () => (
    <BothThemes
      render={() => (
        <HStack gap={5} align="center">
          <HilsaMark width={64} />
          <HilsaMark width={96} opacity={0.15} />
          <HilsaMark width={56} bubbles color="text/tertiary" />
        </HStack>
      )}
    />
  ),
};
