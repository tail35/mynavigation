import type { ApiResponse } from '../types';

export const TOKEN_KEY = 'navhub_token';
export const UNAUTHORIZED_EVENT = 'navhub:unauthorized';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api';

export class ApiError extends Error {
  code: number;
  constructor(code: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

/** 只移除本地 token，不广播事件（供 logout 主动调用，避免事件回环）。 */
export function removeToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

/** API 收到 40100 时调用：移除 token 并广播，让所有 AuthProvider 同步登出。 */
export function clearToken(): void {
  removeToken();
  window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
}

/** 统一 fetch 封装：注入 token、解析信封、code!==0 抛错、40100 清 token。 */
export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${API_BASE}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });

  let payload: ApiResponse<T>;
  try {
    payload = (await response.json()) as ApiResponse<T>;
  } catch {
    throw new ApiError(50000, `服务器返回了非 JSON 响应 (HTTP ${response.status})`);
  }

  if (!response.ok || payload.code !== 0) {
    if (payload.code === 40100 || response.status === 401) {
      clearToken();
    }
    throw new ApiError(payload.code || 50000, payload.message || '请求失败');
  }
  return payload.data as T;
}
