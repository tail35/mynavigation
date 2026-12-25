import { useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { BoardTabs } from '../components/BoardTabs';
import { ColumnCard } from '../components/ColumnCard';
import { EmptyState } from '../components/EmptyState';
import { Header } from '../components/Header';
import { Icon } from '../components/Icons';
import { BoardModal } from '../components/BoardModal';
import { ColumnModal } from '../components/ColumnModal';
import { LinkModal } from '../components/LinkModal';
import { ConfirmModal } from '../components/ConfirmModal';
import { Toast } from '../components/Toast';
import { useNav } from '../store/NavContext';
import {
  CHROME_HEIGHT,
  EDIT_NOTE_HEIGHT,
  computeGridLayout,
  estimateGridWidth,
} from '../layout';
import { DND_COLUMN, adjustIndexAfterRemoval, computeInsertIndex } from '../drag';
import { filterBoardsByQuery } from '../utils';

function readCardRects(container: HTMLElement) {
  return Array.from(container.querySelectorAll<HTMLElement>(':scope > .card')).map((el, i) => ({
    id: Number(el.dataset.columnId),
    domIndex: i,
    rect: el.getBoundingClientRect(),
  }));
}

export function NavPage() {
  const { boards, activeBoardId, editMode, searchQuery, loading, loadBoards, openModal, moveColumn, showToast } = useNav();
  const gridRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight });
  const [measuredGridWidth, setMeasuredGridWidth] = useState(0);
  const [columnDropIndex, setColumnDropIndex] = useState<number | null>(null);
  const canDrag = editMode && !searchQuery.trim();

  useEffect(() => {
    void loadBoards();
  }, [loadBoards]);

  useEffect(() => {
    const sync = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
      setMeasuredGridWidth(gridRef.current?.clientWidth ?? 0);
    };
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, []);

  const activeFull = boards.find((b) => b.id === activeBoardId) ?? boards[0] ?? null;
  const active = activeFull ? filterBoardsByQuery([activeFull], searchQuery)[0] ?? null : null;
  const sortedColumns = active
    ? [...active.columns].sort((a, b) => a.position - b.position || a.id - b.id)
    : [];
  const linkCount = sortedColumns.reduce((sum, column) => sum + column.links.length, 0);
  const noLinks = sortedColumns.length > 0 && linkCount === 0 && !searchQuery.trim() && !editMode;

  const layout = computeGridLayout(
    sortedColumns.map((column) => ({ id: column.id, count: column.links.length })),
    measuredGridWidth || estimateGridWidth(viewport.width),
    viewport.height,
    CHROME_HEIGHT + (editMode ? EDIT_NOTE_HEIGHT : 0),
  );

  const gridDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!canDrag || !event.dataTransfer.types.includes(DND_COLUMN)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const items = readCardRects(event.currentTarget);
    setColumnDropIndex(computeInsertIndex(
      items.map(({ id, rect }) => ({ id, rect })),
      { x: event.clientX, y: event.clientY },
      true,
    ));
  };

  const gridDrop = (event: DragEvent<HTMLDivElement>) => {
    if (!canDrag || !event.dataTransfer.types.includes(DND_COLUMN)) return;
    event.preventDefault();
    const columnId = Number(event.dataTransfer.getData(DND_COLUMN));
    const sourceBoardId = Number(event.dataTransfer.getData('application/x-navhub-source-board'));
    if (!columnId || !active) { setColumnDropIndex(null); return; }

    const items = readCardRects(event.currentTarget);
    const insertBefore = computeInsertIndex(
      items.map(({ id, rect }) => ({ id, rect })),
      { x: event.clientX, y: event.clientY },
      true,
    );
    const same = sourceBoardId === active.id;
    const draggedIndex = same ? items.findIndex((it) => it.id === columnId) : -1;
    const targetIndex = adjustIndexAfterRemoval(insertBefore, draggedIndex, same);
    setColumnDropIndex(null);
    if (same && targetIndex === draggedIndex) return;

    void moveColumn(columnId, active.id, targetIndex).catch(() => showToast('操作失败', 'error'));
  };

  return (
    <div className={`app ${editMode ? 'edit-mode' : ''}`}>
      <Header />
      <BoardTabs />
      <div className="main">
        <div className="edit-note">
          ✏️ 编辑态：所有管理入口已显示。拖动 chip 或分栏标题可调整位置，支持跨面板拖动；点「完成编辑」回到干净视图。
        </div>

        {boards.length === 0 ? (
          <EmptyState variant="no-boards" />
        ) : !active ? (
          <EmptyState variant="no-results" />
        ) : noLinks ? (
          <EmptyState variant="no-links" />
        ) : (
          <>
            <div className="page-head">
              <h2>{active.name}</h2>
              <span>{active.columns.length} 个分栏 · {linkCount} 个链接</span>
            </div>
            <div
              ref={gridRef}
              className={[
                'grid',
                layout.overflow ? 'grid-overflow' : '',
                columnDropIndex === sortedColumns.length ? 'drop-end' : '',
              ].filter(Boolean).join(' ')}
              style={{ '--grid-cols': layout.gridTemplateColumns } as React.CSSProperties}
              onDragOver={gridDragOver}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node)) setColumnDropIndex(null);
              }}
              onDrop={gridDrop}
            >
              {sortedColumns.length === 0 ? (
                <EmptyState variant="no-columns" />
              ) : (
                sortedColumns.map((column, index) => (
                  <ColumnCard
                    key={column.id}
                    column={column}
                    boardId={active.id}
                    index={index}
                    total={sortedColumns.length}
                    innerCols={layout.columns[index]?.innerCols ?? 1}
                    dropBefore={columnDropIndex === index}
                    dropAfter={columnDropIndex === sortedColumns.length && index === sortedColumns.length - 1}
                  />
                ))
              )}
              {editMode && (
                <div
                  className="add-board"
                  onClick={() => active && openModal({ kind: 'column', boardId: active.id })}
                  role="button"
                  tabIndex={0}
                >
                  <Icon name="plus" style={{ width: 18, height: 18 }} /> 添加分栏
                </div>
              )}
            </div>
          </>
        )}
        {loading && <div className="loading-bar">加载中…</div>}
      </div>

      <BoardModal />
      <ColumnModal />
      <LinkModal />
      <ConfirmModal />
      <Toast />
    </div>
  );
}
