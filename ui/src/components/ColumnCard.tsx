import type { CSSProperties } from 'react';
import { useNav } from '../store/NavContext';
import type { NavColumn } from '../types';
import { accentFor } from '../utils';
import { Icon } from './Icons';
import { LinkItem } from './LinkItem';

interface Props {
  column: NavColumn;
  boardId: number;
  index: number;
  total: number;
  innerCols: number;
}

export function ColumnCard({ column, boardId, index, total, innerCols }: Props) {
  const { editMode, openModal, reorderColumn, showToast } = useNav();
  const accent = accentFor(column.position);
  const style = { '--accent': accent.accent, '--accent-soft': accent.soft } as CSSProperties;

  const run = (action: () => Promise<void>) => {
    void action().catch(() => showToast('操作失败', 'error'));
  };

  return (
    <div className="card" style={style}>
      <div className="card-head">
        <span className="dot" />
        <span className="card-title">{column.name}</span>
        <span className="card-count">{column.links.length}</span>
        {editMode && (
          <span className="card-actions">
            <button className="mini-btn" title="重命名" aria-label="重命名分栏" onClick={() => openModal({ kind: 'column', boardId, id: column.id })}>
              <Icon name="edit" />
            </button>
            <button className="mini-btn" title="上移" aria-label="上移分栏" disabled={index === 0} onClick={() => run(() => reorderColumn(column.id, 'up'))}>
              <Icon name="up" />
            </button>
            <button className="mini-btn" title="下移" aria-label="下移分栏" disabled={index === total - 1} onClick={() => run(() => reorderColumn(column.id, 'down'))}>
              <Icon name="down" />
            </button>
            <button className="mini-btn danger" title="删除" aria-label="删除分栏" onClick={() => openModal({ kind: 'delete', target: 'column', id: column.id, name: column.name, boardId })}>
              <Icon name="trash" />
            </button>
          </span>
        )}
      </div>
      <div
        className={`links${innerCols > 1 ? ' multi-col' : ''}`}
        style={{ '--inner-cols': innerCols } as CSSProperties}
      >
        {column.links.map((link, linkIndex) => (
          <LinkItem
            key={link.id}
            link={link}
            columnId={column.id}
            index={linkIndex}
            total={column.links.length}
          />
        ))}
      </div>
      {editMode && (
        <div className="add-link" onClick={() => openModal({ kind: 'link', columnId: column.id })} role="button" tabIndex={0}>
          <Icon name="plus" style={{ width: 13, height: 13, display: 'inline-block', verticalAlign: -2 }} /> 添加链接
        </div>
      )}
    </div>
  );
}
