import { memo, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, { useAnimatedProps, type SharedValue } from 'react-native-reanimated';
import Svg, { G, Rect, Text as SvgText } from 'react-native-svg';

import type { Theme } from '@/theme/colors';

import { BlockFrame, type Canvas } from './BlockFrame';
import { EDGE } from './layout';
import { MOVE_DURATION, useMovingValue } from './motion';
import {
  cellKey,
  describeTableData,
  layoutTable,
  readTable,
  THICK_OUTLINE,
  type PlacedHeader,
  type TableData,
} from './tableLayout';
import { CELL_FONT_FAMILY } from './text';
import { LINE_HEIGHT } from './timelineLayout';
import type { BlockProps } from './types';

const AnimatedRect = Animated.createAnimatedComponent(Rect);
const AnimatedText = Animated.createAnimatedComponent(SvgText);

/** The thick outline of a changed or looked-at cell or row (never colour alone, plan section 17). */
const THICK = THICK_OUTLINE;

/** The line a screen reader says for a table (tableLayout.ts, describeTableData). */
export function describeTable(state: BlockProps['state']): string {
  return describeTableData(readTable(state));
}

/**
 * Block 4, Table (plan, section 10): a grid with a header row whose first column names each
 * row. Cells change between steps; a changed cell is filled and outlined, a looked-at cell or
 * row is outlined, and tags are written out in the cell, under the row's name or under a
 * column's header. tableLayout.ts says what each field means.
 *
 * When a value gets longer or shorter, columns and rows change size. They slide there (plan,
 * section 10) from a few moving values: a left edge and width per column, a height each for the
 * header and the rows, and the lines the header texts and the marks stand on. Every box and text
 * is placed by these, so a highlight that appears on the same step starts where its cell is, and
 * moves with it. A text's size, and where it sits within its row, change at once. Nothing moves
 * on the first draw. While rows or the header get lower the drawing stays tall enough for them,
 * so its bottom is not cut off on the way.
 */
export function Table({ state, instant }: BlockProps) {
  const table = readTable(state);
  return (
    <BlockFrame label={table.label} description={describeTableData(table)} instant={instant}>
      {(canvas) => (
        <>
          <TableDrawing table={table} canvas={canvas} />
          {table.footnote ? (
            <Text style={[styles.footnote, { color: canvas.theme.textSecondary }]}>
              {table.footnote}
            </Text>
          ) : null}
        </>
      )}
    </BlockFrame>
  );
}

/** A column's left edge and width, as they move. */
type Column = { left: SharedValue<number>; width: SharedValue<number> };

/** What every shape and text is placed by. */
type Grid = {
  columns: Column[];
  headerHeight: SharedValue<number>;
  headerBaseline: SharedValue<number>;
  markTop: SharedValue<number>;
  rowHeight: SharedValue<number>;
};

/**
 * A column that is not there yet waits at the right edge, `end`, with no width. The same object
 * at every step: each shape's animation holds it, and a new object would make Reanimated set
 * every one of them up again at each step, which is slow on a phone.
 */
function useColumn(header: PlacedHeader | undefined, end: number, reduceMotion: boolean): Column {
  const left = useMovingValue(header?.x ?? end, reduceMotion);
  const width = useMovingValue(header?.width ?? 0, reduceMotion);
  return useMemo(() => ({ left, width }), [left, width]);
}

/** One call for each column a table can have (MAX_TABLE_COLUMNS), as hooks cannot be in a loop. */
function useColumns(headers: PlacedHeader[], end: number, reduceMotion: boolean): Column[] {
  const c0 = useColumn(headers[0], end, reduceMotion);
  const c1 = useColumn(headers[1], end, reduceMotion);
  const c2 = useColumn(headers[2], end, reduceMotion);
  const c3 = useColumn(headers[3], end, reduceMotion);
  const c4 = useColumn(headers[4], end, reduceMotion);
  const c5 = useColumn(headers[5], end, reduceMotion);
  return useMemo(() => [c0, c1, c2, c3, c4, c5], [c0, c1, c2, c3, c4, c5]);
}

/**
 * A height to make room for: the new one at once when it is bigger, and when it is smaller only
 * after the move, or at once with `atOnce`. A change during a move holds the biggest so far.
 */
function useHeldHeight(height: number, atOnce: boolean): number {
  const [held, setHeld] = useState(height);
  useEffect(() => {
    setHeld((before) => (atOnce ? height : Math.max(before, height)));
    if (atOnce) return;
    const timer = setTimeout(() => setHeld(height), MOVE_DURATION);
    return () => clearTimeout(timer);
  }, [height, atOnce]);
  return atOnce ? height : Math.max(held, height);
}

function TableDrawing({ table, canvas }: { table: TableData; canvas: Canvas }) {
  const layout = layoutTable(table, canvas.width, canvas.fontScale);
  const { theme, reduceMotion } = canvas;
  // False only for the first draw, whose changed cells are filled in place.
  const [drawnBefore, setDrawnBefore] = useState(false);
  useEffect(() => setDrawnBefore(true), []);
  const columns = useColumns(layout.headers, layout.width - EDGE, reduceMotion);
  const headerHeight = useMovingValue(layout.headerHeight, reduceMotion);
  const headerBaseline = useMovingValue(layout.headerBaseline, reduceMotion);
  const markTop = useMovingValue(layout.markTop, reduceMotion);
  const rowHeight = useMovingValue(layout.rowHeight, reduceMotion);
  // The same object at every step, for the reason given at useColumn. With it, a shape or text
  // whose own props are unchanged is not drawn again either (memo).
  const grid: Grid = useMemo(
    () => ({ columns, headerHeight, headerBaseline, markTop, rowHeight }),
    [columns, headerHeight, headerBaseline, markTop, rowHeight],
  );
  // Room for the rows there are now at the heights they ease from. A row that is added or removed
  // is not eased, so the drawing follows it at once.
  const height =
    2 * EDGE +
    useHeldHeight(layout.headerHeight, reduceMotion) +
    table.rows.length * useHeldHeight(layout.rowHeight, reduceMotion);
  const byKey = new Map(layout.cells.map((cell) => [cellKey(cell.row, cell.column), cell]));
  const outlined = (keys: ReadonlySet<string>) =>
    [...keys].flatMap((key) => {
      const cell = byKey.get(key);
      return cell === undefined ? [] : [{ key, cell }];
    });

  return (
    <Svg testID="table-drawing" width={layout.width} height={height}>
      {/* The header row. */}
      {layout.headers.map((header) => (
        <G key={`header-${header.column}`}>
          <HeaderBox
            testID={`table-header-${header.column}`}
            column={grid.columns[header.column]}
            height={grid.headerHeight}
            fill={theme.surface}
            stroke={theme.cellBorder}
          />
          {header.text.lines.map((line, index) => (
            <MovingText
              key={index}
              testID={`table-header-text-${header.column}${index > 0 ? `-line${index + 1}` : ''}`}
              text={line}
              grid={grid}
              column={header.column}
              from={grid.headerBaseline}
              y={-(header.text.lines.length - 1 - index) * header.text.fontSize * LINE_HEIGHT}
              fontSize={header.text.fontSize}
              color={theme.textSecondary}
              bold
            />
          ))}
          {header.mark ? (
            <MovingText
              testID={`table-mark-${header.column}`}
              text={header.mark.lines[0]}
              grid={grid}
              column={header.column}
              from={grid.markTop}
              y={header.mark.fontSize}
              fontSize={header.mark.fontSize}
              color={theme.text}
              italic
            />
          ) : null}
        </G>
      ))}
      {/* Every cell, with its value and tag. */}
      {layout.cells.map((cell) => (
        <G key={`cell-${cell.row}-${cell.column}`}>
          <CellBox
            testID={`table-cell-${cell.row}-${cell.column}`}
            grid={grid}
            row={cell.row}
            column={cell.column}
            fill={theme.cell}
            stroke={theme.cellBorder}
            strokeWidth={1}
          />
          {table.flash.has(cellKey(cell.row, cell.column)) ? (
            <Glow
              grid={grid}
              row={cell.row}
              column={cell.column}
              isNew={drawnBefore}
              reduceMotion={reduceMotion}
              theme={theme}
            />
          ) : null}
          {/* An empty cell draws no text, so there is less to move. */}
          {cell.value.lines[0] === '' ? null : (
            <MovingText
              testID={`table-text-${cell.row}-${cell.column}`}
              text={cell.value.lines[0]}
              grid={grid}
              column={cell.column}
              row={cell.row}
              // A value without a tag stays in the middle of its row as the row changes height.
              middle={!cell.tag}
              y={cell.tag ? cell.value.y - cell.y : cell.value.fontSize * 0.35}
              fontSize={cell.value.fontSize}
              color={theme.text}
              bold={cell.column === 0}
            />
          )}
          {cell.tag ? (
            <MovingText
              testID={`table-tag-${cell.row}-${cell.column}`}
              text={cell.tag.lines[0]}
              grid={grid}
              column={cell.column}
              row={cell.row}
              y={cell.tag.y - cell.y}
              fontSize={cell.tag.fontSize}
              color={theme.text}
              italic
            />
          ) : null}
        </G>
      ))}
      {/* Thick outlines last, so no neighbouring cell covers them. */}
      {[...table.hlRows].map((row) =>
        byKey.has(cellKey(row, 0)) ? (
          <RowOutline
            key={`row-${row}`}
            testID={`table-row-outline-${row}`}
            grid={grid}
            row={row}
            columns={layout.headers.length}
            color={theme.accent}
          />
        ) : null,
      )}
      {outlined(new Set([...table.hl, ...table.flash])).map(({ key, cell }) => (
        <CellBox
          key={`outline-${key}`}
          testID={`table-outline-${cell.row}-${cell.column}`}
          grid={grid}
          row={cell.row}
          column={cell.column}
          inset={THICK / 2}
          fill="none"
          stroke={theme.accent}
          strokeWidth={THICK}
        />
      ))}
    </Svg>
  );
}

/** The top of a row, under the header. */
function rowTop(grid: Grid, row: number) {
  'worklet';
  return EDGE + grid.headerHeight.get() + row * grid.rowHeight.get();
}

type HeaderBoxProps = {
  testID: string;
  column: Column;
  height: SharedValue<number>;
  fill: string;
  stroke: string;
};

const HeaderBox = memo(function HeaderBox({ column, height, ...rest }: HeaderBoxProps) {
  const animatedProps = useAnimatedProps(() => ({
    x: column.left.get(),
    width: Math.max(0, column.width.get()),
    height: height.get(),
  }));
  return <AnimatedRect {...rest} animatedProps={animatedProps} y={EDGE} strokeWidth={1} />;
});

type CellBoxProps = {
  testID: string;
  grid: Grid;
  row: number;
  column: number;
  /** How far inside the cell's edge it is drawn. */
  inset?: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
};

/** A cell's rectangle, or its thick outline. */
const CellBox = memo(function CellBox(props: CellBoxProps) {
  const { grid, row, column: index, inset = 0, ...rest } = props;
  const column = grid.columns[index];
  const animatedProps = useAnimatedProps(() => ({
    x: column.left.get() + inset,
    y: rowTop(grid, row) + inset,
    width: Math.max(0, column.width.get() - 2 * inset),
    height: Math.max(0, grid.rowHeight.get() - 2 * inset),
  }));
  return <AnimatedRect {...rest} animatedProps={animatedProps} />;
});

type RowOutlineProps = { testID: string; grid: Grid; row: number; columns: number; color: string };

const RowOutline = memo(function RowOutline(props: RowOutlineProps) {
  const { testID, grid, row, columns, color } = props;
  const first = grid.columns[0];
  const last = grid.columns[columns - 1];
  const animatedProps = useAnimatedProps(() => ({
    x: first.left.get() + THICK / 2,
    y: rowTop(grid, row) + THICK / 2,
    width: Math.max(0, last.left.get() + last.width.get() - first.left.get() - THICK),
    height: Math.max(0, grid.rowHeight.get() - THICK),
  }));
  return (
    <AnimatedRect
      testID={testID}
      animatedProps={animatedProps}
      fill="none"
      stroke={color}
      strokeWidth={THICK}
    />
  );
});

type GlowProps = {
  grid: Grid;
  row: number;
  column: number;
  isNew: boolean;
  reduceMotion: boolean;
  theme: Theme;
};

/**
 * A changed cell's fill. It fades in at a later step, and appears at once on the first draw or
 * with reduce motion on.
 */
const Glow = memo(function Glow(props: GlowProps) {
  const { grid, row, column: index, isNew, reduceMotion, theme } = props;
  const glow = useMovingValue(1, reduceMotion, isNew ? 0 : 1);
  const column = grid.columns[index];
  const animatedProps = useAnimatedProps(() => ({
    x: column.left.get(),
    y: rowTop(grid, row),
    width: Math.max(0, column.width.get()),
    height: grid.rowHeight.get(),
    fillOpacity: glow.get(),
  }));
  return (
    <AnimatedRect
      testID={`table-glow-${row}-${index}`}
      animatedProps={animatedProps}
      fill={theme.accentFill}
    />
  );
});

type MovingTextProps = {
  testID: string;
  text: string;
  grid: Grid;
  column: number;
  /** The row of a cell's text; left out for a header's text or mark. */
  row?: number;
  /** The moving line a header's text or mark is placed from. */
  from?: SharedValue<number>;
  /** Where the baseline is: from `from`, or from the top of the row or the row's middle. */
  y: number;
  middle?: boolean;
  fontSize: number;
  color: string;
  bold?: boolean;
  italic?: boolean;
};

/** One line of text, centred in its column. */
const MovingText = memo(function MovingText(props: MovingTextProps) {
  const { testID, text, grid, row, from, y, middle = false, fontSize, color, bold, italic } = props;
  const column = grid.columns[props.column];
  // react-native-svg's text takes its x and y as lists.
  const animatedProps = useAnimatedProps(() => ({
    x: [column.left.get() + column.width.get() / 2],
    y: [
      row === undefined
        ? (from?.get() ?? 0) + y
        : rowTop(grid, row) + (middle ? grid.rowHeight.get() / 2 : 0) + y,
    ],
  }));
  return (
    <AnimatedText
      testID={testID}
      animatedProps={animatedProps}
      fontFamily={CELL_FONT_FAMILY}
      fontSize={fontSize}
      // Left out rather than undefined, which the web would write into the page.
      {...(bold ? { fontWeight: 'bold' as const } : null)}
      {...(italic ? { fontStyle: 'italic' as const } : null)}
      fill={color}
      textAnchor="middle"
    >
      {text}
    </AnimatedText>
  );
});

const styles = StyleSheet.create({
  footnote: { fontSize: 13, marginTop: 4 },
});
