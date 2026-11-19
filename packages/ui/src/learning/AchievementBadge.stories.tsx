import type { Meta, StoryObj } from '@storybook/react';
import { translate } from '@boro/i18n';
import { BothThemes } from './bothThemes.js';
import { HStack, Stack } from '../primitives/Stack.js';
import { AchievementBadge, BADGE_CATEGORIES, BADGE_TIERS } from './AchievementBadge.js';

const meta: Meta<typeof AchievementBadge> = {
  title: 'Learning/AchievementBadge',
  component: AchievementBadge,
};
export default meta;

type Story = StoryObj<typeof AchievementBadge>;

const CATEGORY_LABEL = {
  learning: 'achievement.first-catch.title',
  streak: 'achievement.streak-7.title',
  social: 'achievement.unlocked',
  forest: 'achievement.first-sprout.title',
  exam: 'achievement.unlocked',
  exploration: 'achievement.bookworm.title',
} as const;

/** Every tier, locked and unlocked, and every category icon. Both themes. */
export const Tiers: Story = {
  render: () => (
    <BothThemes
      render={() => (
        <Stack gap={4}>
          {BADGE_TIERS.map((tier) => (
            <HStack key={tier} gap={4} align="center">
              <AchievementBadge
                tier={tier}
                category="learning"
                locked={false}
                size="md"
                accessibilityLabel={translate('achievement.first-catch.title')}
              />
              <AchievementBadge
                tier={tier}
                category="learning"
                locked
                size="md"
                accessibilityLabel={translate('achievement.locked')}
              />
            </HStack>
          ))}
          <HStack gap={3} align="center">
            {BADGE_CATEGORIES.map((category) => (
              <AchievementBadge
                key={category}
                tier="bronze"
                category={category}
                locked={false}
                size="sm"
                accessibilityLabel={translate(CATEGORY_LABEL[category])}
              />
            ))}
          </HStack>
        </Stack>
      )}
    />
  ),
};
