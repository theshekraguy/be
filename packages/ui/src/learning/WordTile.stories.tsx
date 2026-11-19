import { useState, type ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { BothThemes } from './bothThemes.js';
import { Stack } from '../primitives/Stack.js';
import { TileTray, WordTile } from './WordTile.js';

const TILES = [
  { id: 'i', text: 'I' },
  { id: 'like', text: 'like' },
  { id: 'fish', text: 'fish' },
  { id: 'rice', text: 'rice' },
] as const;

const meta: Meta<typeof TileTray> = {
  title: 'Learning/WordTile',
  component: TileTray,
};
export default meta;

type Story = StoryObj<typeof TileTray>;

export const States: Story = {
  render: () => (
    <BothThemes
      render={() => (
        <Stack gap={4}>
          <WordTile id="bank" text="like" />
          <WordTile id="placed" text="fish" placed />
          <WordTile id="locked" text="rice" disabled />
          <TileTray tiles={TILES} answer={['i', 'like']} onChange={() => undefined} />
        </Stack>
      )}
    />
  ),
};

function TrayDemo(): ReactNode {
  const [answer, setAnswer] = useState<readonly string[]>([]);
  return <TileTray tiles={TILES} answer={answer} onChange={setAnswer} />;
}

export const Build: Story = { render: () => <TrayDemo /> };
