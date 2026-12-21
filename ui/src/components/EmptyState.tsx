import { useNav } from '../store/NavContext';
import { Icon } from './Icons';

type Variant = 'no-boards' | 'no-columns' | 'no-links' | 'no-results';

const CONTENT: Record<Variant, { title: string; hint: string; action: string }> = {
  'no-boards': { title: '还没有面板', hint: '创建第一个面板，把常用网站收进一页。', action: '新建面板' },
  'no-columns': { title: '这个面板还没有分栏', hint: '按主题建几个分栏，比如「AI 工具箱」。', action: '添加分栏' },
  'no-links': { title: '这个分栏还没有链接', hint: '添加第一条链接，之后随手就能打开。', action: '添加链接' },
  'no-results': { title: '没有匹配的链接', hint: '换个关键词试试，搜索只匹配链接名称。', action: '清空搜索' },
};

export function EmptyState({ variant }: { variant: Variant }) {
  const { openModal, activeBoardId, setSearchQuery } = useNav();
  const content = CONTENT[variant];

  const onClick = () => {
    if (variant === 'no-boards') openModal({ kind: 'board' });
    else if (variant === 'no-columns' && activeBoardId !== null) openModal({ kind: 'column', boardId: activeBoardId });
    else if (variant === 'no-results') setSearchQuery('');
  };

  return (
    <div className="empty-state">
      <div className="empty-icon"><Icon name={variant === 'no-results' ? 'search' : 'plus'} style={{ width: 24, height: 24 }} /></div>
      <div className="empty-title">{content.title}</div>
      <div className="empty-hint">{content.hint}</div>
      <button className="btn-primary small" onClick={onClick}>{content.action}</button>
    </div>
  );
}
