import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { api } from '../api/endpoints';
import type { Board, ModalState, ToastState } from '../types';
import { reorderItems } from '../utils';
import { applyColumnMove, applyLinkMove } from '../drag';

interface NavContextValue {
  boards: Board[];
  activeBoardId: number | null;
  editMode: boolean;
  searchQuery: string;
  modal: ModalState;
  toast: ToastState | null;
  loading: boolean;
  loadBoards: () => Promise<void>;
  setActiveBoardId: (id: number | null) => void;
  switchBoard: (id: number) => void;
  setEditMode: (value: boolean) => void;
  setSearchQuery: (value: string) => void;
  openModal: (modal: ModalState) => void;
  closeModal: () => void;
  showToast: (message: string, tone?: 'error' | 'success') => void;
  createBoard: (name: string) => Promise<void>;
  updateBoard: (id: number, name: string) => Promise<void>;
  deleteBoard: (id: number) => Promise<void>;
  reorderBoard: (id: number, direction: 'up' | 'down') => Promise<void>;
  createColumn: (boardId: number, name: string) => Promise<void>;
  updateColumn: (id: number, name: string) => Promise<void>;
  deleteColumn: (id: number) => Promise<void>;
  reorderColumn: (id: number, direction: 'up' | 'down') => Promise<void>;
  createLink: (columnId: number, name: string, url: string) => Promise<void>;
  updateLink: (id: number, name: string, url: string) => Promise<void>;
  deleteLink: (id: number) => Promise<void>;
  reorderLink: (id: number, direction: 'up' | 'down') => Promise<void>;
  moveLink: (id: number, targetColumnId: number, targetIndex: number) => Promise<void>;
  moveColumn: (id: number, targetBoardId: number, targetIndex: number) => Promise<void>;
}

const NavContext = createContext<NavContextValue | null>(null);
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const tempId = () => -Date.now() - Math.floor(Math.random() * 1000);

