import type {
  AddBookmarkResult,
  BookmarkNodeDTO,
  SavedSessionDTO,
  SaveSessionResult,
} from '@/types';
import { isTrackableUrl, normalizeUrl } from '@/utils/url';

function getFolderType(node: chrome.bookmarks.BookmarkTreeNode): string | undefined {
  return (node as chrome.bookmarks.BookmarkTreeNode & { folderType?: string }).folderType;
}

/**
 * 「ブックマーク バー」フォルダの ID を取得する。
 */
export async function getBookmarksBarId(): Promise<string> {
  const tree = await chrome.bookmarks.getTree();
  const root = tree[0];
  if (!root?.children?.length) {
    throw new Error('ブックマークルートが見つかりません。');
  }
  const byType = root.children.find((c) => getFolderType(c) === 'bookmarks-bar');
  if (byType) return byType.id;
  const byId = root.children.find((c) => c.id === '1');
  if (byId) return byId.id;
  const byTitle = root.children.find((c) => {
    const t = c.title.toLowerCase();
    return t === 'ブックマーク バー' || t === 'bookmarks bar';
  });
  return (byTitle ?? root.children[0]).id;
}

/**
 * 「その他のブックマーク」フォルダの ID を取得する。
 */
export async function getRootOtherBookmarksId(): Promise<string> {
  const tree = await chrome.bookmarks.getTree();
  const root = tree[0];
  if (!root?.children?.length) {
    throw new Error('ブックマークルートが見つかりません。');
  }
  const byType = root.children.find((c) => getFolderType(c) === 'other');
  if (byType) return byType.id;
  const byId = root.children.find((c) => c.id === '2');
  if (byId) return byId.id;
  const byTitle = root.children.find((c) => {
    const t = c.title.toLowerCase();
    return t === 'その他のブックマーク' || t === 'other bookmarks';
  });
  return (byTitle ?? root.children[1] ?? root.children[0]).id;
}

const pendingEnsureFolder = new Map<string, Promise<chrome.bookmarks.BookmarkTreeNode>>();

/**
 * 指定親フォルダ配下に同名フォルダがあれば返し、無ければ作成する。
 * targetIndex が指定された場合は、その位置（先頭=0など）へ配置・移動する。
 */
export async function ensureFolder(
  parentId: string,
  title: string,
  targetIndex?: number,
): Promise<chrome.bookmarks.BookmarkTreeNode> {
  const key = `${parentId}::${title}`;
  const inFlight = pendingEnsureFolder.get(key);
  if (inFlight) return inFlight;

  const task = (async () => {
    const children = await chrome.bookmarks.getChildren(parentId);
    const existing = children.find((c) => !c.url && c.title === title);
    if (existing) {
      if (targetIndex !== undefined) {
        const clampedIndex = Math.min(targetIndex, Math.max(0, children.length - 1));
        if (existing.index !== clampedIndex) {
          return chrome.bookmarks.move(existing.id, { parentId, index: clampedIndex });
        }
      }
      return existing;
    }

    if (targetIndex !== undefined) {
      const clampedIndex = Math.min(targetIndex, children.length);
      return chrome.bookmarks.create({ parentId, title, index: clampedIndex });
    }
    return chrome.bookmarks.create({ parentId, title });
  })().finally(() => {
    pendingEnsureFolder.delete(key);
  });

  pendingEnsureFolder.set(key, task);
  return task;
}

/**
 * 「ブックマーク バー > Dump」フォルダを取得・作成し、先頭（index: 0）に配置する。
 */
export async function ensureDumpFolder(): Promise<chrome.bookmarks.BookmarkTreeNode> {
  const bookmarksBarId = await getBookmarksBarId();
  return ensureFolder(bookmarksBarId, 'Dump', 0);
}

/**
 * お気に入り保存先の PC 別フォルダ（デフォルト: ブックマーク バー > お気に入り > <pcName>）を取得・作成する。
 */
