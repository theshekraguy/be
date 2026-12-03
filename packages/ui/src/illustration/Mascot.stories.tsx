import type { Meta, StoryObj } from '@storybook/react';
import { BothThemes } from '../learning/bothThemes.js';
import { HStack, Stack } from '../primitives/Stack.js';
import { Mascot } from './Mascot.js';
import chingri from '@boro/assets/mascots/chingri.svg';
import boroBhai from '@boro/assets/mascots/boro-bhai.svg';
import shapla from '@boro/assets/mascots/shapla.svg';
import kakra from '@boro/assets/mascots/kakra.svg';
import neutral from '@boro/assets/mascots/ilu/neutral.svg';
import happy from '@boro/assets/mascots/ilu/happy.svg';
import surprised from '@boro/assets/mascots/ilu/surprised.svg';
import worried from '@boro/assets/mascots/ilu/worried.svg';
import proud from '@boro/assets/mascots/ilu/proud.svg';
import thinking from '@boro/assets/mascots/ilu/thinking.svg';

const meta: Meta<typeof Mascot> = { title: 'Illustration/Mascot', component: Mascot };
export default meta;

type Story = StoryObj<typeof Mascot>;

/** The v0.1 cast (`04 §1.2`) and Ilu's six expressions (`04 §1.3`), at every size. Both themes. */
export const Cast: Story = {
  render: () => (
    <BothThemes
      render={() => (
        <Stack gap={4}>
          <HStack gap={3} align="center">
            {[chingri, boroBhai, shapla, kakra].map((art) => (
              <Mascot key={art} art={art} size="md" />
            ))}
          </HStack>
          <HStack gap={2} align="center">
            {[neutral, happy, surprised, worried, proud, thinking].map((art) => (
              <Mascot key={art} art={art} size="sm" />
            ))}
          </HStack>
          <HStack gap={3} align="center">
            <Mascot art={happy} size="sm" />
            <Mascot art={happy} size="md" />
            <Mascot art={happy} size="lg" />
          </HStack>
        </Stack>
      )}
    />
  ),
};
