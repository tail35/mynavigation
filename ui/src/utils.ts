import type { Board } from './types';

/** 与后端一致：只校验 http(s):// 前缀，不做可达性探测。 */
export function isValidUrl(url: string): boolean {
  const value = url.trim();
  return /^https?:\/\/.+/.test(value) && !value.startsWith('https:///') && !value.startsWith('http:///');
}

export function isValidName(name: string): boolean {
  return name.trim().length > 0;
}

interface Positioned {
  id: number;
  position: number;
}

/** 乐观更新用的相邻交换：与后端 reorder_item 的 up/down 语义一致。 */
export function reorderItems<T extends Positioned>(
  items: T[],
  id: number,
  direction: 'up' | 'down',
): T[] {
  const current = items.find((item) => item.id === id);
  if (!current) return items;
  const sorted = [...items].sort((a, b) => a.position - b.position || a.id - b.id);
  const index = sorted.findIndex((item) => item.id === id);
  const neighborIndex = direction === 'up' ? index - 1 : index + 1;
  if (neighborIndex < 0 || neighborIndex >= sorted.length) return items;
  const neighbor = sorted[neighborIndex];
  return items.map((item) => {
    if (item.id === id) return { ...item, position: neighbor.position };
    if (item.id === neighbor.id) return { ...item, position: current.position };
    return item;
  });
}

/** 纯前端搜索：按 link.name 小写 includes 过滤；无命中的分栏/面板隐藏。 */
export function filterBoardsByQuery(boards: Board[], query: string): Board[] {
  const q = query.trim().toLowerCase();
  if (!q) return boards;
  return boards
    .map((board) => ({
      ...board,
      columns: board.columns
        .map((column) => ({
          ...column,
          links: column.links.filter((link) => link.name.toLowerCase().includes(q)),
        }))
        .filter((column) => column.links.length > 0),
    }))
    .filter((board) => board.columns.length > 0);
}

/** 删除面板确认弹窗中展示的级联数量。 */
export function countDescendants(board: Board): { columns: number; links: number } {
  return {
    columns: board.columns.length,
    links: board.columns.reduce((sum, col) => sum + col.links.length, 0),
  };
}

/** 卡片主题色：按 position 循环，对齐 UI 原型三种强调色。 */
export function accentFor(position: number): { accent: string; soft: string } {
  const palette = [
    { accent: '#3B82F6', soft: '#EFF6FF' },
    { accent: '#8B5CF6', soft: '#F5F3FF' },
    { accent: '#10B981', soft: '#ECFDF5' },
  ];
  return palette[((position % palette.length) + palette.length) % palette.length];
}
