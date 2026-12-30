import { memo, useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, { useAnimatedProps, type SharedValue } from 'react-native-reanimated';
import Svg, { G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import type { Theme } from '@/theme/colors';

import { BlockFrame, type Canvas } from './BlockFrame';
import { useMovingValue } from './motion';
import { CELL_FONT_FAMILY } from './text';
import {
  layoutTimeline,
  readTimeline,
  spokenSpan,
  type PlacedBar,
  type TimelineData,
  type TimelineLayout,
} from './timelineLayout';
import type { BlockProps } from './types';

const AnimatedRect = Animated.createAnimatedComponent(Rect);
const AnimatedText = Animated.createAnimatedComponent(SvgText);

/** How much the fill and outline of a "faint" bar show; its text stays at full strength. */
const FAINT = 0.45;

/**
 * The line a screen reader says, e.g. "CPU over time, 0 to 17. CPU: P1, 0 to 6; P2, 6 to 9.
 * Just changed: P2, 6 to 9." Lanes are read top to bottom, with their bars from left to right.
 */
export function describeTimeline(state: BlockProps['state']): string {
  const timeline = readTimeline(state);
  const { first, last, slots, lanes, bars } = timeline;
  const name = (bar: (typeof bars)[number]) => bar.text.trim() || 'bar';
  const parts = [`${timeline.label ?? 'Timeline'}, ${first} to ${last}.`];

  lanes.forEach((lane, index) => {
    const inLane = bars
      .filter((bar) => bar.lane === index)
      .sort((a, b) => a.start - b.start)
      .map((bar) => `${name(bar)}, ${spokenSpan(bar, slots)}`);
    parts.push(`${lane || `Lane ${index + 1}`}: ${inLane.length > 0 ? inLane.join('; ') : 'empty'}.`);
  });
  if (timeline.markers.length > 0) parts.push(`Marked: ${timeline.markers.join(', ')}.`);

  const listed = (set: ReadonlySet<number>) =>
    bars
      .filter((bar) => set.has(bar.index))
      .map((bar) => `${name(bar)}, ${spokenSpan(bar, slots)}`)
      .join('; ');
  const changed = listed(timeline.flash);
  if (changed) parts.push(`Just changed: ${changed}.`);
  const pointed = listed(timeline.hl);
  if (pointed) parts.push(`Highlighted: ${pointed}.`);
  if (timeline.footnote) parts.push(timeline.footnote);
  return parts.join(' ');
}

export function Timeline({ state, instant }: BlockProps) {
  const timeline = readTimeline(state);
  return (
    <BlockFrame label={timeline.label} description={describeTimeline(state)} instant={instant}>
      {(canvas) => (
        <>
          <TimelineDrawing timeline={timeline} canvas={canvas} />
          {timeline.footnote ? (
            <Text style={[styles.footnote, { color: canvas.theme.textSecondary }]}>
              {timeline.footnote}
            </Text>
          ) : null}
        </>
      )}
    </BlockFrame>
  );
}

/**
 * A key for each bar by what it is, its lane and its start, not its place in the list, so a bar
 * inserted before others does not take over their drawing. Repeats of both are counted.
 */
function barKeys(bars: PlacedBar[], lanes: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return bars.map((bar) => {
    const key = JSON.stringify([lanes[bar.lane], bar.start]);
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    return `${key}${count}`;
  });
}

function TimelineDrawing({ timeline, canvas }: { timeline: TimelineData; canvas: Canvas }) {
  const layout = layoutTimeline(timeline, canvas.width, canvas.fontScale);
  const { theme } = canvas;
  const keys = barKeys(layout.bars, timeline.lanes);
  // False only for the first draw, whose bars appear in place.
  const [drawnBefore, setDrawnBefore] = useState(false);
  useEffect(() => setDrawnBefore(true), []);
  // Changed and pointed-at bars are drawn last, so no neighbour covers their thick outline.
  const thick = (position: number) => {
    const { index } = layout.bars[position];
    return Number(timeline.flash.has(index) || timeline.hl.has(index));
  };
  const drawOrder = layout.bars.map((_, position) => position).sort((a, b) => thick(a) - thick(b));

  return (
    <Svg width={layout.width} height={layout.height}>
      {layout.lanes.map((lane, index) => (
        <Lane
          key={`lane-${index}`}
          index={index}
          lane={lane}
          layout={layout}
          reduceMotion={canvas.reduceMotion}
          theme={theme}
        />
      ))}
      {drawOrder.map((position) => {
        const bar = layout.bars[position];
        return (
          <BarShapes
            key={keys[position]}
            bar={bar}
            isNew={drawnBefore}
            flashed={timeline.flash.has(bar.index)}
            pointed={timeline.hl.has(bar.index)}
            reduceMotion={canvas.reduceMotion}
            theme={theme}
          />
        );
      })}
      {layout.markers.map((marker, index) => (
        // Never colour alone (plan, section 17): a marker is a dashed line in the text colour,
        // which a highlighted bar's outline cannot hide. Its upright lines are broken around
        // bar texts.
        <G key={`marker-${index}`}>
          {timeline.slots ? (
            // Around the whole column: its top and bottom edges, then its two sides.
            <>
              {[layout.columnTop, layout.columnBottom].map((y, edge) => (
                <MarkerLine
                  key={edge}
                  testID={`timeline-marker-${index}-${edge === 0 ? 'top' : 'bottom'}`}
                  x1={marker.x}
                  x2={marker.x + marker.width}
                  y1={y}
                  y2={y}
                  color={theme.text}
                />
              ))}
              <UprightLine
                testID={`timeline-marker-${index}-left`}
                x={marker.x}
                segments={marker.segments}
                color={theme.text}
              />
              <UprightLine
                testID={`timeline-marker-${index}-right`}
                x={marker.x + marker.width}
                segments={marker.farSegments}
                color={theme.text}
              />
            </>
          ) : (
            <>
              <UprightLine
                testID={`timeline-marker-${index}`}
                x={marker.x}
                segments={marker.segments}
                color={theme.text}
              />
              {/* A small triangle above the lanes, pointing down at the line. */}
              <Path
                testID={`timeline-cap-${index}`}
                d={`M ${marker.x - 4} 0 L ${marker.x + 4} 0 L ${marker.x} 6 Z`}
                fill={theme.text}
              />
            </>
          )}
        </G>
      ))}
      {/* The texts come after the markers, so that a text is always on top. */}
      {layout.bars.map((bar, position) => (
        <BarLabel
          key={keys[position]}
          bar={bar}
          isNew={drawnBefore}
          flashed={timeline.flash.has(bar.index)}
          pointed={timeline.hl.has(bar.index)}
          reduceMotion={canvas.reduceMotion}
          theme={theme}
        />
      ))}
      <Line
        x1={layout.left}
        x2={layout.right}
        y1={layout.axisY}
        y2={layout.axisY}
        stroke={theme.cellBorder}
        strokeWidth={1}
      />
      {layout.ticks.map((tick) => (
        <SvgText
          key={`tick-${tick.x}`}
          testID={`timeline-tick-${tick.text}`}
          x={tick.x}
          y={layout.axisY + layout.tickFont + 2}
          fontFamily={CELL_FONT_FAMILY}
          fontSize={layout.tickFont}
          fill={theme.textSecondary}
          textAnchor="middle"
        >
          {tick.text}
        </SvgText>
      ))}
    </Svg>
  );
}

type MarkerLineProps = {
  testID: string;
  x1: number;
  x2: number;
  y1: number;
  y2: number;
  color: string;
};

/** One straight stretch of a marker: dashed, in the text colour. */
function MarkerLine({ color, ...ends }: MarkerLineProps) {
  return <Line {...ends} stroke={color} strokeWidth={2} strokeDasharray="4 3" />;
}

type UprightLineProps = {
  testID: string;
  x: number;
  segments: readonly [number, number][];
  color: string;
};

/** An upright marker line, drawn as the stretches that cross no text. */
function UprightLine({ testID, x, segments, color }: UprightLineProps) {
  return segments.map(([from, to], part) => (
    <MarkerLine
      key={part}
      testID={`${testID}${part > 0 ? `-part${part + 1}` : ''}`}
      x1={x}
      x2={x}
      y1={from}
      y2={to}
      color={color}
    />
  ));
}

type LaneProps = {
  index: number;
  lane: TimelineLayout['lanes'][number];
  layout: TimelineLayout;
  reduceMotion: boolean;
  theme: Theme;
};

/**
 * A lane's name and track. They ease with the bars when the lanes move down, as when a row for
 * texts above the bars or for marker caps appears.
 */
function Lane({ index, lane, layout, reduceMotion, theme }: LaneProps) {
  const top = useMovingValue(lane.top, reduceMotion);
  const nameY = useMovingValue(lane.nameY, reduceMotion);
  const trackProps = useAnimatedProps(() => ({ y: top.get() }));
  const nameProps = useAnimatedProps(() => ({ y: [nameY.get()] }));

  return (
    <G>
      <AnimatedText
        testID={`timeline-name-${index}`}
        animatedProps={nameProps}
        x={2}
        fontFamily={CELL_FONT_FAMILY}
        fontSize={layout.laneFont}
        fill={theme.textSecondary}
      >
        {lane.name}
      </AnimatedText>
      {/* The lane's track, so an empty stretch of time still reads as part of the lane. */}
      <AnimatedRect
        testID={`timeline-lane-${index}`}
        animatedProps={trackProps}
        x={layout.left}
        width={layout.right - layout.left}
        height={lane.bottom - lane.top}
        fill={theme.cell}
      />
    </G>
  );
}

type BarProps = {
  bar: PlacedBar;
  /** Whether it was drawn after the block first was, so it grows into place. */
  isNew: boolean;
  flashed: boolean;
  pointed: boolean;
  reduceMotion: boolean;
  theme: Theme;
};

/**
 * Whether a bar would be drawn the same: its layout is worked out again at every step, as new
 * objects, so it is compared by value. An unchanged bar is then not drawn again (memo), which
 * keeps a step quick on a phone when a timeline has many bars.
 */
function sameBar(before: BarProps, after: BarProps): boolean {
  const keys = Object.keys(after) as (keyof BarProps)[];
  if (keys.some((key) => key !== 'bar' && before[key] !== after[key])) return false;
  const a = before.bar;
  const b = after.bar;
  const fields = Object.keys(b) as (keyof PlacedBar)[];
  return (
    Object.keys(a).length === fields.length &&
    fields.every((field) =>
      field === 'lines'
        ? a.lines.length === b.lines.length && a.lines.every((line, i) => line === b.lines[i])
        : a[field] === b[field],
    )
  );
}

/** A bar's two shapes: one for its fill and outline, one for its highlight. */
const BarShapes = memo(function BarShapes(props: BarProps) {
  const { bar, isNew, flashed, pointed, reduceMotion, theme } = props;
  // Settled when the bar first appears: a new bar grows from its start. Afterwards it eases to
  // wherever it moves.
  const [grows] = useState(isNew);
  const x = useMovingValue(bar.x, reduceMotion);
  const y = useMovingValue(bar.y, reduceMotion);
  const width = useMovingValue(bar.width, reduceMotion, grows ? 0 : bar.width);
  const glow = useMovingValue(flashed ? 1 : 0, reduceMotion);

  // Never colour alone (plan, section 17): a changed or pointed-at bar has a thick outline.
  const thick = flashed || pointed;
  const strong = bar.style === 'strong';
  const faint = bar.style === 'faint';
  const outline = thick ? 3 : strong ? 2.5 : 1.5;
  const height = bar.height;
  // The outline is centred on the bar's edge, so half of it lies inside.
  const inset = outline / 2;

  const placeProps = useAnimatedProps(() => ({
    x: x.get(),
    y: y.get(),
    width: Math.max(0, width.get()),
  }));
  // Up to the outline's inner edge: it covers none of it and leaves no gap. A faint bar's
  // highlight is faint too.
  const glowProps = useAnimatedProps(() => ({
    x: x.get() + inset,
    y: y.get() + inset,
    width: Math.max(0, width.get() - outline),
    fillOpacity: glow.get() * (faint ? FAINT : 1),
  }));

  return (
    <G>
      <AnimatedRect
        testID={`timeline-bar-${bar.index}`}
        animatedProps={placeProps}
        height={height}
        rx={4}
        fill={theme.cell}
        fillOpacity={faint ? FAINT : 1}
        stroke={thick ? theme.accent : theme.cellBorder}
        strokeOpacity={faint && !thick ? FAINT : 1}
        strokeWidth={outline}
        // Left out rather than undefined, which the web would write into the page.
        {...(bar.style === 'dashed' ? { strokeDasharray: '5 3' } : null)}
      />
      <AnimatedRect
        testID={`timeline-glow-${bar.index}`}
        animatedProps={glowProps}
        height={Math.max(0, height - outline)}
        rx={2}
        fill={theme.accentFill}
      />
    </G>
  );
}, sameBar);

/** A bar's text, on one line or two. */
const BarLabel = memo(function BarLabel(props: BarProps) {
  const { bar, isNew, flashed, pointed, reduceMotion, theme } = props;
  // A new bar's text fades in; afterwards it moves with its bar.
  const [grows] = useState(isNew);
  const shown = useMovingValue(1, reduceMotion, grows ? 0 : 1);
  const textX = useMovingValue(bar.textX, reduceMotion);
  const textY = useMovingValue(bar.textY, reduceMotion);
  // A strong bar's text is bold, and so is a changed or pointed-at bar's, unless the bar is
  // faint: so a highlighted faint bar does not look like a strong one.
  const bold =
    bar.style === 'strong' || (bar.style !== 'faint' && (flashed || pointed));

  return (
    <G>
      {bar.lines.map((line, index) => (
        <BarText
          key={index}
          testID={`timeline-text-${bar.index}${index > 0 ? `-line${index + 1}` : ''}`}
          text={line}
          x={textX}
          y={textY}
          below={index * bar.lineHeight}
          shown={shown}
          fontSize={bar.fontSize}
          bold={bold}
          color={theme.text}
        />
      ))}
    </G>
  );
}, sameBar);

type BarTextProps = {
  testID: string;
  text: string;
  x: SharedValue<number>;
  y: SharedValue<number>;
  /** How far under the first line this line is. */
  below: number;
  shown: SharedValue<number>;
  fontSize: number;
  bold: boolean;
  color: string;
};

/** One line of a bar's text. */
function BarText({ testID, text, x, y, below, shown, fontSize, bold, color }: BarTextProps) {
  // react-native-svg's text takes its x and y as lists.
  const animatedProps = useAnimatedProps(() => ({
    x: [x.get()],
    y: [y.get() + below],
    fillOpacity: shown.get(),
  }));

  return (
    <AnimatedText
      testID={testID}
      animatedProps={animatedProps}
      fontFamily={CELL_FONT_FAMILY}
      fontSize={fontSize}
      fontWeight={bold ? 'bold' : 'normal'}
      fill={color}
      textAnchor="middle"
    >
      {text}
    </AnimatedText>
  );
}

const styles = StyleSheet.create({
  footnote: { fontSize: 13, marginTop: 4 },
});
