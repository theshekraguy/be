import type { Meta, StoryObj } from '@storybook/react';
import { translate } from '@boro/i18n';
import { BothThemes } from './bothThemes.js';
import { Stack } from '../primitives/Stack.js';
import { GoalRing } from './GoalRing.js';

const meta: Meta<typeof GoalRing> = { title: 'Learning/GoalRing', component: GoalRing };
export default meta;

type Story = StoryObj<typeof GoalRing>;

function label(earned: number, target: number): string {
  return translate('lesson.dailyGoal', { earned, target });
}

/** Empty, part-way, exactly full, and past the goal. Static in both themes. */
export const States: Story = {
  render: () => (
    <BothThemes
      render={() => (
        <Stack gap={3}>
          <GoalRing value={0} target={20} size="md" accessibilityLabel={label(0, 20)} />
          <GoalRing value={8} target={20} size="md" accessibilityLabel={label(8, 20)} />
          <GoalRing value={20} target={20} size="md" accessibilityLabel={label(20, 20)} />
          <GoalRing value={30} target={20} size="sm" accessibilityLabel={label(30, 20)} />
        </Stack>
      )}
    />
  ),
};
