import {
  clearAllOverlayStates,
  getConfig,
  getDriveState,
  removeOverlayStateForWindow,
  STORAGE_KEYS,
  updateBookmarkMeta,
} from '@/services/storage';
import type { TabbyMessage, TabbyResponse } from '@/types';
import {
  addBookmarkWithDedup,
  ensureDumpFolder,
  ensureInitialBookmarkFolders,
  ensurePcFavoritesFolder,
  getBookmarkTreeWithPaths,
  getSavedSessions,
  restoreSession,
  saveWindowSession,
} from './bookmarkManager';
import { handleContextMenuClick, setupContextMenus } from './contextMenus';
import {
  checkAndRunAutoSummary,
  generateTodaySummary,
  getSummaryContent,
  listSummaryFiles,
} from './dailySummary';
import {
  connectAndScanConfigs,
  createBookmarkBackup,
  disconnectDrive,
  dismissWizard,
  importRemoteConfig,
  isSyncSuppressed,
  listBookmarkBackups,
  listRemoteConfigs,
  restoreBookmarkBackup,
  runFullSync,
  scheduleDebouncedSync,
} from './driveSync';
import {
  analyzeDumpBookmarks,
  approveProposals,
  discardProposal,
  processPendingOllamaQueue,
  undoLastMove,
} from './dumpAnalyzer';
import { runHealthCheck } from './healthChecker';
import { getTodayHistoryEntries, recordPageVisit } from './historyTracker';
import { checkOllamaConnection } from './ollamaClient';
import {
  getWindowGroups,
  initTabTracking,
  recordTabActivated,
  recordTabOpened,
  removeTabTracking,
  removeWindowAutoClose,
  runAutoCloseCheck,
  setWindowAutoClose,
} from './tabTracker';

const AUTOCLOSE_ALARM = 'tabby-autoclose-check';
const DAILY_BACKUP_ALARM = 'tabby-daily-backup';

async function initRequiredFolders(): Promise<void> {
  try {
    const { pcName, favoritesFolderId } = await getConfig();
    await ensureInitialBookmarkFolders(pcName, favoritesFolderId);
  } catch (error) {
    console.warn('[Tabby] 初期ブックマークフォルダの確認・作成に失敗:', error);
  }
}

/**
 * 拡張機能のインストール・更新直後に、既に開いている通常タブへ Content Script を注入する。
 */
async function injectContentScriptToOpenTabs(): Promise<void> {
  if (!chrome.scripting?.executeScript) return;
  const loaderPath = chrome.runtime.getManifest().content_scripts?.[0]?.js?.[0];
  if (!loaderPath) return;

  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (tab.id === undefined || !tab.url) continue;
    if (!tab.url.startsWith('http://') && !tab.url.startsWith('https://')) continue;
    await chrome.scripting
      .executeScript({
        target: { tabId: tab.id },
        files: [loaderPath],
      })
      .catch(() => {});
  }
}

/**
 * 拡張機能アイコンクリック時に Chrome 標準の Side Panel を開くよう設定する。
 */
async function enableSidePanelOnActionClick(): Promise<void> {
  if (!chrome.sidePanel?.setPanelBehavior) return;
  try {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } catch (error) {
    console.error('[Tabby] sidePanel.setPanelBehavior failed:', error);
  }
}

let bookmarksRevTimer: ReturnType<typeof setTimeout> | null = null;
let tabsRevTimer: ReturnType<typeof setTimeout> | null = null;

function bumpBookmarksRevision(): void {
  if (bookmarksRevTimer) clearTimeout(bookmarksRevTimer);
  bookmarksRevTimer = setTimeout(() => {
    void chrome.storage.local.set({ [STORAGE_KEYS.BOOKMARKS_REV]: Date.now() });
  }, 150);
}

function bumpTabsRevision(): void {
  if (tabsRevTimer) clearTimeout(tabsRevTimer);
  tabsRevTimer = setTimeout(() => {
    void chrome.storage.local.set({ [STORAGE_KEYS.TABS_REV]: Date.now() });
  }, 150);
}

