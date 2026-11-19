import type { Meta, StoryObj } from '@storybook/react';
import { BothThemes } from './bothThemes.js';
import { HStack, Stack } from '../primitives/Stack.js';
import { RankInsignia, type HilshaRank, type RankPips } from './RankInsignia.js';

const meta: Meta<typeof RankInsignia> = {
  title: 'Learning/RankInsignia',
  component: RankInsignia,
};
export default meta;

type Story = StoryObj<typeof RankInsignia>;

const RANKS = [1, 2, 3, 4] as const satisfies readonly HilshaRank[];
const SIZES = ['xs', 'sm', 'lg'] as const;
const PIPS = [1, 3, 5] as const satisfies readonly RankPips[];

/** Every rank, every size, pips at 1, 3 and 5. Both themes. Names follow the locale (Bangla by default). */
export const Ranks: Story = {
  render: () => (
    <BothThemes
      render={() => (
        <Stack gap={4}>
          {RANKS.map((rank) => (
            <Stack key={rank} gap={3}>
              {SIZES.map((size) => (
                <HStack key={size} gap={4} align="center" wrap>
                  {PIPS.map((pips) => (
                    <RankInsignia key={pips} rank={rank} pips={pips} size={size} />
                  ))}
                </HStack>
              ))}
            </Stack>
          ))}
        </Stack>
      )}
    />
  ),
};
