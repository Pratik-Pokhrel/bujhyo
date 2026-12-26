import Animated, { useAnimatedProps } from 'react-native-reanimated';
import Svg, { G, Rect, Text as SvgText } from 'react-native-svg';

import type { Theme } from '@/theme/colors';

import { BlockFrame, type Canvas } from './BlockFrame';
import { cellLayout, MAX_CELLS, type CellLayout } from './layout';
import { useMovingValue } from './motion';
import { CELL_FONT_FAMILY, cellFontSize, cellText, readLabel, spokenValue } from './text';
import type { BlockProps } from './types';

const AnimatedRect = Animated.createAnimatedComponent(Rect);

/** Font size of the slot numbers under the cells, before the phone's font scale. */
const SLOT_NUMBER_SIZE = 12;

/**
 * Block 2, Memory grid (plan, section 10): slots that fill, empty and flash.
 * Used for frames, cache lines, buffers and registers.
 *
 * State: `slots` (how many), `cells` (the value in each slot, null when empty),
 * `flash` (indexes of the slots that changed at this step) and `label` (optional).
 * Anything else, or anything it cannot use, is ignored, so an older app still
 * shows a newer lesson. At most MAX_CELLS slots are used.
 */
export function readMemoryGrid(state: BlockProps['state']) {
  const cells: unknown[] = Array.isArray(state.cells) ? state.cells : [];
  const asked =
    typeof state.slots === 'number' && Number.isInteger(state.slots) && state.slots > 0
      ? state.slots
      : cells.length;
  const slots = Math.min(asked, MAX_CELLS);
  const values = Array.from({ length: slots }, (_, index) => cells[index] ?? null);
  const flash = new Set(
    (Array.isArray(state.flash) ? state.flash : []).filter(
      (index): index is number => Number.isInteger(index) && index >= 0 && index < slots,
    ),
  );
  return { label: readLabel(state.label), values, flash };
}

/**
 * The line a screen reader says, e.g. "Memory (3 frames): 7, empty, empty. Just changed: slot 1."
 * Slots are counted from 1, as the numbers under them are.
 */
export function describeMemoryGrid(state: BlockProps['state']): string {
  const { label, values, flash } = readMemoryGrid(state);
  const contents = values.length > 0 ? values.map(spokenValue).join(', ') : 'none';
  const line = `${label ?? 'Slots'}: ${contents}.`;
  const changed = [...flash].sort((a, b) => a - b).map((index) => index + 1);
  if (changed.length === 0) return line;
  if (changed.length === 1) return `${line} Just changed: slot ${changed[0]}.`;
  return `${line} Just changed: slots ${changed.slice(0, -1).join(', ')} and ${changed.at(-1)}.`;
}

export function MemoryGrid({ state, instant }: BlockProps) {
  const { label, values, flash } = readMemoryGrid(state);
  return (
    <BlockFrame label={label} description={describeMemoryGrid(state)} instant={instant}>
      {(canvas) => <GridDrawing values={values} flash={flash} canvas={canvas} />}
    </BlockFrame>
  );
}

type GridDrawingProps = { values: unknown[]; flash: ReadonlySet<number>; canvas: Canvas };

function GridDrawing({ values, flash, canvas }: GridDrawingProps) {
  const numberSize = Math.round(SLOT_NUMBER_SIZE * Math.max(1, canvas.fontScale));
  const layout = cellLayout(values.length, canvas.width, canvas.fontScale, numberSize + 6);

  return (
    <Svg width={layout.width} height={layout.height}>
      {values.map((value, index) => (
        <Slot
          key={index}
          index={index}
          value={value}
          flashed={flash.has(index)}
          layout={layout}
          numberSize={numberSize}
          reduceMotion={canvas.reduceMotion}
          theme={canvas.theme}
        />
      ))}
    </Svg>
  );
}

type SlotProps = {
  index: number;
  value: unknown;
  flashed: boolean;
  layout: CellLayout;
  numberSize: number;
  reduceMotion: boolean;
  theme: Theme;
};

function Slot(props: SlotProps) {
  const { index, value, flashed, layout, numberSize, reduceMotion, theme } = props;
  const { x, y } = layout.position(index);
  const { size } = layout;
  const text = cellText(value);
  const fontSize = cellFontSize(text, size, layout.fontSize);

  // A changed slot's highlight fades in, or appears at once with reduce motion on.
  const glow = useMovingValue(flashed ? 1 : 0, reduceMotion);
  const glowProps = useAnimatedProps(() => ({ fillOpacity: glow.get() }));

  return (
    <G>
      <Rect
        testID={`memory-cell-${index}`}
        x={x}
        y={y}
        width={size}
        height={size}
        rx={6}
        fill={theme.cell}
      />
      <AnimatedRect
        testID={`memory-glow-${index}`}
        animatedProps={glowProps}
        x={x}
        y={y}
        width={size}
        height={size}
        rx={6}
        fill={theme.accentFill}
      />
      {/* Never colour alone (plan, section 17): a changed slot also gets a thick outline. */}
      <Rect
        testID={`memory-slot-${index}`}
        x={x}
        y={y}
        width={size}
        height={size}
        rx={6}
        fill="none"
        stroke={flashed ? theme.accent : theme.cellBorder}
        strokeWidth={flashed ? 3 : 1.5}
      />
      <SvgText
        x={x + size / 2}
        y={y + size / 2 + fontSize * 0.35}
        fontFamily={CELL_FONT_FAMILY}
        fontSize={fontSize}
        fill={theme.text}
        textAnchor="middle"
      >
        {text}
      </SvgText>
      <SvgText
        x={x + size / 2}
        y={y + size + numberSize + 2}
        fontFamily={CELL_FONT_FAMILY}
        fontSize={numberSize}
        fill={theme.textSecondary}
        textAnchor="middle"
      >
        {String(index + 1)}
      </SvgText>
    </G>
  );
}
