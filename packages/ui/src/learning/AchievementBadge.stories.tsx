import type { Meta, StoryObj } from '@storybook/react';
import { translate } from '@boro/i18n';
import { BothThemes } from './bothThemes.js';
import { HStack, Stack } from '../primitives/Stack.js';
import { AchievementBadge, BADGE_CATEGORIES, BADGE_TIERS } from './AchievementBadge.js';
import bronze from '@boro/assets/badges/frames/bronze.svg';
import silver from '@boro/assets/badges/frames/silver.svg';
import gold from '@boro/assets/badges/frames/gold.svg';
import firstCatch from '@boro/assets/badges/emblems/first-catch.svg';
import streak7 from '@boro/assets/badges/emblems/streak-7.svg';
import firstSprout from '@boro/assets/badges/emblems/first-sprout.svg';
import bookworm from '@boro/assets/badges/emblems/bookworm.svg';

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

const FRAME = { bronze, silver, gold } as const;

const ART = [
  { emblem: firstCatch, title: 'achievement.first-catch.title', category: 'learning' },
  { emblem: streak7, title: 'achievement.streak-7.title', category: 'streak' },
  { emblem: firstSprout, title: 'achievement.first-sprout.title', category: 'forest' },
  { emblem: bookworm, title: 'achievement.bookworm.title', category: 'exploration' },
] as const;

/** The rickshaw art (`25 §3`): each tier's frame, earned and locked, at every size. Both themes. */
export const RickshawArt: Story = {
  render: () => (
    <BothThemes
      render={() => (
        <Stack gap={4}>
          {BADGE_TIERS.map((tier) => (
            <HStack key={tier} gap={3} align="center">
              {ART.map(({ emblem, title, category }) => (
                <AchievementBadge
                  key={title}
                  tier={tier}
                  category={category}
                  locked={false}
                  size="md"
                  accessibilityLabel={translate(title)}
                  art={{ frame: FRAME[tier], emblem }}
                />
              ))}
              <AchievementBadge
                tier={tier}
                category="learning"
                locked
                size="md"
                accessibilityLabel={translate('achievement.locked')}
                art={{ frame: FRAME[tier], emblem: firstCatch }}
              />
            </HStack>
          ))}
          <HStack gap={3} align="center">
            {(['sm', 'md', 'lg'] as const).map((size) => (
              <AchievementBadge
                key={size}
                tier="gold"
                category="learning"
                locked={false}
                size={size}
                accessibilityLabel={translate('achievement.first-catch.title')}
                art={{ frame: gold, emblem: firstCatch }}
              />
            ))}
          </HStack>
        </Stack>
      )}
    />
  ),
};
