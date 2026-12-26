import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import type { Theme } from '@/theme/colors';
import { useTheme } from '@/theme/useTheme';

import { useReduceMotion } from './motion';

/**
 * What a block draws into: its width, the phone's settings and the colours to use.
 * `reduceMotion` is true when the block must jump to its new state instead of moving there.
 */
export type Canvas = { width: number; fontScale: number; reduceMotion: boolean; theme: Theme };

type BlockFrameProps = {
  /** Shown above the drawing when the lesson gives one. */
  label?: string;
  /** The one line a screen reader says instead of the drawing (plan, section 17). */
  description: string;
  /** Jump to this state even when the phone allows motion (BlockProps.instant). */
  instant?: boolean;
  /** Draws the block. Called only once the width is known, so nothing moves after it first appears. */
  children: (canvas: Canvas) => ReactNode;
};

/**
 * What every block shares. To a screen reader the block is one image with a
 * one-line description; colours follow the phone's light or dark setting.
 */
export function BlockFrame({ label, description, instant = false, children }: BlockFrameProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const reduceMotion = useReduceMotion() || instant;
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
