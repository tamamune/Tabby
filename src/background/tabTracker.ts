import { getConfig, STORAGE_KEYS } from '@/services/storage';
import type { WindowGroupDTO } from '@/types';
import { isDomainWhitelisted, isTrackableUrl } from '@/utils/url';
import { addBookmarkWithDedup, ensureDumpFolder } from './bookmarkManager';

export interface TabTimeRecord {
  openedAt: number;
  lastActiveAt: number;
}

type TabTrackingMap = Record<string, TabTimeRecord>;
type WindowAutoCloseMap = Record<string, boolean>;

async function getTrackingMap(): Promise<TabTrackingMap> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.TAB_TRACKING);
  return (res[STORAGE_KEYS.TAB_TRACKING] as TabTrackingMap | undefined) ?? {};
}

async function saveTrackingMap(map: TabTrackingMap): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.TAB_TRACKING]: map });
}

export async function getWindowAutoCloseMap(): Promise<WindowAutoCloseMap> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.WINDOW_AUTOCLOSE);
  return (res[STORAGE_KEYS.WINDOW_AUTOCLOSE] as WindowAutoCloseMap | undefined) ?? {};
}

export async function setWindowAutoClose(windowId: number, enabled: boolean): Promise<void> {
  const map = await getWindowAutoCloseMap();
  map[String(windowId)] = enabled;
  await chrome.storage.local.set({ [STORAGE_KEYS.WINDOW_AUTOCLOSE]: map });
}

export async function removeWindowAutoClose(windowId: number): Promise<void> {
  const map = await getWindowAutoCloseMap();
  if (String(windowId) in map) {
    delete map[String(windowId)];
    await chrome.storage.local.set({ [STORAGE_KEYS.WINDOW_AUTOCLOSE]: map });
  }
}

/**
 * 起動時に既存タブを走査し、未登録タブへ現在時刻を付与＆存在しないタブを掃除する。
 */
export async function initTabTracking(): Promise<void> {
  const tabs = await chrome.tabs.query({});
  const current = await getTrackingMap();
  const next: TabTrackingMap = {};
  const now = Date.now();

  for (const tab of tabs) {
    if (tab.id === undefined) continue;
    const key = String(tab.id);
    next[key] = current[key] ?? { openedAt: now, lastActiveAt: now };
  }

  await saveTrackingMap(next);
}

export async function recordTabOpened(tabId: number): Promise<void> {
  const map = await getTrackingMap();
  const now = Date.now();
  if (!map[String(tabId)]) {
    map[String(tabId)] = { openedAt: now, lastActiveAt: now };
    await saveTrackingMap(map);
  }
}

export async function recordTabActivated(tabId: number): Promise<void> {
  const map = await getTrackingMap();
  const now = Date.now();
  const existing = map[String(tabId)];
  map[String(tabId)] = {
    openedAt: existing?.openedAt ?? now,
    lastActiveAt: now,
  };
  await saveTrackingMap(map);
}

export async function removeTabTracking(tabId: number): Promise<void> {
  const map = await getTrackingMap();
  if (String(tabId) in map) {
    delete map[String(tabId)];
    await saveTrackingMap(map);
  }
}

/**
 * 全ウィンドウのタブ一覧をトラッキング情報付きで取得する。
 */
export async function getWindowGroups(): Promise<WindowGroupDTO[]> {
  const [windows, tracking, windowAutoClose] = await Promise.all([
    chrome.windows.getAll({ populate: true }),
    getTrackingMap(),
    getWindowAutoCloseMap(),
  ]);

  const now = Date.now();

  return windows
    .filter((w): w is chrome.windows.Window & { id: number } => w.id !== undefined)
    .map((win) => ({
      windowId: win.id,
      focused: win.focused,
      autoCloseEnabled: windowAutoClose[String(win.id)] ?? true,
      tabs: (win.tabs ?? [])
        .filter((t): t is chrome.tabs.Tab & { id: number } => t.id !== undefined)
        .map((t) => {
          const rec = tracking[String(t.id)] ?? { openedAt: now, lastActiveAt: now };
          return {
            id: t.id,
            windowId: win.id,
            title: t.title || t.url || '無題のタブ',
            url: t.url || '',
            favIconUrl: t.favIconUrl,
            active: t.active,
            pinned: t.pinned,
            audible: Boolean(t.audible),
            openedAt: rec.openedAt,
            lastActiveAt: rec.lastActiveAt,
          };
        }),
    }))
    .sort((a, b) => Number(b.focused) - Number(a.focused));
}

/**
 * 条件を満たす放置タブを自動クローズし、Dump フォルダへアーカイブする。
 */
export async function runAutoCloseCheck(): Promise<number> {
  const config = await getConfig();
  const { tabAutoClose } = config;
  if (!tabAutoClose.enabled || tabAutoClose.focusMode) {
    return 0;
  }

  const thresholdMs = Math.max(1, tabAutoClose.hours) * 3600_000;
  const now = Date.now();
  const [windows, tracking, windowAutoClose] = await Promise.all([
    chrome.windows.getAll({ populate: true }),
    getTrackingMap(),
    getWindowAutoCloseMap(),
  ]);

  const dumpFolder = await ensureDumpFolder();
  let closedCount = 0;

  for (const win of windows) {
    if (win.id === undefined) continue;
    if ((windowAutoClose[String(win.id)] ?? true) === false) continue;

    for (const tab of win.tabs ?? []) {
      if (tab.id === undefined) continue;
      if (tab.pinned || tab.audible || tab.active) continue;
      if (!isTrackableUrl(tab.url)) continue;
      if (isDomainWhitelisted(tab.url, tabAutoClose.whitelistDomains)) continue;

      const rec = tracking[String(tab.id)];
      if (!rec) continue;

      const baseTime =
        tabAutoClose.trigger === 'opened' ? rec.openedAt : rec.lastActiveAt;
      if (now - baseTime < thresholdMs) continue;

      try {
        await addBookmarkWithDedup(
          dumpFolder.id,
          tab.title || tab.url || '無題',
          tab.url!,
        );
        await chrome.tabs.remove(tab.id);
        closedCount += 1;
      } catch (err) {
        console.warn('[Tabby] 自動クローズ失敗:', tab.id, err);
      }
    }
  }

  return closedCount;
}
