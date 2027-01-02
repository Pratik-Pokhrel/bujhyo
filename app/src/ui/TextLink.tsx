import { Link, type LinkProps } from 'expo-router';
import { StyleSheet } from 'react-native';

import { useTheme } from '@/theme/useTheme';

type TextLinkProps = Pick<LinkProps, 'href' | 'dismissTo' | 'target'> & { label: string };

/** A link that is only words, as big as every touch target. */
export function TextLink({ label, ...link }: TextLinkProps) {
  const theme = useTheme();

  return (
    <Link {...link} style={[styles.link, { color: theme.accent }]}>
      {label}
    </Link>
  );
}

const styles = StyleSheet.create({
  /** At least 48 high and wide, like every touch target (plan, section 17). */
  link: {
    alignSelf: 'flex-start',
    minWidth: 48,
    minHeight: 48,
    paddingVertical: 12,
    fontSize: 16,
    fontWeight: '600',
  },
});
