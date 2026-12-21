import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { api } from '../api/endpoints';
import { getToken, removeToken, setToken, UNAUTHORIZED_EVENT } from '../api/client';
import type { AuthState, User } from '../types';

interface AuthContextValue extends AuthState {
  restoring: boolean;
  login: (token: string, user: User) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(() => getToken());
  const [user, setUser] = useState<User | null>(null);
  const [restoring, setRestoring] = useState(() => Boolean(getToken()));

  const logout = useCallback(() => {
    removeToken();
    setTokenState(null);
    setUser(null);
    setRestoring(false);
  }, []);

  const login = useCallback((nextToken: string, nextUser: User) => {
    setToken(nextToken);
    setTokenState(nextToken);
    setUser(nextUser);
    setRestoring(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (getToken()) {
      api
        .me()
        .then((data) => {
          if (!cancelled && data?.user) setUser(data.user);
        })
        .catch(() => {
          if (!cancelled) logout();
        })
        .finally(() => {
          if (!cancelled) setRestoring(false);
        });
    } else {
      setRestoring(false);
    }
    return () => {
      cancelled = true;
    };
  }, [logout]);

  useEffect(() => {
    window.addEventListener(UNAUTHORIZED_EVENT, logout);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, logout);
  }, [logout]);

  const value = useMemo<AuthContextValue>(
    () => ({ token, user, restoring, login, logout }),
    [token, user, restoring, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
