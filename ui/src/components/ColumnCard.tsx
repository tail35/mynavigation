import { useState } from 'react';
import type { CSSProperties, DragEvent } from 'react';
import { useNav } from '../store/NavContext';
import type { NavColumn } from '../types';
import { accentFor } from '../utils';
import { DND_COLUMN, DND_LINK, adjustIndexAfterRemoval, computeInsertIndex } from '../drag';
import { Icon } from './Icons';
import { LinkItem } from './LinkItem';

interface Props {
  column: NavColumn;
  boardId: number;
  index: number;
  total: number;
  innerCols: number;
  dropBefore?: boolean;
  dropAfter?: boolean;
}

/** 从 .links 中读取 chip 的 DOM 矩形列表（顺序即显示顺序）。 */
function readChipRects(container: HTMLElement) {
  return Array.from(container.querySelectorAll<HTMLElement>('[data-chip-id]')).map((el, i) => ({
    id: Number(el.dataset.chipId),
    domIndex: i,
    rect: el.getBoundingClientRect(),
  }));
}

export function ColumnCard({ column, boardId, index, total, innerCols, dropBefore, dropAfter }: Props) {
  const { editMode, searchQuery, openModal, reorderColumn, moveLink, showToast } = useNav();
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const accent = accentFor(column.position);
  const style = { '--accent': accent.accent, '--accent-soft': accent.soft } as CSSProperties;
  const canDrag = editMode && !searchQuery.trim();

  const run = (action: () => Promise<void>) => {
    void action().catch(() => showToast('操作失败', 'error'));
  };

  const onHeadDragStart = (event: DragEvent<HTMLDivElement>) => {
    if (!canDrag || (event.target as HTMLElement).closest('.card-actions')) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.setData(DND_COLUMN, String(column.id));
    event.dataTransfer.setData('application/x-navhub-source-board', String(boardId));
    event.dataTransfer.effectAllowed = 'move';
    event.currentTarget.closest('.card')?.classList.add('dragging');
  };

  const onLinksDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!canDrag || !event.dataTransfer.types.includes(DND_LINK)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';
    const items = readChipRects(event.currentTarget);
    const insertBefore = computeInsertIndex(
      items.map(({ id, rect }) => ({ id, rect })),
      { x: event.clientX, y: event.clientY },
      innerCols > 1,
    );
    setDropIndex(insertBefore);
  };

  const onLinksDrop = (event: DragEvent<HTMLDivElement>) => {
    if (!canDrag || !event.dataTransfer.types.includes(DND_LINK)) return;
    event.preventDefault();
    event.stopPropagation();
    const linkId = Number(event.dataTransfer.getData(DND_LINK));
    const sourceColumnId = Number(event.dataTransfer.getData('application/x-navhub-source-column'));
    if (!linkId || !Number.isFinite(linkId)) { setDropIndex(null); return; }

    const items = readChipRects(event.currentTarget);
    const insertBefore = computeInsertIndex(
      items.map(({ id, rect }) => ({ id, rect })),
      { x: event.clientX, y: event.clientY },
      innerCols > 1,
    );
    const same = sourceColumnId === column.id;
    const draggedIndex = same ? items.findIndex((it) => it.id === linkId) : -1;
    const targetIndex = adjustIndexAfterRemoval(insertBefore, draggedIndex, same);
    setDropIndex(null);

    // 原位拖放回：不发请求
    if (same && targetIndex === draggedIndex) return;
    void run(() => moveLink(linkId, column.id, targetIndex));
  };

  const cardClass = [
    'card',
    dropBefore ? 'drop-before' : '',
    dropAfter ? 'drop-after' : '',
  ].filter(Boolean).join(' ');

  const linksClass = [
    'links',
    innerCols > 1 ? 'multi-col' : '',
    column.links.length === 0 ? 'links-empty' : '',
    dropIndex === column.links.length ? 'drop-end' : '',
  ].filter(Boolean).join(' ');

  return (
    <div className={cardClass} style={style} data-column-id={column.id}>
      <div
        className={`card-head${canDrag ? ' card-head-draggable' : ''}`}
        draggable={canDrag}
        onDragStart={onHeadDragStart}
        onDragEnd={(event) => event.currentTarget.closest('.card')?.classList.remove('dragging')}
      >
        {canDrag && <span className="card-grip" title="拖动移动分栏" aria-hidden="true">⠿</span>}
        <span className="dot" />
        <span className="card-title">{column.name}</span>
        <span className="card-count">{column.links.length}</span>
        {editMode && (
          <span className="card-actions">
            <button className="mini-btn" title="重命名" aria-label="重命名分栏" draggable={false} onClick={() => openModal({ kind: 'column', boardId, id: column.id })}>
              <Icon name="edit" />
            </button>
            <button className="mini-btn" title="上移" aria-label="上移分栏" draggable={false} disabled={index === 0} onClick={() => run(() => reorderColumn(column.id, 'up'))}>
              <Icon name="up" />
            </button>
            <button className="mini-btn" title="下移" aria-label="下移分栏" draggable={false} disabled={index === total - 1} onClick={() => run(() => reorderColumn(column.id, 'down'))}>
              <Icon name="down" />
            </button>
            <button className="mini-btn danger" title="删除" aria-label="删除分栏" draggable={false} onClick={() => openModal({ kind: 'delete', target: 'column', id: column.id, name: column.name, boardId })}>
              <Icon name="trash" />
            </button>
          </span>
        )}
      </div>
      <div
        className={linksClass}
        style={{ '--inner-cols': innerCols } as CSSProperties}
        onDragOver={onLinksDragOver}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) setDropIndex(null);
        }}
        onDrop={onLinksDrop}
      >
        {column.links.map((link, linkIndex) => (
          <LinkItem
            key={link.id}
            link={link}
            columnId={column.id}
            boardId={boardId}
            index={linkIndex}
            total={column.links.length}
            dropBefore={dropIndex === linkIndex}
          />
        ))}
        {column.links.length === 0 && canDrag && <div className="links-empty-hint">拖到这里</div>}
      </div>
      {editMode && (
        <div className="add-link" onClick={() => openModal({ kind: 'link', columnId: column.id })} role="button" tabIndex={0}>
          <Icon name="plus" style={{ width: 13, height: 13, display: 'inline-block', verticalAlign: -2 }} /> 添加链接
        </div>
      )}
    </div>
  );
}
