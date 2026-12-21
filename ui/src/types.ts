export interface ApiResponse<T> {
  code: number;
  message: string;
  data: T | null;
}

export interface User {
  id: number;
  email: string | null;
  phone: string | null;
}

export interface Link {
  id: number;
  name: string;
  url: string;
  position: number;
}

export interface NavColumn {
  id: number;
  name: string;
  position: number;
  links: Link[];
}

export interface Board {
  id: number;
  name: string;
  position: number;
  columns: NavColumn[];
}

export interface AuthState {
  token: string | null;
  user: User | null;
}

export type ModalState =
  | { kind: 'board'; id?: number }
  | { kind: 'column'; boardId: number; id?: number }
  | { kind: 'link'; columnId: number; id?: number }
  | { kind: 'delete'; target: 'board' | 'column' | 'link'; id: number; name: string; boardId?: number; columnId?: number; count?: number }
  | null;

export interface ToastState {
  id: number;
  message: string;
  tone: 'error' | 'success';
}

export type AccountMode = 'login' | 'register';
export type LoginMode = 'password' | 'code';
