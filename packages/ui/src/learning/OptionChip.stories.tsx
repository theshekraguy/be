import { useState, type ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { BothThemes } from './bothThemes.js';
import { Stack } from '../primitives/Stack.js';
import { OptionChip, type OptionChipState } from './OptionChip.js';

const meta: Meta<typeof OptionChip> = {
  title: 'Learning/OptionChip',
  component: OptionChip,
};
export default meta;

type Story = StoryObj<typeof OptionChip>;

const STATES: readonly OptionChipState[] = ['default', 'selected', 'correct', 'wrong', 'disabled'];

export const States: Story = {
  render: () => (
    <BothThemes
      render={() => (
        <Stack gap={3}>
          {STATES.map((state) => (
            <OptionChip key={state} id={state} label={state} state={state} />
          ))}
        </Stack>
      )}
    />
  ),
};

function McqDemo(): ReactNode {
  const [id, setId] = useState<string | null>(null);
  const options = [
    { id: 'cat', label: 'cat' },
    { id: 'dog', label: 'dog' },
    { id: 'fish', label: 'fish' },
  ];
  return (
    <Stack gap={3}>
      {options.map((option) => (
        <OptionChip
          key={option.id}
          id={option.id}
          label={option.label}
          state={id === option.id ? 'selected' : 'default'}
          onPress={setId}
        />
      ))}
    </Stack>
  );
}

export const ChooseOne: Story = { render: () => <McqDemo /> };
