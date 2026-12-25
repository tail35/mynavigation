import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Modal } from '../src/components/Modal';
import { EmptyState } from '../src/components/EmptyState';
import { LinkItem } from '../src/components/LinkItem';
import { NavProvider } from '../src/store/NavContext';

afterEach(cleanup);

describe('Modal', () => {
  it('renders title/content/footer and closes on button and Escape', () => {
    const onClose = vi.fn();
    render(
      <Modal title="添加链接" onClose={onClose} footer={<button>保存</button>}>
        <div>表单内容</div>
      </Modal>,
    );
    expect(screen.getByText('添加链接')).toBeTruthy();
    expect(screen.getByText('表单内容')).toBeTruthy();
    expect(screen.getByText('保存')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('关闭'));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe('EmptyState', () => {
  it('shows the no-boards guidance', () => {
    render(<NavProvider><EmptyState variant="no-boards" /></NavProvider>);
    expect(screen.getByText('还没有面板')).toBeTruthy();
    expect(screen.getByText('新建面板')).toBeTruthy();
  });

  it('shows search empty state with a clear action', () => {
    render(<NavProvider><EmptyState variant="no-results" /></NavProvider>);
    expect(screen.getByText('没有匹配的链接')).toBeTruthy();
    expect(screen.getByText('清空搜索')).toBeTruthy();
  });
});

describe('LinkItem', () => {
  const link = { id: 1, name: 'deepseek', url: 'https://chat.deepseek.com', position: 0 };

  it('renders a compact chip link in browse mode with no edit buttons', () => {
    render(<NavProvider><LinkItem link={link} columnId={11} boardId={1} index={0} total={1} /></NavProvider>);
    const anchor = screen.getByRole('link');
    expect(anchor.className).toContain('chip');
    expect(anchor.getAttribute('href')).toBe('https://chat.deepseek.com');
    expect(anchor.getAttribute('target')).toBe('_blank');
    expect(screen.getByText('deepseek')).toBeTruthy();
    expect(anchor.getAttribute('title')).toContain('https://chat.deepseek.com');
    expect(screen.queryByLabelText('编辑链接')).toBeNull();
  });
});
