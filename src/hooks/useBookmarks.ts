import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createBookmarkFolder,
  fetchBookmarkTree,
  moveBookmark,
  removeBookmark,
  renameBookmark,
} from '@/services/bridge';
import {
  getMetadata,
  onMetadataChanged,
  onRevisionChanged,
  STORAGE_KEYS,
  updateFolderRule,
} from '@/services/storage';
import type { BookmarkMetadata, BookmarkNodeDTO, TabbyMetadata } from '@/types';
import { normalizeUrl } from '@/utils/url';

export interface FlatBookmarkItem {
  node: BookmarkNodeDTO;
  meta?: BookmarkMetadata;
  folderPath: string;
}

function collectBookmarks(
  nodes: BookmarkNodeDTO[],
  metadata: TabbyMetadata,
  acc: FlatBookmarkItem[] = [],
): FlatBookmarkItem[] {
  for (const node of nodes) {
    if (node.url) {
      const key = normalizeUrl(node.url);
      acc.push({
        node,
        meta: metadata.bookmarks[key],
        folderPath: node.folderPath ?? '',
      });
    } else if (node.children) {
      collectBookmarks(node.children, metadata, acc);
    }
  }
  return acc;
}

function countDumpItems(nodes: BookmarkNodeDTO[]): number {
  for (const node of nodes) {
    if (!node.url && node.title === 'Dump') {
      return (node.children ?? []).filter((c) => Boolean(c.url)).length;
    }
    if (node.children) {
      const found = countDumpItems(node.children);
      if (found > 0) return found;
    }
  }
  return 0;
}

export function useBookmarks(unreadReminderDays: number) {
  const [tree, setTree] = useState<BookmarkNodeDTO[]>([]);
  const [metadata, setMetadata] = useState<TabbyMetadata>({
    version: 1,
    updatedAt: '',
    folderRules: {},
    bookmarks: {},
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [nextTree, nextMeta] = await Promise.all([
        fetchBookmarkTree(),
        getMetadata(),
      ]);
      setTree(nextTree);
      setMetadata(nextMeta);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ブックマークの取得に失敗しました');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    const unsubRev = onRevisionChanged(STORAGE_KEYS.BOOKMARKS_REV, () => {
      void reload();
    });
    const unsubMeta = onMetadataChanged((nextMeta) => {
      setMetadata(nextMeta);
    });
    return () => {
      unsubRev();
      unsubMeta();
    };
  }, [reload]);

  const flatBookmarks = useMemo(
    () => collectBookmarks(tree, metadata),
    [tree, metadata],
  );

  const dumpCount = useMemo(() => countDumpItems(tree), [tree]);

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of flatBookmarks) {
      for (const tag of item.meta?.tags ?? []) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'ja'));
  }, [flatBookmarks]);

  const unreadBookmarks = useMemo(() => {
    const thresholdMs = Math.max(1, unreadReminderDays) * 86_400_000;
    const now = Date.now();
    return flatBookmarks.filter((item) => {
      const last = item.meta?.lastVisitedAt
        ? Date.parse(item.meta.lastVisitedAt)
        : item.node.dateAdded ?? now;
      if (Number.isNaN(last)) return false;
      return now - last >= thresholdMs;
    });
  }, [flatBookmarks, unreadReminderDays]);

  const createFolder = useCallback(
    async (parentId: string, title: string) => {
      await createBookmarkFolder(parentId, title);
      await reload();
    },
    [reload],
  );

  const rename = useCallback(
    async (id: string, title: string) => {
      await renameBookmark(id, title);
      await reload();
    },
    [reload],
  );

  const move = useCallback(
    async (id: string, parentId: string) => {
      await moveBookmark(id, parentId);
      await reload();
    },
    [reload],
  );

  const remove = useCallback(
    async (id: string, isFolder: boolean) => {
      await removeBookmark(id, isFolder);
      await reload();
    },
    [reload],
  );

  const saveFolderRule = useCallback(async (folderPath: string, rule: string) => {
    const next = await updateFolderRule(folderPath, rule);
    setMetadata(next);
  }, []);

  return {
    tree,
    metadata,
    flatBookmarks,
    dumpCount,
    tagCounts,
    unreadBookmarks,
    isLoading,
    error,
    reload,
    createFolder,
    rename,
    move,
    remove,
    saveFolderRule,
  };
}