export async function ensurePcFavoritesFolder(
  pcName: string,
  favoritesFolderId?: string,
): Promise<chrome.bookmarks.BookmarkTreeNode> {
  const resolvedPcName = pcName.trim() || 'MainPC';
  const targetId = favoritesFolderId?.trim();

  const bookmarksBarId = await getBookmarksBarId();

  if (targetId) {
    try {
      const nodes = await chrome.bookmarks.get(targetId);
      const targetFolder = nodes[0];
      if (targetFolder && !targetFolder.url) {
        if (targetFolder.parentId === bookmarksBarId && targetFolder.title === 'お気に入り') {
          await ensureFolder(bookmarksBarId, 'お気に入り', 1);
        }
        if (targetFolder.title === resolvedPcName) {
          return targetFolder;
        }
        return ensureFolder(targetFolder.id, resolvedPcName);
      }
    } catch {
      // 指定フォルダが存在しない場合はデフォルトへフォールバック
    }
  }

  const favRoot = await ensureFolder(bookmarksBarId, 'お気に入り', 1);
  return ensureFolder(favRoot.id, resolvedPcName);
}

/**
 * 起動時などに必須フォルダ（Dump・お気に入り端末フォルダ）の存在を確認し、無ければ作成する。
 */
export async function ensureInitialBookmarkFolders(
  pcName: string,
  favoritesFolderId?: string,
): Promise<void> {
  await ensureDumpFolder();
  await ensurePcFavoritesFolder(pcName, favoritesFolderId);
}

function toDTO(node: chrome.bookmarks.BookmarkTreeNode, parentPath = ''): BookmarkNodeDTO {
  const isFolder = !node.url;
  const currentPath =
    isFolder && node.title
      ? parentPath
        ? `${parentPath}/${node.title}`
        : node.title
      : parentPath;

  return {
    id: node.id,
    parentId: node.parentId,
    title: node.title,
    url: node.url,
    dateAdded: node.dateAdded,
    folderPath: isFolder ? currentPath : parentPath,
    children: node.children?.map((child) => toDTO(child, currentPath)),
  };
}

/**
 * フォルダパス付きのブックマークツリー全体を取得する。
 */
export async function getBookmarkTreeWithPaths(): Promise<BookmarkNodeDTO[]> {
  const tree = await chrome.bookmarks.getTree();
  const root = tree[0];
  if (!root?.children) return [];
  return root.children.map((top) => toDTO(top, ''));
}

function collectFolderIndex(
  nodes: BookmarkNodeDTO[],
  idToPath: Map<string, string>,
  pathToId: Map<string, string>,
): void {
  for (const node of nodes) {
    if (!node.url) {
      const path = node.folderPath || node.title;
      if (path) {
        idToPath.set(node.id, path);
        if (!pathToId.has(path)) {
          pathToId.set(path, node.id);
        }
      }
      if (node.children?.length) {
        collectFolderIndex(node.children, idToPath, pathToId);
      }
    }
  }
}

/**
 * フォルダ ID の配列から、現在のブックマークツリー上のフォルダパスを解決する。
 */
export async function resolveFolderPathsByIds(
  folderIds: string[],
): Promise<Record<string, string>> {
  if (folderIds.length === 0) return {};
  const tree = await getBookmarkTreeWithPaths();
  const idToPath = new Map<string, string>();
  const pathToId = new Map<string, string>();
  collectFolderIndex(tree, idToPath, pathToId);

  const result: Record<string, string> = {};
  for (const id of folderIds) {
    const path = idToPath.get(id);
    if (path) result[id] = path;
  }
  return result;
}

/**
 * フォルダパスの配列から、現在のブックマークツリー上のフォルダ ID を解決する。
 */
export async function resolveFolderIdsByPaths(
  folderPaths: string[],
): Promise<Record<string, string>> {
  if (folderPaths.length === 0) return {};
  const tree = await getBookmarkTreeWithPaths();
  const idToPath = new Map<string, string>();
  const pathToId = new Map<string, string>();
  collectFolderIndex(tree, idToPath, pathToId);

  const result: Record<string, string> = {};
  for (const path of folderPaths) {
    const id = pathToId.get(path);
    if (id) result[path] = id;
  }
  return result;
}

