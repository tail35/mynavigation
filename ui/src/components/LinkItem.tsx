import { useNav } from '../store/NavContext';
import type { Link } from '../types';
import { Icon } from './Icons';

interface Props {
  link: Link;
  columnId: number;
  index: number;
  total: number;
}

export function LinkItem({ link, columnId, index, total }: Props) {
  const { editMode, openModal, reorderLink, showToast } = useNav();
  const title = `${link.name} — ${link.url}`;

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

  return (
    <div className="chip chip-edit" title={title}>
      <span className="chip-name">{link.name}</span>
      <span className="chip-actions">
        <button className="mini-btn" title="编辑" aria-label="编辑链接" onClick={() => openModal({ kind: 'link', columnId, id: link.id })}>
          <Icon name="edit" />
        </button>
        <button className="mini-btn" title="上移" aria-label="上移链接" disabled={index === 0} onClick={() => run(() => reorderLink(link.id, 'up'))}>
          <Icon name="up" />
        </button>
        <button className="mini-btn" title="下移" aria-label="下移链接" disabled={index === total - 1} onClick={() => run(() => reorderLink(link.id, 'down'))}>
          <Icon name="down" />
        </button>
        <button className="mini-btn danger" title="删除" aria-label="删除链接" onClick={() => openModal({ kind: 'delete', target: 'link', id: link.id, name: link.name })}>
          <Icon name="trash" />
        </button>
      </span>
    </div>
  );
}
