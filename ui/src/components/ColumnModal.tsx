import { useState } from 'react';
import { useNav } from '../store/NavContext';
import { isValidName } from '../utils';
import { Modal } from './Modal';

export function ColumnModal() {
  const { modal, boards, createColumn, updateColumn, closeModal, showToast } = useNav();
  if (!modal || modal.kind !== 'column') return null;
  const existing = modal.id
    ? boards.flatMap((b) => b.columns).find((c) => c.id === modal.id)
    : undefined;
  return (
    <ColumnModalInner
      key={modal.id ?? 'new'}
      initialName={existing?.name ?? ''}
      isEdit={Boolean(existing)}
      columnId={modal.id ?? 0}
      boardId={modal.boardId}
      createColumn={createColumn}
      updateColumn={updateColumn}
      closeModal={closeModal}
      showToast={showToast}
    />
  );
}

interface InnerProps {
  initialName: string;
  isEdit: boolean;
  columnId: number;
  boardId: number;
  createColumn: (boardId: number, name: string) => Promise<void>;
  updateColumn: (id: number, name: string) => Promise<void>;
  closeModal: () => void;
  showToast: (message: string, tone?: 'error' | 'success') => void;
}

function ColumnModalInner({ initialName, isEdit, columnId, boardId, createColumn, updateColumn, closeModal, showToast }: InnerProps) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    if (!isValidName(name)) {
      setError('名称不能为空');
      return;
    }
    setSubmitting(true);
    try {
      if (isEdit) await updateColumn(columnId, name.trim());
      else await createColumn(boardId, name.trim());
      showToast(isEdit ? '分栏已更新' : '分栏已创建');
      closeModal();
    } catch {
      // 乐观更新层已 toast 错误
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={isEdit ? '编辑分栏' : '新建分栏'}
      onClose={closeModal}
      footer={<>
        <button className="btn-secondary" onClick={closeModal}>取消</button>
        <button className="btn-solid" disabled={submitting} onClick={() => void submit()}>{submitting ? '保存中…' : '保存'}</button>
      </>}
    >
      <div className="field">
        <label>分栏名称</label>
        <input
          className="input"
          value={name}
          onChange={(event) => { setName(event.target.value); setError(''); }}
          placeholder="例如：大模型对话"
          autoFocus
        />
        {error && <div className="hint error">{error}</div>}
      </div>
    </Modal>
  );
}
