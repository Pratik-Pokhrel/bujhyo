import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, useColorScheme, useWindowDimensions, View } from 'react-native';

import { colors, type Theme } from '@/theme/colors';

import { useReduceMotion } from './motion';

/** What a block draws into: its width, the phone's settings and the colours to use. */
export type Canvas = { width: number; fontScale: number; reduceMotion: boolean; theme: Theme };

type BlockFrameProps = {
  /** Shown above the drawing when the lesson gives one. */
  label?: string;
  /** The one line a screen reader says instead of the drawing (plan, section 17). */
  description: string;
  /** Draws the block. Called only once the width is known, so nothing moves after it first appears. */
  children: (canvas: Canvas) => ReactNode;
};

/**
 * What every block shares. To a screen reader the block is one image with a
 * one-line description; colours follow the phone's light or dark setting.
 */
export function BlockFrame({ label, description, children }: BlockFrameProps) {
  const theme = colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const { fontScale } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const [width, setWidth] = useState<number>();

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={description}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={styles.frame}
    >
      {label ? <Text style={[styles.label, { color: theme.textSecondary }]}>{label}</Text> : null}
      {width === undefined ? null : children({ width, fontScale, reduceMotion, theme })}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { alignSelf: 'stretch' },
  label: { fontSize: 14, marginBottom: 6 },
});
