import { useState } from 'react';
import { useNav } from '../store/NavContext';
import { countDescendants } from '../utils';
import { Modal } from './Modal';

export function ConfirmModal() {
  const { modal, boards, deleteBoard, deleteColumn, deleteLink, closeModal, showToast } = useNav();
  if (!modal || modal.kind !== 'delete') return null;

  const board = modal.boardId ? boards.find((b) => b.id === modal.boardId) : undefined;
  const column = board?.columns.find((c) => c.id === modal.id);
  const counts =
    modal.target === 'board' && board
      ? countDescendants(board)
      : modal.target === 'column' && column
        ? { columns: 0, links: column.links.length }
        : { columns: 0, links: 0 };
  const titleMap = { board: '删除面板', column: '删除分栏', link: '删除链接' } as const;

  return (
    <ConfirmModalInner
      key={`${modal.target}-${modal.id}`}
      target={modal.target}
      name={modal.name}
      id={modal.id}
      counts={counts}
      title={titleMap[modal.target]}
      deleteBoard={deleteBoard}
      deleteColumn={deleteColumn}
      deleteLink={deleteLink}
      closeModal={closeModal}
      showToast={showToast}
    />
  );
}

interface InnerProps {
  target: 'board' | 'column' | 'link';
  name: string;
  id: number;
  counts: { columns: number; links: number };
  title: string;
  deleteBoard: (id: number) => Promise<void>;
  deleteColumn: (id: number) => Promise<void>;
  deleteLink: (id: number) => Promise<void>;
  closeModal: () => void;
  showToast: (message: string, tone?: 'error' | 'success') => void;
}

function ConfirmModalInner({ target, name, id, counts, title, deleteBoard, deleteColumn, deleteLink, closeModal, showToast }: InnerProps) {
  const [submitting, setSubmitting] = useState(false);

  const confirm = async () => {
    setSubmitting(true);
    try {
      if (target === 'board') await deleteBoard(id);
      else if (target === 'column') await deleteColumn(id);
      else await deleteLink(id);
      showToast('已删除');
      closeModal();
    } catch {
      // 乐观更新层已 toast 错误
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={title}
      onClose={closeModal}
      maxWidth={400}
      footer={<>
        <button className="btn-secondary" onClick={closeModal}>取消</button>
        <button className="btn-solid danger" disabled={submitting} onClick={() => void confirm()}>
          {submitting ? '删除中…' : '确认删除'}
        </button>
      </>}
    >
      <p style={{ margin: '0 0 14px', fontSize: 14, color: 'var(--text-2)' }}>
        确定删除「{name}」吗？
      </p>
      {target === 'board' && (
        <div className="warn-box">
          其下 {counts.columns} 个分栏、{counts.links} 个链接会被一并删除，此操作不可撤销。
        </div>
      )}
      {target === 'column' && (
        <div className="warn-box">
          其下 {counts.links} 个链接会被一并删除，此操作不可撤销。
        </div>
      )}
    </Modal>
  );
}
