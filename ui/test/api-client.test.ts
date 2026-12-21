import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  clearToken,
  getToken,
  removeToken,
  request,
  setToken,
  TOKEN_KEY,
  UNAUTHORIZED_EVENT,
} from '../src/api/client';

function mockFetch(status: number, payload: unknown) {
  const fn = vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

describe('api client', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('injects Bearer token and returns data on success', async () => {
    setToken('test-token');
    const fetchMock = mockFetch(200, { code: 0, message: 'ok', data: { boards: [] } });
    const data = await request<{ boards: unknown[] }>('/boards');
    expect(data).toEqual({ boards: [] });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/boards',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
      }),
    );
  });

  it('throws ApiError with backend message when code !== 0', async () => {
    mockFetch(400, { code: 40003, message: '密码错误', data: null });
    await expect(request('/auth/login/password')).rejects.toMatchObject({
      name: 'ApiError',
      code: 40003,
      message: '密码错误',
    });
  });

  it('serializes POST bodies as JSON', async () => {
    const fetchMock = mockFetch(200, { code: 0, message: 'ok', data: null });
    await request('/auth/login/password', {
      method: 'POST',
      body: { account: '13800000000', password: 'Password123!' },
    });
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      account: '13800000000',
      password: 'Password123!',
    });
  });

  it('clears token and emits event on 40100', async () => {
    setToken('expired-token');
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    mockFetch(401, { code: 40100, message: '未登录或 token 无效/过期', data: null });

    await expect(request('/boards')).rejects.toBeInstanceOf(ApiError);
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(listener).toHaveBeenCalled();
    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
  });

  it('reports non-JSON responses as 50000', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => { throw new Error('not json'); },
    }));
    await expect(request('/boards')).rejects.toMatchObject({ code: 50000 });
  });

  it('clearToken works when no token exists', () => {
    expect(() => clearToken()).not.toThrow();
    expect(getToken()).toBeNull();
  });

  it('removeToken clears token without broadcasting an event', () => {
    setToken('t');
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    removeToken();
    expect(getToken()).toBeNull();
    expect(listener).not.toHaveBeenCalled();
    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
  });
});
