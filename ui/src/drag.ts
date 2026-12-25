/**
 * 拖拽核心纯函数：插入索引计算 + 乐观更新。
 * 索引语义与后端 /api/links/:id/move、/api/columns/:id/move 严格一致：
 * targetIndex 以「从原容器移除被拖元素后」的列表为基准。
 */

import type { Board } from './types';

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface DropItem {
  id: number;
  rect: Rect;
}

export interface Point {
  x: number;
  y: number;
}

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** 找到离落点最近的元素，按其中线决定插前 / 插后，返回插入索引（移除被拖项前）。 */
export function computeInsertIndex(
  items: DropItem[],
  point: Point,
  horizontal: boolean,
): number {
  if (items.length === 0) return 0;

  let nearest = 0;
  let best = Infinity;
  for (let i = 0; i < items.length; i++) {
    const r = items[i].rect;
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const dx = point.x - cx;
    const dy = point.y - cy;
    // 落在元素矩形内距离记 0，避免相邻元素的中心点抢占
    const inside = point.x >= r.left && point.x <= r.left + r.width
      && point.y >= r.top && point.y <= r.top + r.height;
    const dist = inside ? 0 : dx * dx + dy * dy;
    if (dist < best) {
      best = dist;
      nearest = i;
    }
  }

  const r = items[nearest].rect;
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const before = horizontal ? point.x < cx : point.y < cy;
  return nearest + (before ? 0 : 1);
}

/** 把「移除被拖项前」的索引修正为后端所需的「移除后」索引。 */
export function adjustIndexAfterRemoval(
  insertIndex: number,
  draggedIndex: number,
  sameContainer: boolean,
): number {
  return sameContainer && draggedIndex >= 0 && draggedIndex < insertIndex
    ? insertIndex - 1
    : insertIndex;
}

/** 乐观更新：把链接移动到目标分栏的 targetIndex，并重编号两侧 position。 */
export function applyLinkMove(
  boards: Board[],
  linkId: number,
  targetColumnId: number,
  targetIndex: number,
): Board[] {
  const next = clone(boards);
  let moving: Board['columns'][number]['links'][number] | null = null;
  let sourceColumnId = -1;

  for (const board of next) {
    for (const column of board.columns) {
      const idx = column.links.findIndex((l) => l.id === linkId);
      if (idx >= 0) {
        moving = column.links.splice(idx, 1)[0];
        sourceColumnId = column.id;
        break;
      }
    }
    if (moving) break;
  }
  if (!moving) return boards;

  const target = next.flatMap((b) => b.columns).find((c) => c.id === targetColumnId);
  if (!target) return boards;

  const index = Math.max(0, Math.min(targetIndex, target.links.length));
  target.links.splice(index, 0, moving);

  for (const board of next) {
    for (const column of board.columns) {
      if (column.id === sourceColumnId || column.id === targetColumnId) {
        column.links = column.links.map((l, i) => ({ ...l, position: i }));
      }
    }
  }
  return next;
}

/** 乐观更新：把分栏移动到目标面板的 targetIndex，并重编号两侧 position。 */
export function applyColumnMove(
  boards: Board[],
  columnId: number,
  targetBoardId: number,
  targetIndex: number,
): Board[] {
  const next = clone(boards);
  let moving: Board['columns'][number] | null = null;
  let sourceBoardId = -1;

  for (const board of next) {
    const idx = board.columns.findIndex((c) => c.id === columnId);
    if (idx >= 0) {
      moving = board.columns.splice(idx, 1)[0];
      sourceBoardId = board.id;
      break;
    }
  }
  if (!moving) return boards;

  const target = next.find((b) => b.id === targetBoardId);
  if (!target) return boards;

  const index = Math.max(0, Math.min(targetIndex, target.columns.length));
  target.columns.splice(index, 0, moving);

  for (const board of next) {
    if (board.id === sourceBoardId || board.id === targetBoardId) {
      board.columns = board.columns.map((c, i) => ({ ...c, position: i }));
    }
  }
  return next;
}

export const DND_LINK = 'application/x-navhub-link';
export const DND_COLUMN = 'application/x-navhub-column';
