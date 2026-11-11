import { ScrollView } from 'react-native';
import { Button, Card, HStack, Icon, Stack, Text, useTheme } from '@boro/ui';
import { translate as t } from '@boro/i18n';

/**
 * The shell screen for T-006. It exists to prove the stack end to end — fonts,
 * both themes, the type scale, Bangla conjuncts, the slab CTA — not to be the home
 * screen. The real one is T-036, after the XP and streak engine it displays.
 */
export default function Home(): React.ReactElement {
  const theme = useTheme();

  return (
    <ScrollView
      style={{ backgroundColor: theme.colors['bg/page'] }}
      contentContainerStyle={{ padding: 16, gap: 16 }}
    >
      <Stack gap={2}>
        <Text token="display-m">{t('app.name')}</Text>
        <Text token="body-l" color="text/secondary">
          {t('app.tagline')}
        </Text>
      </Stack>

      <Card>
        <Stack gap={3}>
          <Text token="title-s">{t('nav.learn')}</Text>
          <HStack gap={3} align="center">
            <Icon
              name="flame"
              color="reward/text"
              accessibilityLabel={t('streak.days', { count: 7 })}
            />
            <Text token="num-stat">৭</Text>
            <Icon name="leaf" color="success/text" />
            <Text token="num-stat">১২</Text>
          </HStack>
          <Button variant="slab" size="lg" label={t('lesson.continue')} haptic="buttonPress" />
        </Stack>
      </Card>

      <Card level="flat">
        <Stack gap={2}>
          <Text token="label-s" color="text/tertiary">
            04 §4.3
          </Text>
          <Text token="title-m">ক্ষ · ঙ্গ · ষ্ট · হ্ম · ন্ত্র · স্ত্র · ক্ত · দ্ধ</Text>
          <Text token="body-m">র্ক · ব্‌ — reph and hasanta, mixed with Latin</Text>
        </Stack>
      </Card>
    </ScrollView>
  );
}