/**
 * 指定フォルダ内で正規化 URL が重複するブックマークを探す。
 */
export async function findDuplicateUrlInFolder(
  folderId: string,
  rawUrl: string,
): Promise<chrome.bookmarks.BookmarkTreeNode | undefined> {
  const target = normalizeUrl(rawUrl);
  if (!target) return undefined;
  const children = await chrome.bookmarks.getChildren(folderId);
  return children.find((c) => c.url && normalizeUrl(c.url) === target);
}

/**
 * 重複チェック付きでブックマークを追加する。
 */
export async function addBookmarkWithDedup(
  parentId: string,
  title: string,
  rawUrl: string,
): Promise<AddBookmarkResult> {
  const existing = await findDuplicateUrlInFolder(parentId, rawUrl);
  if (existing) {
    return { node: toDTO(existing), duplicated: true };
  }
  const created = await chrome.bookmarks.create({
    parentId,
    title: title.trim() || rawUrl,
    url: rawUrl,
  });
  return { node: toDTO(created), duplicated: false };
}

/**
 * 退避済みセッション一覧（お気に入り > <pcName> 配下のサブフォルダ）を取得する。
 */
export async function getSavedSessions(
  pcName: string,
  favoritesFolderId?: string,
): Promise<SavedSessionDTO[]> {
  const pcFolder = await ensurePcFavoritesFolder(pcName, favoritesFolderId);
  const subTree = await chrome.bookmarks.getSubTree(pcFolder.id);
  const children = subTree[0]?.children ?? [];

  return children
    .filter((node) => !node.url)
    .map((folder) => {
      const tabs = (folder.children ?? [])
        .filter((item): item is chrome.bookmarks.BookmarkTreeNode & { url: string } =>
          Boolean(item.url),
        )
        .map((item) => ({
          id: item.id,
          title: item.title || item.url,
          url: item.url,
        }));

      return {
        id: folder.id,
        title: folder.title,
        dateAdded: folder.dateAdded,
        tabCount: tabs.length,
        tabs,
      };
    })
    .sort((a, b) => (b.dateAdded ?? 0) - (a.dateAdded ?? 0));
}

function formatSessionTitle(tabCount: number): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const timeStr = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return `${dateStr} ${timeStr} (${tabCount}タブ)`;
}

/**
 * 指定ウィンドウの通常タブをセッションフォルダへ一括退避する。
 */
export async function saveWindowSession(
  windowId: number,
  pcName: string,
  closeWindow: boolean,
  favoritesFolderId?: string,
): Promise<SaveSessionResult> {
  const tabs = await chrome.tabs.query({ windowId });
  const trackableTabs = tabs.filter((t) => isTrackableUrl(t.url));
  if (trackableTabs.length === 0) {
    throw new Error('退避対象のタブがありません。');
  }

  const pcFolder = await ensurePcFavoritesFolder(pcName, favoritesFolderId);
  const title = formatSessionTitle(trackableTabs.length);
  const sessionFolder = await chrome.bookmarks.create({
    parentId: pcFolder.id,
    title,
  });

  const seen = new Set<string>();
  let savedCount = 0;
  for (const tab of trackableTabs) {
    if (!tab.url) continue;
    const norm = normalizeUrl(tab.url);
    if (seen.has(norm)) continue;
    seen.add(norm);

    await chrome.bookmarks.create({
      parentId: sessionFolder.id,
      title: tab.title?.trim() || tab.url,
      url: tab.url,
    });
    savedCount += 1;
  }

  if (closeWindow) {
    await chrome.windows.remove(windowId);
  }

  return {
    sessionFolderId: sessionFolder.id,
    title,
    savedCount,
  };
}

/**
 * 退避済みセッションを新しいウィンドウで一括復元する。
 */
export async function restoreSession(sessionFolderId: string): Promise<void> {
  const children = await chrome.bookmarks.getChildren(sessionFolderId);
  const urls = children.map((c) => c.url).filter((u): u is string => Boolean(u));
  if (urls.length === 0) {
    throw new Error('復元できる URL がありません。');
  }
  await chrome.windows.create({ url: urls });
}
