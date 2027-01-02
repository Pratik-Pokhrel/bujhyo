import Constants from 'expo-constants';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { lastChecked } from '@/content/lastChecked';
import { useLibrary } from '@/content/useLibrary';
import { useTheme } from '@/theme/useTheme';
import { secondLevel } from '@/ui/secondLevel';
import { TextLink } from '@/ui/TextLink';
import { usePageTitle } from '@/ui/usePageTitle';

const SOURCE = 'https://github.com/Pratik-Pokhrel/bujhyo';
const LESSON_LICENCE = 'https://creativecommons.org/licenses/by-sa/4.0/';

/** /about: what the app is, how old its lessons are, what it saves, and the licences. */
export default function AboutScreen() {
  const theme = useTheme();
  const { answer } = useLibrary();
  const version = Constants.expoConfig?.version;
  usePageTitle('About');

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <TextLink href="/" dismissTo label="All courses" />
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
          About
        </Text>
        <Words>
          Bujhyo (बुझ्यो) is Nepali for “understood”. Each lesson explains one computer science
          concept in small steps, and asks what happens next before it shows you.
        </Words>

        <Section title="Lessons">
          <Words>{lastChecked(answer)}</Words>
          <Words>The app looks for new lessons by itself when it has a connection.</Words>
        </Section>

        <Section title="Privacy">
          <Words>
            There are no accounts, no analytics and no advertising. What the app saves, such as the
            lessons you finished, your bookmarks and your choice of theme, stays on this device, and
            in your phone's own backup if you use one. The lessons come from a website, which sees
            ordinary web requests, as any website does.
          </Words>
        </Section>

        <Section title="Licences">
          <Words>
            © 2026 Pratik Pokhrel. The lessons are under CC BY-SA 4.0: you may share and change them
            if you name the author and keep the same licence. The code is under the MIT licence.
          </Words>
          <TextLink href={LESSON_LICENCE} target="_blank" label="Read the lesson licence" />
          <TextLink href={SOURCE} target="_blank" label="See the code on GitHub" />
        </Section>

        {version === undefined ? null : <Words>{`Version ${version}`}</Words>}
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();

  return (
    <View style={styles.section}>
      <Text
        accessibilityRole="header"
        {...secondLevel}
        style={[styles.heading, { color: theme.text }]}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

function Words({ children }: { children: string }) {
  const theme = useTheme();
  return <Text style={[styles.words, { color: theme.textSecondary }]}>{children}</Text>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  /** One column, never wider than a phone held upright, centred on a wide screen. */
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: 24, gap: 12 },
  title: { fontSize: 30, fontWeight: '300', letterSpacing: -0.3 },
  section: { marginTop: 16, gap: 8 },
  heading: { fontSize: 20, fontWeight: '600' },
  words: { fontSize: 16, lineHeight: 24 },
});
