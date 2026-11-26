import type { Meta, StoryObj } from '@storybook/react';
import { LocaleProvider } from '../i18n/LocaleProvider.js';
import { Stack } from '../primitives/Stack.js';
import { BothThemes } from './bothThemes.js';
import { PathNode } from './PathNode.js';

const meta: Meta<typeof PathNode> = { title: 'Learning/PathNode', component: PathNode };
export default meta;

type Story = StoryObj<typeof PathNode>;

/** Complete (check), current (play), and locked, in both themes and both locales. */
export const States: Story = {
  render: () => (
    <Stack gap={7}>
      <BothThemes
        render={() => (
          <Stack gap={4}>
            <PathNode status="complete" title="বাজার" />
            <PathNode status="current" title="বাজার" />
            <PathNode status="locked" title="বাজার" />
          </Stack>
        )}
      />
      <LocaleProvider locale="en">
        <BothThemes
          render={() => (
            <Stack gap={4}>
              <PathNode status="complete" title="Market" />
              <PathNode status="current" title="Market" />
              <PathNode status="locked" title="Market" />
            </Stack>
          )}
        />
      </LocaleProvider>
    </Stack>
  ),
};
