import { Link, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/useTheme';

type LinkCardProps = {
  href: Href;
  title: string;
  /** More about it, under the title. A screen reader reads it as part of the link. */
  children?: ReactNode;
};

/** A card that opens another screen. All of it is the link, so it is easy to hit. */
export function LinkCard({ href, title, children }: LinkCardProps) {
  const theme = useTheme();

  return (
    <Link href={href} asChild>
      {/* The router's Link drops a style that is a function, so the look is on the view inside. */}
      <Pressable style={styles.link}>
        {({ pressed }) => (
          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.outline },
              pressed ? styles.pressed : null,
            ]}
          >
            <Text style={[styles.title, { color: theme.accent }]}>{title}</Text>
            {children}
          </View>
        )}
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  /** Rounded like the card, for the outline a browser draws around the focused link. */
  link: { borderRadius: 16 },
  /** At least 48 high, like every touch target (plan, section 17). */
  card: { minHeight: 48, borderWidth: 1, borderRadius: 16, padding: 16, gap: 6 },
  title: { fontSize: 18, fontWeight: '600' },
  pressed: { opacity: 0.8 },
});
