import { useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { useNav } from '../store/NavContext';
import { DND_COLUMN, DND_LINK } from '../drag';
import { Icon } from './Icons';

const HOVER_SWITCH_MS = 500;

export function BoardTabs() {
  const { boards, activeBoardId, switchBoard, editMode, searchQuery, openModal, reorderBoard, moveColumn } = useNav();
  const sorted = [...boards].sort((a, b) => a.position - b.position || a.id - b.id);
  const timer = useRef<number | null>(null);
  const [hoverId, setHoverId] = useState<number | null>(null);
  const canDrag = editMode && !searchQuery.trim();

  const clearHover = () => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    setHoverId(null);
  };

  const onDragEnter = (event: DragEvent<HTMLDivElement>, boardId: number) => {
    if (!canDrag) return;
    const types = event.dataTransfer.types;
    if (!types.includes(DND_LINK) && !types.includes(DND_COLUMN)) return;
    setHoverId(boardId);
    if (boardId !== activeBoardId && timer.current === null) {
      timer.current = window.setTimeout(() => {
        timer.current = null;
        switchBoard(boardId);
      }, HOVER_SWITCH_MS);
    }
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!canDrag || !event.dataTransfer.types.includes(DND_COLUMN)) return;
    // 分栏可直接落在 Tab 上（移动到该面板末尾）；链接不拦截，继续落入下方分栏
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  };

  const onDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node)) clearHover();
  };

  const onDrop = (event: DragEvent<HTMLDivElement>, boardId: number) => {
    const types = event.dataTransfer.types;
    if (!canDrag || (!types.includes(DND_COLUMN) && !types.includes(DND_LINK))) return;
    clearHover();
    if (!types.includes(DND_COLUMN)) return;
    event.preventDefault();
    const columnId = Number(event.dataTransfer.getData(DND_COLUMN));
    const sourceBoardId = Number(event.dataTransfer.getData('application/x-navhub-source-board'));
    if (!columnId || sourceBoardId === boardId) return;
    const target = boards.find((b) => b.id === boardId);
    if (!target) return;
    void moveColumn(columnId, boardId, target.columns.length).catch(() => {});
  };

  return (
    <div className="tabs">
      {sorted.map((board, index) => (
        <div
          key={board.id}
          className={`tab ${board.id === activeBoardId ? 'active' : ''} ${hoverId === board.id ? 'drop-hover' : ''}`}
          onClick={() => switchBoard(board.id)}
          onDragEnter={(event) => onDragEnter(event, board.id)}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={(event) => onDrop(event, board.id)}
          role="tab"
          aria-selected={board.id === activeBoardId}
        >
          {board.name}
          {editMode && (
            <span className="tab-actions" onClick={(event) => event.stopPropagation()}>
              <button className="mini-btn" title="重命名" aria-label="重命名面板" draggable={false} onClick={() => openModal({ kind: 'board', id: board.id })}>
                <Icon name="edit" />
              </button>
              <button className="mini-btn" title="上移" aria-label="上移面板" draggable={false} disabled={index === 0} onClick={() => void reorderBoard(board.id, 'up')}>
                <Icon name="up" />
              </button>
              <button className="mini-btn" title="下移" aria-label="下移面板" draggable={false} disabled={index === sorted.length - 1} onClick={() => void reorderBoard(board.id, 'down')}>
                <Icon name="down" />
              </button>
              <button className="mini-btn danger" title="删除" aria-label="删除面板" draggable={false} onClick={() => openModal({ kind: 'delete', target: 'board', id: board.id, name: board.name, boardId: board.id })}>
                <Icon name="trash" />
              </button>
            </span>
          )}
        </div>
      ))}
      <div className="tab-add" onClick={() => openModal({ kind: 'board' })} role="button" tabIndex={0}>
        <Icon name="plus" style={{ width: 14, height: 14 }} /> 新建面板
      </div>
    </div>
  );
}
