import type { Meta, StoryObj } from '@storybook/react';
import { translate, type BnKey } from '@boro/i18n';
import { space } from '@boro/tokens';
import { Stack } from '../primitives/Stack.js';
import { BothThemes } from './bothThemes.js';
import { SkillRadar, type SkillRadarAxis } from './SkillRadar.js';

const meta: Meta<typeof SkillRadar> = { title: 'Learning/SkillRadar', component: SkillRadar };
export default meta;

type Story = StoryObj<typeof SkillRadar>;

/** Wide enough for six labels. Three `lg` steps of the space scale. */
const WIDTH = space[13] * 3;

const LABEL_KEY = {
  grammar: 'report.skill.grammar',
  vocabulary: 'report.skill.vocabulary',
  listening: 'report.skill.listening',
  speaking: 'report.skill.speaking',
  reading: 'report.skill.reading',
  writing: 'report.skill.writing',
} as const satisfies Record<string, BnKey>;

type SkillName = keyof typeof LABEL_KEY;

function axis(name: SkillName, radius: number, muted: boolean): SkillRadarAxis {
  const label = translate(LABEL_KEY[name]);
  return {
    id: name,
    label,
    radius,
    muted,
    accessibilityLabel: muted ? translate('report.notStarted', { skill: label }) : label,
  };
}

/** A mixed chart, and one where nothing has been started. Static, both themes. */
export const States: Story = {
  render: () => (
    <BothThemes
      render={() => (
        <Stack gap={5}>
          <SkillRadar
            width={WIDTH}
            axes={[
              axis('grammar', 0.8, false),
              axis('vocabulary', 0.45, false),
              axis('listening', 0.2, false),
              axis('speaking', 0, true),
              axis('reading', 0.6, false),
              axis('writing', 1, false),
            ]}
          />
          <SkillRadar
            width={WIDTH}
            axes={[
              axis('grammar', 0, true),
              axis('vocabulary', 0, true),
              axis('listening', 0, true),
              axis('speaking', 0, true),
              axis('reading', 0, true),
              axis('writing', 0, true),
            ]}
          />
        </Stack>
      )}
    />
  ),
};
