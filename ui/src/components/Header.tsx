import { useAuth } from '../store/AuthContext';
import { useNav } from '../store/NavContext';
import { Icon } from './Icons';

export function Header() {
  const { user, logout } = useAuth();
  const { editMode, setEditMode, searchQuery, setSearchQuery } = useNav();
  const label = user?.email || user?.phone || '用户';
  const avatar = (label.trim()[0] || 'N').toUpperCase();

  return (
    <div className="header">
      <div className="logo">
        <span className="logo-mark"><Icon name="grid" /></span> NavHub
      </div>
      <div className="search">
        <Icon name="search" />
        <input
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="搜索链接名称…"
          aria-label="搜索链接名称"
        />
      </div>
      <div className="header-right">
        <div className="user"><span className="avatar">{avatar}</span> {label}</div>
        <button className="mini-btn" title="退出登录" aria-label="退出登录" onClick={logout}>
          <Icon name="logout" />
        </button>
        <button
          className={`btn-ghost ${editMode ? 'active' : ''}`}
          onClick={() => setEditMode(!editMode)}
        >
          <Icon name={editMode ? 'check' : 'edit'} /> {editMode ? '完成编辑' : '编辑'}
        </button>
      </div>
    </div>
  );
}
