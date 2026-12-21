import { useState } from 'react';
import { useNav } from '../store/NavContext';
import { isValidName, isValidUrl } from '../utils';
import { Modal } from './Modal';

export function LinkModal() {
  const { modal, boards, createLink, updateLink, closeModal, showToast } = useNav();
  if (!modal || modal.kind !== 'link') return null;
  const existing = modal.id
    ? boards.flatMap((b) => b.columns).flatMap((c) => c.links).find((l) => l.id === modal.id)
    : undefined;
  return (
    <LinkModalInner
      key={modal.id ?? 'new'}
      initialName={existing?.name ?? ''}
      initialUrl={existing?.url ?? ''}
      isEdit={Boolean(existing)}
      linkId={modal.id ?? 0}
      columnId={modal.columnId}
      createLink={createLink}
      updateLink={updateLink}
      closeModal={closeModal}
      showToast={showToast}
    />
  );
}

interface InnerProps {
  initialName: string;
  initialUrl: string;
  isEdit: boolean;
  linkId: number;
  columnId: number;
  createLink: (columnId: number, name: string, url: string) => Promise<void>;
  updateLink: (id: number, name: string, url: string) => Promise<void>;
  closeModal: () => void;
  showToast: (message: string, tone?: 'error' | 'success') => void;
}

function LinkModalInner({ initialName, initialUrl, isEdit, linkId, columnId, createLink, updateLink, closeModal, showToast }: InnerProps) {
  const [name, setName] = useState(initialName);
  const [url, setUrl] = useState(initialUrl);
  const [nameError, setNameError] = useState('');
  const [urlError, setUrlError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    let valid = true;
    if (!isValidName(name)) {
      setNameError('名称不能为空');
      valid = false;
    }
    if (!isValidUrl(url)) {
      setUrlError('必须以 http:// 或 https:// 开头');
      valid = false;
    }
    if (!valid) return;
    setSubmitting(true);
    try {
      if (isEdit) await updateLink(linkId, name.trim(), url.trim());
      else await createLink(columnId, name.trim(), url.trim());
      showToast(isEdit ? '链接已更新' : '链接已添加');
      closeModal();
    } catch {
      // 乐观更新层已 toast 错误
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={isEdit ? '编辑链接' : '添加链接'}
      onClose={closeModal}
      footer={<>
        <button className="btn-secondary" onClick={closeModal}>取消</button>
        <button className="btn-solid" disabled={submitting} onClick={() => void submit()}>{submitting ? '保存中…' : '保存'}</button>
      </>}
    >
      <div className="field">
        <label>名称</label>
        <input
          className="input"
          value={name}
          onChange={(event) => { setName(event.target.value); setNameError(''); }}
          placeholder="例如：deepseek"
          autoFocus
        />
        {nameError && <div className="hint error">{nameError}</div>}
      </div>
      <div className="field">
        <label>网址</label>
        <input
          className="input"
          value={url}
          onChange={(event) => { setUrl(event.target.value); setUrlError(''); }}
          placeholder="https://chat.deepseek.com"
        />
        <div className={`hint ${urlError ? 'error' : ''}`}>
          {urlError || '必须以 http:// 或 https:// 开头'}
        </div>
      </div>
    </Modal>
  );
}