export function NavProvider({ children }: { children: ReactNode }) {
  const [boards, setBoards] = useState<Board[]>([]);
  const boardsRef = useRef<Board[]>([]);
  const [activeBoardId, setActiveBoardId] = useState<number | null>(null);
  const activeBoardRef = useRef<number | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [modal, setModal] = useState<ModalState>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [loading, setLoading] = useState(false);

  const applyBoards = useCallback((next: Board[]) => {
    boardsRef.current = next;
    setBoards(next);
  }, []);

  const showToast = useCallback((message: string, tone: 'error' | 'success' = 'success') => {
    const id = Date.now() + Math.random();
    setToast({ id, message, tone });
    window.setTimeout(() => setToast((current) => (current?.id === id ? null : current)), 2000);
  }, []);

  /** 乐观更新：先改本地，失败回滚并提示。 */
  const optimistic = useCallback(
    async (updater: (current: Board[]) => Board[], task: () => Promise<unknown>) => {
      const snapshot = clone(boardsRef.current);
      applyBoards(updater(clone(snapshot)));
      try {
        await task();
      } catch (error) {
        applyBoards(snapshot);
        showToast(error instanceof Error ? error.message : '操作失败，请重试', 'error');
        throw error;
      }
    },
    [applyBoards, showToast],
  );

  /** 统一写入 active：同步 state 与 ref，ref 供异步回写时取当前值。 */
  const applyActive = useCallback((id: number | null) => {
    activeBoardRef.current = id;
    setActiveBoardId(id);
  }, []);

  /** 持久化失败不阻塞 UI，静默降级。 */
  const persistActive = useCallback((id: number) => {
    void api.setActiveBoard(id).catch(() => {});
  }, []);

  /** 用户主动切换面板：本地立即切换 + 服务端记住。 */
  const switchBoard = useCallback(
    (id: number) => {
      applyActive(id);
      persistActive(id);
    },
    [applyActive, persistActive],
  );

  const normalizeActive = useCallback(
    (list: Board[]) => {
      const current = activeBoardRef.current;
      const next = current !== null && list.some((b) => b.id === current)
        ? current
        : (list[0]?.id ?? null);
      applyActive(next);
    },
    [applyActive],
  );

  const loadBoards = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.listBoards();
      applyBoards(data.boards);
      // 服务端记住的面板优先；失效（被其它设备删了）则回落第一个并回写纠正。
      const serverActive = data.active_board_id;
      const valid = serverActive !== null && data.boards.some((b) => b.id === serverActive);
      if (valid) {
        applyActive(serverActive);
      } else {
        const fallback = data.boards[0]?.id ?? null;
        applyActive(fallback);
        if (fallback !== null) persistActive(fallback);
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : '加载失败', 'error');
    } finally {
      setLoading(false);
    }
  }, [applyBoards, applyActive, persistActive, showToast]);

  const updateColumns = useCallback(
    (boardId: number, updater: (columns: Board['columns']) => Board['columns']) =>
      (current: Board[]) =>
        current.map((board) =>
          board.id === boardId ? { ...board, columns: updater(board.columns) } : board,
        ),
    [],
  );

  const updateLinks = useCallback(
    (columnId: number, updater: (links: Board['columns'][number]['links']) => Board['columns'][number]['links']) =>
      (columns: Board['columns']) =>
        columns.map((column) =>
          column.id === columnId ? { ...column, links: updater(column.links) } : column,
        ),
    [],
  );

  const value = useMemo<NavContextValue>(() => ({
    boards,
    activeBoardId,
    editMode,
    searchQuery,
    modal,
    toast,
    loading,
    loadBoards,
    setActiveBoardId,
    switchBoard,
    setEditMode,
    setSearchQuery,
    openModal: setModal,
    closeModal: () => setModal(null),
    showToast,

    createBoard: async (name) => {
      const id = tempId();
      await optimistic(
        (current) => [...current, { id, name, position: current.length, columns: [] }],
        async () => {
          const data = await api.createBoard(name);
          applyBoards(boardsRef.current.map((b) => (b.id === id ? { ...data.board, columns: [] } : b)));
          switchBoard(data.board.id);
        },
      );
    },

    updateBoard: async (id, name) => {
      await optimistic(
        (current) => current.map((b) => (b.id === id ? { ...b, name } : b)),
        async () => {
          const data = await api.updateBoard(id, name);
          applyBoards(boardsRef.current.map((b) => (b.id === id ? { ...b, name: data.board.name } : b)));
        },
      );
    },

    deleteBoard: async (id) => {
      await optimistic(
        (current) => current.filter((b) => b.id !== id),
        async () => {
          await api.deleteBoard(id);
          normalizeActive(boardsRef.current);
          // 删的若是当前面板，回落值也要同步到服务端（后端虽已清空，主动回写更稳）。
          if (activeBoardRef.current !== null) persistActive(activeBoardRef.current);
        },
      );
    },

    reorderBoard: async (id, direction) => {
      await optimistic(
        (current) => reorderItems(current, id, direction).sort((a, b) => a.position - b.position || a.id - b.id),
        () => api.reorderBoard(id, direction),
      );
    },

    createColumn: async (boardId, name) => {
      const id = tempId();
      await optimistic(
        updateColumns(boardId, (columns) => [...columns, { id, name, position: columns.length, links: [] }]),
        async () => {
          const data = await api.createColumn(boardId, name);
          applyBoards(
            boardsRef.current.map((b) =>
              b.id === boardId
                ? { ...b, columns: b.columns.map((c) => (c.id === id ? { ...data.column, links: [] } : c)) }
                : b,
            ),
          );
        },
      );
    },

    updateColumn: async (id, name) => {
      await optimistic(
        (current) =>
          current.map((b) => ({
            ...b,
            columns: b.columns.map((c) => (c.id === id ? { ...c, name } : c)),
          })),
        async () => {
          const data = await api.updateColumn(id, name);
          applyBoards(
            boardsRef.current.map((b) => ({
              ...b,
              columns: b.columns.map((c) => (c.id === id ? { ...c, name: data.column.name } : c)),
            })),
          );
        },
      );
    },

    deleteColumn: async (id) => {
      await optimistic(
        (current) =>
          current.map((b) => ({ ...b, columns: b.columns.filter((c) => c.id !== id) })),
        () => api.deleteColumn(id),
      );
    },

    reorderColumn: async (id, direction) => {
      await optimistic(
        (current) =>
          current.map((b) => ({
            ...b,
            columns: reorderItems(b.columns, id, direction).sort(
              (a, c) => a.position - c.position || a.id - c.id,
            ),
          })),
        () => api.reorderColumn(id, direction),
      );
    },

    createLink: async (columnId, name, url) => {
      const id = tempId();
      await optimistic(
        (current) =>
          current.map((b) => ({
            ...b,
            columns: updateLinks(columnId, (links) => [
              ...links,
              { id, name, url, position: links.length },
            ])(b.columns),
          })),
        async () => {
          const data = await api.createLink(columnId, name, url);
          applyBoards(
            boardsRef.current.map((b) => ({
              ...b,
              columns: b.columns.map((c) => ({
                ...c,
                links: c.links.map((l) => (l.id === id ? data.link : l)),
              })),
            })),
          );
        },
      );
    },

    updateLink: async (id, name, url) => {
      await optimistic(
        (current) =>
          current.map((b) => ({
            ...b,
            columns: b.columns.map((c) => ({
              ...c,
              links: c.links.map((l) => (l.id === id ? { ...l, name, url } : l)),
            })),
          })),
        async () => {
          const data = await api.updateLink(id, name, url);
          applyBoards(
            boardsRef.current.map((b) => ({
              ...b,
              columns: b.columns.map((c) => ({
                ...c,
                links: c.links.map((l) => (l.id === id ? data.link : l)),
              })),
            })),
          );
        },
      );
    },

    deleteLink: async (id) => {
      await optimistic(
        (current) =>
          current.map((b) => ({
            ...b,
            columns: b.columns.map((c) => ({ ...c, links: c.links.filter((l) => l.id !== id) })),
          })),
        () => api.deleteLink(id),
      );
    },

    reorderLink: async (id, direction) => {
      await optimistic(
        (current) =>
          current.map((b) => ({
            ...b,
            columns: b.columns.map((c) => ({
              ...c,
              links: reorderItems(c.links, id, direction).sort(
                (a, d) => a.position - d.position || a.id - d.id,
              ),
            })),
          })),
        () => api.reorderLink(id, direction),
      );
    },

    moveLink: async (id, targetColumnId, targetIndex) => {
      await optimistic(
        (current) => applyLinkMove(current, id, targetColumnId, targetIndex),
        () => api.moveLink(id, targetColumnId, targetIndex),
      );
    },

    moveColumn: async (id, targetBoardId, targetIndex) => {
      await optimistic(
        (current) => applyColumnMove(current, id, targetBoardId, targetIndex),
        () => api.moveColumn(id, targetBoardId, targetIndex),
      );
    },
  }), [boards, activeBoardId, editMode, searchQuery, modal, toast, loading, loadBoards, normalizeActive, showToast, optimistic, applyBoards, updateColumns, updateLinks, switchBoard]);

  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}

export function useNav(): NavContextValue {
  const ctx = useContext(NavContext);
  if (!ctx) throw new Error('useNav must be used within NavProvider');
  return ctx;
}
