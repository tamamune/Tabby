import type {
  AddBookmarkResult,
  BookmarkNodeDTO,
  SavedSessionDTO,
  SaveSessionResult,
} from '@/types';
import { isTrackableUrl, normalizeUrl } from '@/utils/url';

/**
 * 「その他のブックマーク」フォルダの ID を取得する。
 */
export async function getRootOtherBookmarksId(): Promise<string> {
  const tree = await chrome.bookmarks.getTree();
  const root = tree[0];
  if (!root?.children?.length) {
    throw new Error('ブックマークルートが見つかりません。');
  }
  const other = root.children.find((c) => c.id === '2');
  return (other ?? root.children[root.children.length - 1]).id;
}

/**
 * 指定親フォルダ配下に同名フォルダがあれば返し、無ければ作成する。
 */
export async function ensureFolder(
  parentId: string,
  title: string,
): Promise<chrome.bookmarks.BookmarkTreeNode> {
  const children = await chrome.bookmarks.getChildren(parentId);
  const existing = children.find((c) => !c.url && c.title === title);
  if (existing) return existing;
  return chrome.bookmarks.create({ parentId, title });
}

/**
 * 「その他のブックマーク > Dump」フォルダを取得・作成する。
 */
export async function ensureDumpFolder(): Promise<chrome.bookmarks.BookmarkTreeNode> {
  const otherId = await getRootOtherBookmarksId();
  return ensureFolder(otherId, 'Dump');
}

/**
 * 「その他のブックマーク > お気に入り > <pcName>」フォルダ階層を取得・作成する。
 */
export async function ensurePcFavoritesFolder(
  pcName: string,
): Promise<chrome.bookmarks.BookmarkTreeNode> {
  const otherId = await getRootOtherBookmarksId();
  const favRoot = await ensureFolder(otherId, 'お気に入り');
  return ensureFolder(favRoot.id, pcName || 'MainPC');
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
export async function getSavedSessions(pcName: string): Promise<SavedSessionDTO[]> {
  const pcFolder = await ensurePcFavoritesFolder(pcName);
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
): Promise<SaveSessionResult> {
  const tabs = await chrome.tabs.query({ windowId });
  const trackableTabs = tabs.filter((t) => isTrackableUrl(t.url));
  if (trackableTabs.length === 0) {
    throw new Error('退避対象のタブがありません。');
  }

  const pcFolder = await ensurePcFavoritesFolder(pcName);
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
