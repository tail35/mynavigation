import { request } from './client';
import type { Board, Link, NavColumn, User } from '../types';

interface AuthData {
  token: string;
  user: User;
}

export const api = {
  sendCode: (email: string, purpose: 'register' | 'login' | 'reset') =>
    request<null>('/auth/code/send', { method: 'POST', body: { email, purpose } }),

  register: (email: string, phone: string, password: string, code: string) =>
    request<AuthData>('/auth/register', { method: 'POST', body: { email, phone, password, code } }),

  loginPassword: (account: string, password: string) =>
    request<AuthData>('/auth/login/password', { method: 'POST', body: { account, password } }),

  loginCode: (account: string, code: string) =>
    request<AuthData>('/auth/login/code', { method: 'POST', body: { account, code } }),

  me: () => request<{ user: User }>('/auth/me'),

  listBoards: () =>
    request<{ boards: Board[]; active_board_id: number | null }>('/boards'),

  setActiveBoard: (boardId: number) =>
    request<null>('/boards/active', { method: 'PUT', body: { board_id: boardId } }),

  createBoard: (name: string) =>
    request<{ board: Board }>('/boards', { method: 'POST', body: { name } }),

  updateBoard: (id: number, name: string) =>
    request<{ board: Board }>(`/boards/${id}`, { method: 'PATCH', body: { name } }),

  deleteBoard: (id: number) => request<null>(`/boards/${id}`, { method: 'DELETE' }),

  reorderBoard: (id: number, direction: 'up' | 'down') =>
    request<null>(`/boards/${id}/reorder`, { method: 'POST', body: { direction } }),

  createColumn: (boardId: number, name: string) =>
    request<{ column: NavColumn }>(`/boards/${boardId}/columns`, {
      method: 'POST',
      body: { name },
    }),

  updateColumn: (id: number, name: string) =>
    request<{ column: NavColumn }>(`/columns/${id}`, { method: 'PATCH', body: { name } }),

  deleteColumn: (id: number) => request<null>(`/columns/${id}`, { method: 'DELETE' }),

  reorderColumn: (id: number, direction: 'up' | 'down') =>
    request<null>(`/columns/${id}/reorder`, { method: 'POST', body: { direction } }),

  createLink: (columnId: number, name: string, url: string) =>
    request<{ link: Link }>(`/columns/${columnId}/links`, {
      method: 'POST',
      body: { name, url },
    }),

  updateLink: (id: number, name: string, url: string) =>
    request<{ link: Link }>(`/links/${id}`, { method: 'PATCH', body: { name, url } }),

  deleteLink: (id: number) => request<null>(`/links/${id}`, { method: 'DELETE' }),

  reorderLink: (id: number, direction: 'up' | 'down') =>
    request<null>(`/links/${id}/reorder`, { method: 'POST', body: { direction } }),

  moveLink: (id: number, targetColumnId: number, targetIndex: number) =>
    request<null>(`/links/${id}/move`, {
      method: 'POST',
      body: { target_column_id: targetColumnId, target_index: targetIndex },
    }),

  moveColumn: (id: number, targetBoardId: number, targetIndex: number) =>
    request<null>(`/columns/${id}/move`, {
      method: 'POST',
      body: { target_board_id: targetBoardId, target_index: targetIndex },
    }),
};
