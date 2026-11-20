import { useState, type ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { BothThemes } from './bothThemes.js';
import { Stack } from '../primitives/Stack.js';
import { MatchGrid } from './MatchGrid.js';

const LEFT = [
  { id: 'cat', text: 'cat' },
  { id: 'fish', text: 'fish' },
  { id: 'rice', text: 'rice' },
];
const RIGHT = [
  { id: 'biral', text: 'বিড়াল' },
  { id: 'ilish', text: 'ইলিশ' },
  { id: 'bhat', text: 'ভাত' },
];

const meta: Meta<typeof MatchGrid> = {
  title: 'Learning/MatchGrid',
  component: MatchGrid,
};
export default meta;

type Story = StoryObj<typeof MatchGrid>;

export const States: Story = {
  render: () => (
    <BothThemes
      render={() => (
        <Stack gap={5}>
          <MatchGrid left={LEFT} right={RIGHT} pairs={{}} onChange={() => undefined} />
          <MatchGrid
            left={LEFT}
            right={RIGHT}
            pairs={{}}
            initialArmedLeftId="fish"
            onChange={() => undefined}
          />
          <MatchGrid
            left={LEFT}
            right={RIGHT}
            pairs={{ cat: 'biral' }}
            onChange={() => undefined}
          />
          <MatchGrid
            left={LEFT}
            right={RIGHT}
            pairs={{ cat: 'biral', fish: 'bhat' }}
            verdicts={{ cat: 'correct', fish: 'wrong' }}
            onChange={() => undefined}
          />
        </Stack>
      )}
    />
  ),
};

function MatchDemo(): ReactNode {
  const [pairs, setPairs] = useState<Record<string, string>>({});
  return <MatchGrid left={LEFT} right={RIGHT} pairs={pairs} onChange={setPairs} />;
}

export const Pair: Story = { render: () => <MatchDemo /> };
