import { useState, type ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { BothThemes } from './bothThemes.js';
import { Stack } from '../primitives/Stack.js';
import { BlankInput, type BlankAnswer } from './BlankInput.js';

const CHIPS = [
  { id: 'go', text: 'go' },
  { id: 'goes', text: 'goes' },
  { id: 'going', text: 'going' },
];

const meta: Meta<typeof BlankInput> = {
  title: 'Learning/BlankInput',
  component: BlankInput,
};
export default meta;

type Story = StoryObj<typeof BlankInput>;

export const States: Story = {
  render: () => (
    <BothThemes
      render={() => (
        <Stack gap={5}>
          <BlankInput template="I ___ fish." value={null} onChange={() => undefined} />
          <BlankInput template="___" fullWidth value={null} onChange={() => undefined} />
          <BlankInput
            template="I ___ fish."
            value={{ kind: 'text', text: 'like' }}
            onChange={() => undefined}
          />
          <BlankInput
            template="She ___ to school."
            chips={CHIPS}
            value={null}
            onChange={() => undefined}
          />
          <BlankInput
            template="She ___ to school."
            chips={CHIPS}
            value={{ kind: 'chip', id: 'goes' }}
            onChange={() => undefined}
          />
          <BlankInput
            template="She ___ to school."
            chips={CHIPS}
            value={{ kind: 'chip', id: 'goes' }}
            onChange={() => undefined}
            disabled
          />
        </Stack>
      )}
    />
  ),
};

function TypedDemo(): ReactNode {
  const [value, setValue] = useState<BlankAnswer | null>(null);
  return <BlankInput template="I ___ fish." value={value} onChange={setValue} />;
}

function ChipDemo(): ReactNode {
  const [value, setValue] = useState<BlankAnswer | null>(null);
  return (
    <BlankInput template="She ___ to school." chips={CHIPS} value={value} onChange={setValue} />
  );
}

export const TypeTheGap: Story = { render: () => <TypedDemo /> };
export const TapAChip: Story = { render: () => <ChipDemo /> };
