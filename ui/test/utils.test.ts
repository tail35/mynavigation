import { describe, expect, it } from 'vitest';
import {
  accentFor,
  countDescendants,
  filterBoardsByQuery,
  isValidName,
  isValidUrl,
  reorderItems,
} from '../src/utils';
import type { Board } from '../src/types';

const sampleBoard: Board = {
  id: 1,
  name: 'AI 工具箱',
  position: 0,
  columns: [
    {
      id: 11,
      name: '大模型对话',
      position: 0,
      links: [
        { id: 111, name: 'deepseek', url: 'https://chat.deepseek.com', position: 0 },
        { id: 112, name: 'kimi', url: 'https://kimi.com', position: 1 },
      ],
    },
    {
      id: 12,
      name: 'AI IDE',
      position: 1,
      links: [{ id: 121, name: 'cursor', url: 'https://cursor.com', position: 0 }],
    },
  ],
};

describe('validation helpers', () => {
  it('accepts only http(s) URLs with a host', () => {
    expect(isValidUrl('https://chat.deepseek.com')).toBe(true);
    expect(isValidUrl('http://example.com/a')).toBe(true);
    expect(isValidUrl('ftp://example.com')).toBe(false);
    expect(isValidUrl('example.com')).toBe(false);
    expect(isValidUrl('https://')).toBe(false);
    expect(isValidUrl('   ')).toBe(false);
  });

  it('rejects blank names', () => {
    expect(isValidName('AI 工具箱')).toBe(true);
    expect(isValidName('   ')).toBe(false);
  });
});

describe('reorderItems', () => {
  const items = [
    { id: 1, position: 0 },
    { id: 2, position: 1 },
    { id: 3, position: 2 },
  ];

  it('swaps with the nearest neighbor up', () => {
    const result = reorderItems(items, 3, 'up');
    expect(result.find((i) => i.id === 3)?.position).toBe(1);
    expect(result.find((i) => i.id === 2)?.position).toBe(2);
  });

  it('swaps with the nearest neighbor down', () => {
    const result = reorderItems(items, 1, 'down');
    expect(result.find((i) => i.id === 1)?.position).toBe(1);
    expect(result.find((i) => i.id === 2)?.position).toBe(0);
  });

  it('is a no-op at the boundaries', () => {
    expect(reorderItems(items, 1, 'up')).toEqual(items);
    expect(reorderItems(items, 3, 'down')).toEqual(items);
    expect(reorderItems(items, 999, 'up')).toEqual(items);
  });
});

describe('filterBoardsByQuery', () => {
  it('returns all boards for an empty query', () => {
    expect(filterBoardsByQuery([sampleBoard], '')).toEqual([sampleBoard]);
  });

  it('filters links case-insensitively and hides empty cards', () => {
    const result = filterBoardsByQuery([sampleBoard], 'DEEP');
    expect(result).toHaveLength(1);
    expect(result[0].columns).toHaveLength(1);
    expect(result[0].columns[0].links.map((l) => l.name)).toEqual(['deepseek']);
  });

  it('returns no boards when nothing matches', () => {
    expect(filterBoardsByQuery([sampleBoard], 'zzzz')).toEqual([]);
  });
});

describe('board helpers', () => {
  it('counts descendant columns and links', () => {
    expect(countDescendants(sampleBoard)).toEqual({ columns: 2, links: 3 });
  });

  it('cycles accent colors by position', () => {
    expect(accentFor(0)).toEqual(accentFor(3));
    expect(accentFor(0)).not.toEqual(accentFor(1));
  });
});
