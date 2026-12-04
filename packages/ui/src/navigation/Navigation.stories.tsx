import type { Meta, StoryObj } from '@storybook/react';
import { BothThemes } from '../learning/bothThemes.js';
import { Banner } from '../containers/Banner.js';
import { ListRow } from '../containers/ListRow.js';
import { Card } from '../containers/Card.js';
import { RiverProgress } from '../learning/RiverProgress.js';
import { Stack } from '../primitives/Stack.js';
import { NavBar, StatusChip, TopBar } from './Bars.js';
import { TabBar } from './TabBar.js';

const meta: Meta = { title: 'Shell/App shell (04 §6.6–§6.12)' };
export default meta;
type Story = StoryObj;

const noop = (): void => undefined;

export const Shell: Story = {
  render: () => (
    <BothThemes
      render={() => (
        <Stack gap={4}>
          <TopBar
            title="বড় ইলিশ"
            right={
              <>
                <StatusChip
                  icon="flame"
                  iconColor="reward/text"
                  value="3"
                  accessibilityLabel="৩ দিনের স্ট্রিক"
                  onPress={noop}
                />
                <StatusChip
                  icon="pearl"
                  iconColor="reward/text"
                  value="12"
                  accessibilityLabel="১২টা মুক্তা, সিঙ্ক বাকি"
                  onPress={noop}
                  syncing
                />
              </>
            }
          />
          <Banner
            icon="offline"
            message="ইন্টারনেট নেই। যা আছে তা-ই দেখাচ্ছি"
            actionLabel="আবার চেষ্টা"
            onAction={noop}
          />
          <NavBar title="সেটিংস" backLabel="ফিরে যাও" onBack={noop} />
          <Card>
            <ListRow
              icon="chart"
              label="রিপোর্ট"
              detail="এই সপ্তাহ · 40 XP"
              onPress={noop}
              divider
            />
            <ListRow icon="trophy" label="অর্জন" value="৩টা খোলা" onPress={noop} />
          </Card>
          <RiverProgress progress={0.35} />
          <RiverProgress progress={0.7} run={3} />
          <TabBar
            items={[
              { key: 'h', label: 'বাড়ি', icon: 'home', active: true, onPress: noop },
              { key: 'l', label: 'শেখো', icon: 'path', active: false, onPress: noop },
              { key: 'r', label: 'রিভিউ', icon: 'review', active: false, onPress: noop },
              { key: 'f', label: 'বন', icon: 'tree', active: false, onPress: noop },
              { key: 'm', label: 'আমি', icon: 'profile', active: false, onPress: noop },
            ]}
          />
        </Stack>
      )}
    />
  ),
};
