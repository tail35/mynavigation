import { useNav } from '../store/NavContext';
import { Icon } from './Icons';

export function BoardTabs() {
  const { boards, activeBoardId, switchBoard, editMode, openModal, reorderBoard } = useNav();
  const sorted = [...boards].sort((a, b) => a.position - b.position || a.id - b.id);

  return (
    <div className="tabs">
      {sorted.map((board, index) => (
        <div
          key={board.id}
          className={`tab ${board.id === activeBoardId ? 'active' : ''}`}
          onClick={() => switchBoard(board.id)}
          role="tab"
          aria-selected={board.id === activeBoardId}
        >
          {board.name}
          {editMode && (
            <span className="tab-actions" onClick={(event) => event.stopPropagation()}>
              <button className="mini-btn" title="重命名" aria-label="重命名面板" onClick={() => openModal({ kind: 'board', id: board.id })}>
                <Icon name="edit" />
              </button>
              <button className="mini-btn" title="上移" aria-label="上移面板" disabled={index === 0} onClick={() => void reorderBoard(board.id, 'up')}>
                <Icon name="up" />
              </button>
              <button className="mini-btn" title="下移" aria-label="下移面板" disabled={index === sorted.length - 1} onClick={() => void reorderBoard(board.id, 'down')}>
                <Icon name="down" />
              </button>
              <button className="mini-btn danger" title="删除" aria-label="删除面板" onClick={() => openModal({ kind: 'delete', target: 'board', id: board.id, name: board.name, boardId: board.id })}>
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
