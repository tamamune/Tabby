import { getConfig } from '@/services/storage';
import { isTrackableUrl } from '@/utils/url';
import {
  addBookmarkWithDedup,
  ensureDumpFolder,
  ensurePcFavoritesFolder,
} from './bookmarkManager';

const MENU_SEND_DUMP = 'tabby-send-dump';
const MENU_SEND_FAVORITES = 'tabby-send-favorites';

/**
 * 右クリックメニュー（コンテキストメニュー）を登録・再構築する。
 */
export async function setupContextMenus(pcName?: string): Promise<void> {
  if (!chrome.contextMenus) return;

  const resolvedPcName = pcName ?? (await getConfig()).pcName;

  await new Promise<void>((resolve) => {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: MENU_SEND_DUMP,
        title: 'Tabby: Dumpへ送る',
        contexts: ['page', 'link'],
      });
      chrome.contextMenus.create({
        id: MENU_SEND_FAVORITES,
        title: `Tabby: お気に入り（${resolvedPcName}）へ送る`,
        contexts: ['page', 'link'],
      });
      resolve();
    });
  });
}

/**
 * 右クリックメニュークリック時の処理。
 */
export async function handleContextMenuClick(
  info: chrome.contextMenus.OnClickData,
  tab?: chrome.tabs.Tab,
): Promise<void> {
  const targetUrl = info.linkUrl || info.pageUrl || tab?.url;
  if (!isTrackableUrl(targetUrl)) return;

  const title =
    (info.linkUrl ? info.selectionText : undefined) ||
    tab?.title ||
    targetUrl!;

  if (info.menuItemId === MENU_SEND_DUMP) {
    const dumpFolder = await ensureDumpFolder();
    await addBookmarkWithDedup(dumpFolder.id, title, targetUrl!);
  } else if (info.menuItemId === MENU_SEND_FAVORITES) {
    const { pcName, favoritesFolderId } = await getConfig();
    const favFolder = await ensurePcFavoritesFolder(pcName, favoritesFolderId);
    await addBookmarkWithDedup(favFolder.id, title, targetUrl!);
  }
}
