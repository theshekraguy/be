import type { Meta, StoryObj } from '@storybook/react';
import { BothThemes } from './bothThemes.js';
import { Stack } from '../primitives/Stack.js';
import { HeartRow } from './HeartRow.js';

const meta: Meta<typeof HeartRow> = { title: 'Learning/HeartRow', component: HeartRow };
export default meta;

type Story = StoryObj<typeof HeartRow>;

/** `null` is the disabled surface — the row is absent, not an empty meter. */
export const States: Story = {
  render: () => (
    <BothThemes
      render={() => (
        <Stack gap={3}>
          <HeartRow hearts={5} />
          <HeartRow hearts={1} />
          <HeartRow hearts={0} />
          <HeartRow hearts="unlimited" />
          <HeartRow hearts={null} />
        </Stack>
      )}
    />
  ),
};
