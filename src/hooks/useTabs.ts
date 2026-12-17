import { useCallback, useEffect, useState } from 'react';
import {
  closeTab,
  deleteSession,
  fetchSavedSessions,
  fetchWindowGroups,
  focusTab,
  restoreSession,
  saveWindowSession,
  sendUrlToDump,
  sendUrlToFavorites,
  toggleWindowAutoClose,
} from '@/services/bridge';
import { onRevisionChanged, STORAGE_KEYS } from '@/services/storage';
import type { SavedSessionDTO, WindowGroupDTO } from '@/types';

export function useTabs() {
  const [windows, setWindows] = useState<WindowGroupDTO[]>([]);
  const [sessions, setSessions] = useState<SavedSessionDTO[]>([]);
  const [now, setNow] = useState<number>(() => Date.now());
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [nextWindows, nextSessions] = await Promise.all([
        fetchWindowGroups(),
        fetchSavedSessions(),
      ]);
      setWindows(nextWindows);
      setSessions(nextSessions);
      setNow(Date.now());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'タブ情報の取得に失敗しました');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    const unsubTabs = onRevisionChanged(STORAGE_KEYS.TABS_REV, () => {
      void reload();
    });
    const unsubBm = onRevisionChanged(STORAGE_KEYS.BOOKMARKS_REV, () => {
      void reload();
    });
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 30_000);

    return () => {
      unsubTabs();
      unsubBm();
      window.clearInterval(timer);
    };
  }, [reload]);

  return {
    windows,
    sessions,
    now,
    isLoading,
    error,
    reload,
    focusTab,
    closeTab,
    sendUrlToDump,
    sendUrlToFavorites,
    toggleWindowAutoClose,
    saveWindowSession,
    restoreSession,
    deleteSession,
  };
}
