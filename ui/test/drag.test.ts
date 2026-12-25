import { describe, expect, it } from 'vitest';
import {
  adjustIndexAfterRemoval,
  applyColumnMove,
  applyLinkMove,
  computeInsertIndex,
} from '../src/drag';
import type { Board } from '../src/types';

const rect = (left: number, top: number, width = 100, height = 30) => ({ left, top, width, height });
const sample = (): Board[] => [
  {
    id: 1, name: 'A', position: 0,
    columns: [
      { id: 10, name: 'C1', position: 0, links: [
        { id: 100, name: 'L1', url: 'https://a.com', position: 0 },
        { id: 101, name: 'L2', url: 'https://b.com', position: 1 },
      ] },
      { id: 11, name: 'C2', position: 1, links: [
        { id: 102, name: 'L3', url: 'https://c.com', position: 0 },
      ] },
    ],
  },
  {
    id: 2, name: 'B', position: 1,
    columns: [
      { id: 20, name: 'C3', position: 0, links: [] },
    ],
  },
];

describe('拖拽插入索引', () => {
  it('单列按 Y 中线判断插前/插后', () => {
    const items = [
      { id: 1, rect: rect(0, 0) },
      { id: 2, rect: rect(0, 40) },
      { id: 3, rect: rect(0, 80) },
    ];
    expect(computeInsertIndex(items, { x: 50, y: 10 }, false)).toBe(0);
    expect(computeInsertIndex(items, { x: 50, y: 30 }, false)).toBe(1);
    expect(computeInsertIndex(items, { x: 50, y: 95 }, false)).toBe(3);
  });

  it('多列按 X 中线判断插前/插后，空列表返回 0', () => {
    const items = [{ id: 1, rect: rect(0, 0) }, { id: 2, rect: rect(110, 0) }];
    expect(computeInsertIndex(items, { x: 20, y: 15 }, true)).toBe(0);
    expect(computeInsertIndex(items, { x: 190, y: 15 }, true)).toBe(2);
    expect(computeInsertIndex([], { x: 0, y: 0 }, true)).toBe(0);
  });

  it('同容器移除自身后的索引修正', () => {
    expect(adjustIndexAfterRemoval(3, 1, true)).toBe(2);
    expect(adjustIndexAfterRemoval(1, 1, true)).toBe(1);
    expect(adjustIndexAfterRemoval(2, -1, false)).toBe(2);
  });
});

describe('乐观更新', () => {
  it('链接同分栏换序并重编号', () => {
    const next = applyLinkMove(sample(), 100, 10, 1);
    expect(next[0].columns[0].links.map((l) => l.id)).toEqual([101, 100]);
    expect(next[0].columns[0].links.map((l) => l.position)).toEqual([0, 1]);
  });

  it('链接跨分栏 / 跨面板移动，两侧 position 连续', () => {
    const next = applyLinkMove(sample(), 101, 20, 0);
    expect(next[0].columns[0].links.map((l) => l.id)).toEqual([100]);
    expect(next[0].columns[0].links[0].position).toBe(0);
    expect(next[1].columns[0].links.map((l) => l.id)).toEqual([101]);
    expect(next[1].columns[0].links[0].position).toBe(0);
  });

  it('分栏同面板换序 / 跨面板移动', () => {
    const reordered = applyColumnMove(sample(), 10, 1, 1);
    expect(reordered[0].columns.map((c) => c.id)).toEqual([11, 10]);
    expect(reordered[0].columns.map((c) => c.position)).toEqual([0, 1]);

    const moved = applyColumnMove(sample(), 11, 2, 0);
    expect(moved[0].columns.map((c) => c.id)).toEqual([10]);
    expect(moved[1].columns.map((c) => c.id)).toEqual([11, 20]);
    expect(moved[1].columns.map((c) => c.position)).toEqual([0, 1]);
  });

  it('不修改输入对象', () => {
    const before = sample();
    applyLinkMove(before, 100, 11, 0);
    applyColumnMove(before, 10, 2, 0);
    expect(before[0].columns[0].links.map((l) => l.id)).toEqual([100, 101]);
    expect(before[0].columns.map((c) => c.id)).toEqual([10, 11]);
  });
});
