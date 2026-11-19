import type { Meta, StoryObj } from '@storybook/react';
import { BothThemes } from './bothThemes.js';
import { LocaleProvider } from '../i18n/LocaleProvider.js';
import { Stack } from '../primitives/Stack.js';
import { Text } from '../primitives/Text.js';
import { ExerciseShell } from './ExerciseShell.js';
import { OptionChip } from './OptionChip.js';

const prompt = { bn: 'সঠিক ইংরেজি শব্দটা বেছে নাও', en: 'Choose the right English word' };

const meta: Meta<typeof ExerciseShell> = {
  title: 'Learning/ExerciseShell',
  component: ExerciseShell,
};
export default meta;

type Story = StoryObj<typeof ExerciseShell>;

/** Progress, hearts, the prompt, the body, and the slab. `null` hearts render nothing. */
export const States: Story = {
  render: () => (
    <BothThemes
      render={() => (
        <Stack gap={6}>
          <ExerciseShell prompt={prompt} progress={0.4} hearts={3} onCheck={() => undefined}>
            <OptionChip id="cat" label="cat" state="selected" />
            <OptionChip id="dog" label="dog" />
          </ExerciseShell>
          <ExerciseShell
            prompt={prompt}
            progress={1}
            hearts={null}
            onCheck={() => undefined}
            ctaDisabled
          >
            <Text token="body-m">হার্ট বন্ধ — সারিটা নেই</Text>
          </ExerciseShell>
          <ExerciseShell prompt={prompt} progress={0} hearts="unlimited" onCheck={() => undefined}>
            <Text token="body-m">আনলিমিটেড</Text>
          </ExerciseShell>
          <ExerciseShell prompt={prompt} progress={0.2} hearts={0} onCheck={() => undefined}>
            <Text token="body-m">হার্ট শেষ, সারিটা থাকে</Text>
          </ExerciseShell>
        </Stack>
      )}
    />
  ),
};

/** The prompt follows the locale. Bangla is what you get with no provider. */
export const English: Story = {
  render: () => (
    <LocaleProvider locale="en">
      <ExerciseShell prompt={prompt} progress={0.5} hearts={2} onCheck={() => undefined}>
        <Text token="body-m">The prompt above is the English line.</Text>
      </ExerciseShell>
    </LocaleProvider>
  ),
};
