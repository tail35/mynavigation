import { describe, expect, it } from 'vitest';
import {
  CHROME_HEIGHT,
  MIN_CARD_WIDTH,
  computeGridLayout,
  computeInnerCols,
  computeVisibleRows,
  computeColumnWeight,
  estimateGridWidth,
} from '../src/layout';

describe('高度驱动分栏布局', () => {
  it('可视行数随视口高度变化而非固定值', () => {
    expect(computeVisibleRows(900, CHROME_HEIGHT)).toBe(17);
    expect(computeVisibleRows(768, CHROME_HEIGHT)).toBe(13);
    expect(computeVisibleRows(1200, CHROME_HEIGHT)).toBe(26);
    expect(computeVisibleRows(300, CHROME_HEIGHT)).toBe(1);
  });

  it('列数让链接多的分栏高度贴近可视高度，少的保持单列', () => {
    const rows = computeVisibleRows(900, CHROME_HEIGHT); // 17
    expect(computeInnerCols(15, rows)).toBe(1);
    expect(computeInnerCols(8, rows)).toBe(1);
    expect(computeInnerCols(39, rows)).toBe(3);
    expect(computeInnerCols(0, rows)).toBe(1);
    expect(computeInnerCols(500, rows)).toBe(4); // 上限
  });

  it('权重随列数增长，保证多列分栏拿到更宽空间', () => {
    expect(computeColumnWeight(2)).toBeGreaterThan(computeColumnWeight(1) * 1.5);
    expect(computeColumnWeight(3)).toBeGreaterThan(computeColumnWeight(2));
  });

  it('截图场景 15/8/39：总宽占满减去 gap，宽栏给多列且每列可读', () => {
    const gridWidth = estimateGridWidth(1440); // 1440-64 = 1376
    const layout = computeGridLayout(
      [
        { id: 1, count: 15 },
        { id: 2, count: 8 },
        { id: 3, count: 39 },
      ],
      gridWidth,
      900,
    );
    expect(layout.visibleRows).toBe(17);
    expect(layout.columns.map((c) => c.innerCols)).toEqual([1, 1, 3]);
    expect(layout.columns[2].width).toBeGreaterThan(layout.columns[0].width * 1.5);
    const sum = layout.columns.reduce((acc, c) => acc + c.width, 0);
    expect(Math.abs(sum - (gridWidth - 40))).toBeLessThanOrEqual(3);
    const wide = layout.columns[2];
    expect((wide.width - 24 - (wide.innerCols - 1) * 6) / wide.innerCols).toBeGreaterThanOrEqual(140);
  });

  it('极端悬殊时仍保底最小宽度，不把小栏挤没', () => {
    const layout = computeGridLayout(
      [
        { id: 1, count: 1 },
        { id: 2, count: 200 },
      ],
      920,
      900,
    );
    expect(layout.columns[0].width).toBeGreaterThanOrEqual(MIN_CARD_WIDTH);
    expect(layout.columns[1].width).toBeGreaterThan(layout.columns[0].width);
    expect(Math.abs(layout.columns.reduce((a, c) => a + c.width, 0) - 900)).toBeLessThanOrEqual(3);
  });

  it('分栏过多超出最小总宽时标记横向滚动', () => {
    const layout = computeGridLayout(
      Array.from({ length: 8 }, (_, i) => ({ id: i, count: 3 })),
      920,
      900,
    );
    expect(layout.overflow).toBe(true);
    expect(layout.columns.every((c) => c.width === MIN_CARD_WIDTH)).toBe(true);
  });

  it('空分栏列表安全返回', () => {
    const layout = computeGridLayout([], 920, 900);
    expect(layout.columns).toEqual([]);
    expect(layout.gridTemplateColumns).toBe('1fr');
  });
});
