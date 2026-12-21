import { useEffect } from 'react';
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
import { filterBoardsByQuery } from '../utils';

export function NavPage() {
  const { boards, activeBoardId, editMode, searchQuery, loading, loadBoards, openModal } = useNav();

  useEffect(() => {
    void loadBoards();
  }, [loadBoards]);

  const activeFull = boards.find((b) => b.id === activeBoardId) ?? boards[0] ?? null;
  const active = activeFull ? filterBoardsByQuery([activeFull], searchQuery)[0] ?? null : null;
  const sortedColumns = active
    ? [...active.columns].sort((a, b) => a.position - b.position || a.id - b.id)
    : [];
  const linkCount = sortedColumns.reduce((sum, column) => sum + column.links.length, 0);
  const noLinks = sortedColumns.length > 0 && linkCount === 0 && !searchQuery.trim() && !editMode;

  return (
    <div className={`app ${editMode ? 'edit-mode' : ''}`}>
      <Header />
      <BoardTabs />
      <div className="main">
        <div className="edit-note">
          ✏️ 编辑态：所有管理入口已显示。改动即时生效，点「完成编辑」回到干净视图。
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
            <div className="grid" style={{ '--col-count': sortedColumns.length } as React.CSSProperties}>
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
