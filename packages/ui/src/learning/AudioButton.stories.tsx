import type { ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { duration } from '@boro/tokens';
import { BothThemes } from './bothThemes.js';
import { AudioProvider } from '../platform/AudioProvider.js';
import { Stack } from '../primitives/Stack.js';
import { AudioButton } from './AudioButton.js';

const meta: Meta<typeof AudioButton> = {
  title: 'Learning/AudioButton',
  component: AudioButton,
};
export default meta;

type Story = StoryObj<typeof AudioButton>;

export const States: Story = {
  render: () => (
    <BothThemes
      render={() => (
        <Stack gap={3}>
          <AudioButton uri="https://example.com/word.mp3" phase="idle" />
          <AudioButton uri="https://example.com/word.mp3" phase="playing" />
          <AudioButton uri="https://example.com/word.mp3" phase="error" />
          <AudioButton uri="https://example.com/word.mp3" phase="idle" disabled />
        </Stack>
      )}
    />
  ),
};

function Hold({ children }: { readonly children: ReactNode }): ReactNode {
  const play = (uri: string): Promise<void> =>
    uri.endsWith('fail.mp3')
      ? Promise.reject(new Error('unavailable'))
      : new Promise((resolve) => {
          setTimeout(resolve, duration.ambient);
        });
  return (
    <AudioProvider play={play} stop={() => undefined}>
      {children}
    </AudioProvider>
  );
}

/** Press the first to hear the playing state; the second fails and can be retried. */
export const Play: Story = {
  render: () => (
    <Hold>
      <Stack gap={3}>
        <AudioButton uri="https://example.com/word.mp3" />
        <AudioButton uri="https://example.com/fail.mp3" />
      </Stack>
    </Hold>
  ),
};
