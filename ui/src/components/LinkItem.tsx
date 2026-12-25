import type { DragEvent } from 'react';
import { useNav } from '../store/NavContext';
import type { Link } from '../types';
import { DND_LINK } from '../drag';
import { Icon } from './Icons';

interface Props {
  link: Link;
  columnId: number;
  boardId: number;
  index: number;
  total: number;
  dropBefore?: boolean;
  dropAfter?: boolean;
}

export function LinkItem({ link, columnId, boardId, index, total, dropBefore, dropAfter }: Props) {
  const { editMode, searchQuery, openModal, reorderLink, showToast } = useNav();
  const title = `${link.name} — ${link.url}`;
  const draggable = editMode && !searchQuery.trim();

  if (!editMode) {
    return (
      <a
        className="chip"
        href={link.url}
        target="_blank"
        rel="noopener noreferrer"
        title={title}
      >
        <span className="chip-name">{link.name}</span>
      </a>
    );
  }

  const run = (action: () => Promise<void>) => {
    void action().catch(() => showToast('操作失败', 'error'));
  };

  const onDragStart = (event: DragEvent<HTMLDivElement>) => {
    if (!draggable || (event.target as HTMLElement).closest('.chip-actions')) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.setData(DND_LINK, String(link.id));
    event.dataTransfer.setData('application/x-navhub-source-column', String(columnId));
    event.dataTransfer.setData('application/x-navhub-source-board', String(boardId));
    event.dataTransfer.effectAllowed = 'move';
    event.currentTarget.classList.add('dragging');
  };

  const cls = [
    'chip', 'chip-edit',
    draggable ? 'chip-draggable' : '',
    dropBefore ? 'drop-before' : '',
    dropAfter ? 'drop-after' : '',
  ].filter(Boolean).join(' ');

  return (
    <div
      className={cls}
      title={title}
      data-chip-id={link.id}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={(event) => event.currentTarget.classList.remove('dragging')}
    >
      {draggable && <span className="chip-grip" title="拖动移动链接" aria-hidden="true">⋮⋮</span>}
      <span className="chip-name">{link.name}</span>
      <span className="chip-actions">
        <button className="mini-btn" title="编辑" aria-label="编辑链接" draggable={false} onClick={() => openModal({ kind: 'link', columnId, id: link.id })}>
          <Icon name="edit" />
        </button>
        <button className="mini-btn" title="上移" aria-label="上移链接" draggable={false} disabled={index === 0} onClick={() => run(() => reorderLink(link.id, 'up'))}>
          <Icon name="up" />
        </button>
        <button className="mini-btn" title="下移" aria-label="下移链接" draggable={false} disabled={index === total - 1} onClick={() => run(() => reorderLink(link.id, 'down'))}>
          <Icon name="down" />
        </button>
        <button className="mini-btn danger" title="删除" aria-label="删除链接" draggable={false} onClick={() => openModal({ kind: 'delete', target: 'link', id: link.id, name: link.name })}>
          <Icon name="trash" />
        </button>
      </span>
    </div>
  );
}