async function handleMessage(
  message: TabbyMessage,
  sender: chrome.runtime.MessageSender,
): Promise<unknown> {
  switch (message.type) {
    case 'BOOKMARKS_GET_TREE':
      return getBookmarkTreeWithPaths();
    case 'BOOKMARKS_CREATE_FOLDER':
      return chrome.bookmarks.create({ parentId: message.parentId, title: message.title });
    case 'BOOKMARKS_RENAME':
      return chrome.bookmarks.update(message.id, { title: message.title });
    case 'BOOKMARKS_MOVE':
      return chrome.bookmarks.move(message.id, { parentId: message.parentId });
    case 'BOOKMARKS_REMOVE':
      return message.isFolder
        ? chrome.bookmarks.removeTree(message.id)
        : chrome.bookmarks.remove(message.id);
    case 'BOOKMARKS_ADD_URL':
      return addBookmarkWithDedup(message.parentId, message.title, message.url);
    case 'BOOKMARKS_SEND_TO_DUMP': {
      const dumpFolder = await ensureDumpFolder();
      return addBookmarkWithDedup(dumpFolder.id, message.title, message.url);
    }
    case 'BOOKMARKS_SEND_TO_FAVORITES': {
      const { pcName, favoritesFolderId } = await getConfig();
      const favFolder = await ensurePcFavoritesFolder(pcName, favoritesFolderId);
      return addBookmarkWithDedup(favFolder.id, message.title, message.url);
    }
    case 'TABS_GET_WINDOWS':
      return getWindowGroups();
    case 'TABS_FOCUS':
      await chrome.windows.update(message.windowId, { focused: true });
      await chrome.tabs.update(message.tabId, { active: true });
      return undefined;
    case 'TABS_CLOSE':
      await chrome.tabs.remove(message.tabId);
      return undefined;
    case 'TABS_TOGGLE_WINDOW_AUTOCLOSE':
      await setWindowAutoClose(message.windowId, message.enabled);
      bumpTabsRevision();
      return undefined;
    case 'TABS_SAVE_WINDOW_SESSION': {
      const { pcName, favoritesFolderId } = await getConfig();
      return saveWindowSession(message.windowId, pcName, message.closeWindow, favoritesFolderId);
    }
    case 'TABS_GET_SAVED_SESSIONS': {
      const { pcName, favoritesFolderId } = await getConfig();
      return getSavedSessions(pcName, favoritesFolderId);
    }
    case 'TABS_RESTORE_SESSION':
      await restoreSession(message.sessionFolderId);
      return undefined;
    case 'TABS_DELETE_SESSION':
      await chrome.bookmarks.removeTree(message.sessionFolderId);
      return undefined;
    case 'DRIVE_CONNECT':
      return connectAndScanConfigs(message.oauthClientId);
    case 'DRIVE_DISCONNECT':
      await disconnectDrive();
      return undefined;
    case 'DRIVE_SYNC_NOW':
      await runFullSync(true);
      return undefined;
    case 'DRIVE_LIST_REMOTE_CONFIGS':
      return listRemoteConfigs();
    case 'DRIVE_IMPORT_REMOTE_CONFIG':
      await importRemoteConfig(message.fileId, message.options);
      return undefined;
    case 'DRIVE_LIST_BACKUPS':
      return listBookmarkBackups();
    case 'DRIVE_CREATE_BACKUP':
      return createBookmarkBackup();
    case 'DRIVE_RESTORE_BACKUP':
      await restoreBookmarkBackup(message.fileId, message.fileName);
      return undefined;
    case 'DRIVE_DISMISS_WIZARD':
      await dismissWizard();
      return undefined;
    case 'OLLAMA_TEST_CONNECTION':
      return checkOllamaConnection(message.endpoint);
    case 'DUMP_ANALYZE_ALL':
      return analyzeDumpBookmarks();
    case 'DUMP_ANALYZE_ONE':
      return analyzeDumpBookmarks(message.bookmarkId);
    case 'DUMP_APPROVE_PROPOSALS':
      await approveProposals(message.proposals);
      return undefined;
    case 'DUMP_DISCARD_PROPOSAL':
      await discardProposal(message.bookmarkId);
      return undefined;
    case 'DUMP_UNDO_LAST_MOVE':
      await undoLastMove();
      return undefined;
    case 'HEALTH_CHECK_SCOPE':
      return runHealthCheck(message.scope, message.excludedFolderIds);
    case 'BOOKMARKS_UPDATE_URL':
      await chrome.bookmarks.update(message.id, { url: message.url });
      await updateBookmarkMeta(message.url, { healthStatus: 'ok', redirectUrl: null });
      return undefined;
    case 'SUMMARY_GET_TODAY_HISTORY':
      return getTodayHistoryEntries();
    case 'SUMMARY_GENERATE_TODAY':
      return generateTodaySummary();
    case 'SUMMARY_LIST_FILES':
      return listSummaryFiles();
    case 'SUMMARY_GET_CONTENT':
      return getSummaryContent(message.fileName, message.fileId);
    case 'WINDOW_GET_CURRENT_ID':
      return sender.tab?.windowId ?? null;
  }
}

