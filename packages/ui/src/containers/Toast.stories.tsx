import type { Meta, StoryObj } from '@storybook/react';
import { View } from 'react-native';
import { translate } from '@boro/i18n';
import { space } from '@boro/tokens';
import { BothThemes } from '../learning/bothThemes.js';
import { AchievementBadge } from '../learning/AchievementBadge.js';
import { HStack, Stack } from '../primitives/Stack.js';
import { Text } from '../primitives/Text.js';
import { Toast } from './Toast.js';

const meta: Meta<typeof Toast> = { title: 'Containers/Toast', component: Toast };
export default meta;

type Story = StoryObj<typeof Toast>;

const title = translate('achievement.first-catch.title');

/**
 * The resting toast. `onDismiss` is a no-op here so the auto-dismiss timer
 * does not unmount the story; the behaviour test covers the timer.
 */
export const Resting: Story = {
  render: () => (
    <BothThemes
      render={() => (
        <View style={{ position: 'relative', minHeight: space[12] + space[13] }}>
          <Toast
            accessibilityLabel={translate('achievement.unlockedNamed', { title })}
            onDismiss={() => undefined}
          >
            <HStack gap={3} align="center">
              <AchievementBadge
                tier="bronze"
                category="learning"
                locked={false}
                size="sm"
                accessibilityLabel={title}
              />
              <Stack gap={1} grow>
                <Text token="label-m">{translate('achievement.unlocked')}</Text>
                <Text token="title-s">{title}</Text>
              </Stack>
            </HStack>
          </Toast>
        </View>
      )}
    />
  ),
};
