import { cellLayout, EDGE } from '../layout';

describe('cellLayout', () => {
  test('puts every cell in one row when the width allows', () => {
    const layout = cellLayout(4, 400);
    expect(layout).toMatchObject({
      size: 44,
      gap: 8,
      fontSize: 18,
      columns: 4,
      rows: 1,
      width: 204,
      height: 48,
    });
    expect([0, 1, 2, 3].map(layout.position)).toEqual([
      { x: 2, y: 2 },
      { x: 54, y: 2 },
      { x: 106, y: 2 },
      { x: 158, y: 2 },
    ]);
  });

  test('wraps into rows that fit the width', () => {
    const layout = cellLayout(10, 204);
    expect(layout).toMatchObject({ columns: 4, rows: 3, width: 204, height: 152 });
    expect(layout.position(4)).toEqual({ x: 2, y: 54 });
    expect(layout.position(9)).toEqual({ x: 54, y: 106 });
  });

  test('counts the room for the outlines when deciding how many cells fit', () => {
    expect(cellLayout(10, 203)).toMatchObject({ columns: 3, width: 152 });
  });

  test('never draws wider than the width it has once one cell and the edges fit', () => {
    for (const fontScale of [1, 1.3, 2]) {
      const size = Math.round(44 * fontScale);
      for (let width = size + 2 * EDGE; width <= 600; width += 7) {
        for (let count = 1; count <= 20; count += 1) {
          expect(cellLayout(count, width, fontScale).width).toBeLessThanOrEqual(width);
        }
      }
    }
  });

  test('grows the cells with the phone font size and never shrinks them', () => {
    expect(cellLayout(3, 400, 1.5)).toMatchObject({ size: 66, fontSize: 27, columns: 3, width: 218 });
    expect(cellLayout(3, 400, 0.85)).toMatchObject({ size: 44, fontSize: 18 });
  });

  test('leaves room under every row for a caption', () => {
    const layout = cellLayout(10, 204, 1, 20);
    expect(layout.height).toBe(3 * 64 + 2 * 8 + 2 * EDGE);
    expect(layout.position(4)).toEqual({ x: 2, y: 74 });
  });

  test('keeps one column when not even one cell fits', () => {
    expect(cellLayout(5, 10)).toMatchObject({ columns: 1, rows: 5 });
  });

  test('keeps the space of one cell for an empty block', () => {
    expect(cellLayout(0, 400)).toMatchObject({ columns: 1, rows: 1, width: 48, height: 48 });
  });
});
