import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { translate } from '@boro/i18n';
import { Button } from '../controls/Button.js';
import { Stack } from '../primitives/Stack.js';
import { BothThemes } from '../learning/bothThemes.js';
import { ExplainSheet, type ExplainSheetExplanation } from './ExplainSheet.js';

const meta: Meta<typeof ExplainSheet> = {
  title: 'Containers/ExplainSheet',
  component: ExplainSheet,
};
export default meta;

type Story = StoryObj<typeof ExplainSheet>;

const SAMPLE: ExplainSheetExplanation = {
  id: '01932000-0000-7000-8000-0000000000e1',
  skillId: '01932000-0000-7000-8000-0000000000e0',
  tier: 1,
  rule: { bn: 'a/an দিয়ে একটা বোঝায়।', en: 'a/an means one.' },
  examples: [
    { en: 'I have a fish.', bn: 'আমার একটা মাছ আছে।' },
    { en: 'She has an idea.', bn: 'তার একটা আইডিয়া আছে।' },
  ],
  bdErrorWarning: {
    bn: 'বাংলায় a/an বাদ পড়ে।',
    en: 'Bangla drops a/an.',
  },
};

function Demo({
  status,
  explanation,
  tier = 1,
}: {
  readonly status: 'loading' | 'ready' | 'error';
  readonly explanation: ExplainSheetExplanation | null;
  readonly tier?: 1 | 2;
}): React.ReactElement {
  const [open, setOpen] = useState(true);
  const body = explanation === null ? null : { ...explanation, tier };
  return (
    <Stack gap={4}>
      <Button label={translate('lesson.explain')} onPress={() => setOpen(true)} />
      <ExplainSheet
        visible={open}
        onClose={() => setOpen(false)}
        locale="bn"
        status={status}
        explanation={body}
      />
    </Stack>
  );
}

export const Ready: Story = {
  render: () => <BothThemes render={() => <Demo status="ready" explanation={SAMPLE} />} />,
};

export const Tier2: Story = {
  render: () => <BothThemes render={() => <Demo status="ready" explanation={SAMPLE} tier={2} />} />,
};

export const Loading: Story = {
  render: () => <BothThemes render={() => <Demo status="loading" explanation={null} />} />,
};

export const ErrorState: Story = {
  render: () => <BothThemes render={() => <Demo status="error" explanation={null} />} />,
};