chrome.runtime.onInstalled.addListener(() => {
  void enableSidePanelOnActionClick();
  void initRequiredFolders();
  void initTabTracking();
  void setupContextMenus();
  void injectContentScriptToOpenTabs();
  chrome.alarms.create(AUTOCLOSE_ALARM, { periodInMinutes: 1 });
  chrome.alarms.create(DAILY_BACKUP_ALARM, { periodInMinutes: 1440 });
});

chrome.runtime.onStartup.addListener(() => {
  void enableSidePanelOnActionClick();
  void initRequiredFolders();
  void initTabTracking();
  void setupContextMenus();
  void clearAllOverlayStates();
  chrome.alarms.create(AUTOCLOSE_ALARM, { periodInMinutes: 1 });
  chrome.alarms.create(DAILY_BACKUP_ALARM, { periodInMinutes: 1440 });
});

void enableSidePanelOnActionClick();

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === AUTOCLOSE_ALARM) {
    void runAutoCloseCheck();
    void processPendingOllamaQueue();
    void checkAndRunAutoSummary();
  } else if (alarm.name === DAILY_BACKUP_ALARM) {
    void (async () => {
      const state = await getDriveState();
      if (state.connected) {
        await createBookmarkBackup().catch((err) =>
          console.warn('[Tabby] 日次バックアップ失敗:', err),
        );
      }
    })();
  }
});

chrome.contextMenus?.onClicked.addListener((info, tab) => {
  void handleContextMenuClick(info, tab);
});

chrome.bookmarks.onCreated.addListener(bumpBookmarksRevision);
chrome.bookmarks.onRemoved.addListener(bumpBookmarksRevision);
chrome.bookmarks.onChanged.addListener(bumpBookmarksRevision);
chrome.bookmarks.onMoved.addListener(bumpBookmarksRevision);

chrome.tabs.onCreated.addListener((tab) => {
  if (tab.id !== undefined) {
    void recordTabOpened(tab.id);
  }
  bumpTabsRevision();
});

chrome.tabs.onActivated.addListener((activeInfo) => {
  void recordTabActivated(activeInfo.tabId);
  void chrome.tabs
    .get(activeInfo.tabId)
    .then((tab) => recordPageVisit(tab.url, tab.title))
    .catch(() => {});
  bumpTabsRevision();
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void removeTabTracking(tabId);
  bumpTabsRevision();
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.url) {
    void recordPageVisit(tab.url, tab.title);
  }
  if (
    changeInfo.title !== undefined ||
    changeInfo.url !== undefined ||
    changeInfo.pinned !== undefined ||
    changeInfo.audible !== undefined ||
    changeInfo.favIconUrl !== undefined
  ) {
    bumpTabsRevision();
  }
});

chrome.windows.onRemoved.addListener((windowId) => {
  void removeWindowAutoClose(windowId);
  void removeOverlayStateForWindow(windowId);
  bumpTabsRevision();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return;
  const configChange = changes[STORAGE_KEYS.CONFIG];
  if (configChange?.newValue?.pcName !== configChange?.oldValue?.pcName) {
    void setupContextMenus(configChange.newValue?.pcName);
    void initRequiredFolders();
    bumpTabsRevision();
  } else if (
    configChange?.newValue?.favoritesFolderId !== configChange?.oldValue?.favoritesFolderId
  ) {
    void initRequiredFolders();
    bumpTabsRevision();
  }
  if ((changes[STORAGE_KEYS.CONFIG] || changes[STORAGE_KEYS.METADATA]) && !isSyncSuppressed()) {
    scheduleDebouncedSync();
  }
});

chrome.runtime.onMessage.addListener((message: TabbyMessage, sender, sendResponse) => {
  handleMessage(message, sender)
    .then((data) => {
      const res: TabbyResponse = { ok: true, data };
      sendResponse(res);
    })
    .catch((err: unknown) => {
      const res: TabbyResponse = {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
      sendResponse(res);
    });
  return true;
});
