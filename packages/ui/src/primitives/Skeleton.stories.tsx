import type { Meta, StoryObj } from '@storybook/react';
import { typography } from '@boro/tokens';
import { Skeleton, TextSkeleton } from './Skeleton.js';
import { Stack } from './Stack.js';
import { Text } from './Text.js';
import { Card } from '../containers/Card.js';

const meta: Meta<typeof Skeleton> = { title: 'Primitives/Skeleton', component: Skeleton };
export default meta;

type Story = StoryObj<typeof Skeleton>;

/** The skeleton and the loaded card side by side: nothing may move when the real
 *  content arrives (`04 §6`, and never a spinner on a learning screen). */
export const MatchesItsContent: Story = {
  render: () => (
    <Stack gap={4}>
      <Card>
        <TextSkeleton lineHeight={typography['title-s'].lineHeightBn ?? 23} />
        <Skeleton width="100%" height={8} />
        <TextSkeleton lineHeight={typography['body-m'].lineHeightBn ?? 23} lines={3} />
      </Card>
      <Card>
        <Text token="title-s">শব্দভাণ্ডার</Text>
        <Text token="body-m">তুমি এই সপ্তাহে সাতটি পাঠ শেষ করেছ এবং চারটি নতুন গাছ লাগিয়েছ।</Text>
      </Card>
    </Stack>
  ),
};
