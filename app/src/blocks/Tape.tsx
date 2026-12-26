import Animated, { useAnimatedProps } from 'react-native-reanimated';
import Svg, { G, Rect, Text as SvgText } from 'react-native-svg';

import type { Theme } from '@/theme/colors';

import { BlockFrame, type Canvas } from './BlockFrame';
import { cellLayout, MAX_CELLS } from './layout';
import { useMovingValue } from './motion';
import { CELL_FONT_FAMILY, cellFontSize, cellText, readLabel, spokenValue } from './text';
import type { BlockProps } from './types';

const AnimatedRect = Animated.createAnimatedComponent(Rect);

/**
 * Block 1, Tape (plan, section 10): a row of items with a moving cursor.
 * Used for reference strings, input queues, bit strings and array scans.
 *
 * State: `items` (the values), `cursor` (index of the current item, optional) and
 * `label` (optional). Anything else, or anything it cannot use, is ignored, so an
 * older app still shows a newer lesson. Only the first MAX_CELLS items are used.
 */
export function readTape(state: BlockProps['state']) {
  const items: unknown[] = Array.isArray(state.items) ? state.items.slice(0, MAX_CELLS) : [];
  const cursor =
    typeof state.cursor === 'number' &&
    Number.isInteger(state.cursor) &&
    state.cursor >= 0 &&
    state.cursor < items.length
      ? state.cursor
      : undefined;
  return { label: readLabel(state.label), items, cursor };
}

/** The line a screen reader says, e.g. "Pages requested: 7, 0, 1. Current: 0, item 2 of 3." */
export function describeTape(state: BlockProps['state']): string {
  const { label, items, cursor } = readTape(state);
  const values = items.length > 0 ? items.map(spokenValue).join(', ') : 'none';
  const line = `${label ?? 'Items'}: ${values}.`;
  if (cursor === undefined) return line;
  return `${line} Current: ${spokenValue(items[cursor])}, item ${cursor + 1} of ${items.length}.`;
}

export function Tape({ state, instant }: BlockProps) {
  const { label, items, cursor } = readTape(state);
  return (
    <BlockFrame label={label} description={describeTape(state)} instant={instant}>
      {(canvas) => <TapeDrawing items={items} cursor={cursor} canvas={canvas} />}
    </BlockFrame>
  );
}

type TapeDrawingProps = { items: unknown[]; cursor: number | undefined; canvas: Canvas };

function TapeDrawing({ items, cursor, canvas }: TapeDrawingProps) {
  const { theme } = canvas;
  const layout = cellLayout(items.length, canvas.width, canvas.fontScale);

  return (
    <Svg width={layout.width} height={layout.height}>
      {items.map((item, index) => {
        const { x: left, y: top } = layout.position(index);
        const text = cellText(item);
        const fontSize = cellFontSize(text, layout.size, layout.fontSize);
        return (
          <G key={index}>
            <Rect
              testID={`tape-cell-${index}`}
              x={left}
              y={top}
              width={layout.size}
              height={layout.size}
              rx={6}
              fill={theme.cell}
              stroke={theme.cellBorder}
              strokeWidth={1.5}
            />
            {/* Never colour alone (plan, section 17): the current item is also bold. */}
            <SvgText
              testID={`tape-value-${index}`}
              x={left + layout.size / 2}
              y={top + layout.size / 2 + fontSize * 0.35}
              fontFamily={CELL_FONT_FAMILY}
              fontSize={fontSize}
              fontWeight={index === cursor ? '700' : '400'}
              fill={theme.text}
              textAnchor="middle"
            >
              {text}
            </SvgText>
          </G>
        );
      })}
      {cursor === undefined ? null : (
        <Cursor
          {...layout.position(cursor)}
          size={layout.size}
          reduceMotion={canvas.reduceMotion}
          theme={theme}
        />
      )}
    </Svg>
  );
}

type CursorProps = { x: number; y: number; size: number; reduceMotion: boolean; theme: Theme };

/**
 * The outline around the current item. It exists only while there is a current item, so it
 * appears on that item and slides only from one item to another, or jumps with reduce motion on.
 */
function Cursor({ x, y, size, reduceMotion, theme }: CursorProps) {
  const left = useMovingValue(x, reduceMotion);
  const top = useMovingValue(y, reduceMotion);
  const animatedProps = useAnimatedProps(() => ({ x: left.get(), y: top.get() }));

  return (
    <AnimatedRect
      testID="tape-cursor"
      animatedProps={animatedProps}
      width={size}
      height={size}
      rx={6}
      fill="none"
      stroke={theme.accent}
      strokeWidth={3}
    />
  );
}
