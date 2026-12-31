import { renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';

import { colors } from '@/theme/colors';

import { LinkCard } from '../LinkCard';

test('the whole card is one link, at least 48 high, and looks like a card', async () => {
  const Page = () => (
    <LinkCard href="/" title="Operating systems">
      <Text>5 lessons</Text>
    </LinkCard>
  );
  await renderRouter({ index: Page }, { initialUrl: '/' });
  const link = screen.getByRole('link', { name: /^Operating systems/ });
  expect(link).toHaveTextContent('Operating systems5 lessons');
  // The router's Link drops some styles of its child, so look at what is drawn.
  expect(link.children[0]).toHaveStyle({
    minHeight: 48,
    padding: 16,
    borderWidth: 1,
    backgroundColor: colors.dark.surface,
    borderColor: colors.dark.outline,
  });
});
