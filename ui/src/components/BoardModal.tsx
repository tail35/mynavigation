import { useState } from 'react';
import { useNav } from '../store/NavContext';
import { isValidName } from '../utils';
import { Modal } from './Modal';

export function BoardModal() {
  const { modal, boards, createBoard, updateBoard, closeModal, showToast } = useNav();
  if (!modal || modal.kind !== 'board') return null;
  const existing = modal.id ? boards.find((b) => b.id === modal.id) : undefined;
  return <BoardModalInner
    key={modal.id ?? 'new'}
    initialName={existing?.name ?? ''}
    isEdit={Boolean(existing)}
    createBoard={createBoard}
    updateBoard={updateBoard}
    boardId={modal.id ?? 0}
    closeModal={closeModal}
    showToast={showToast}
  />;
}

interface InnerProps {
  initialName: string;
  isEdit: boolean;
  boardId: number;
  createBoard: (name: string) => Promise<void>;
  updateBoard: (id: number, name: string) => Promise<void>;
  closeModal: () => void;
  showToast: (message: string, tone?: 'error' | 'success') => void;
}

function BoardModalInner({ initialName, isEdit, boardId, createBoard, updateBoard, closeModal, showToast }: InnerProps) {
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
      if (isEdit) await updateBoard(boardId, name.trim());
      else await createBoard(name.trim());
      showToast(isEdit ? '面板已更新' : '面板已创建');
      closeModal();
    } catch {
      // 乐观更新层已 toast 错误，保持弹窗打开便于重试
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={isEdit ? '编辑面板' : '新建面板'}
      onClose={closeModal}
      footer={<>
        <button className="btn-secondary" onClick={closeModal}>取消</button>
        <button className="btn-solid" disabled={submitting} onClick={() => void submit()}>{submitting ? '保存中…' : '保存'}</button>
      </>}
    >
      <div className="field">
        <label>面板名称</label>
        <input
          className="input"
          value={name}
          onChange={(event) => { setName(event.target.value); setError(''); }}
          placeholder="例如：AI 工具箱"
          autoFocus
        />
        {error && <div className="hint error">{error}</div>}
      </div>
    </Modal>
  );
}
