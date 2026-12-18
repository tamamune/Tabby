import type {
  AddBookmarkResult,
  BackupFileDTO,
  BookmarkNodeDTO,
  ConfigImportOptions,
  DailyHistoryEntry,
  DumpProposal,
  HealthCheckIssue,
  OllamaRuntimeState,
  RemoteConfigSummary,
  SavedSessionDTO,
  SaveSessionResult,
  SummaryFileItem,
  TabbyMessage,
  TabbyResponse,
  WindowGroupDTO,
} from '@/types';

/**
 * Background Service Worker へ型安全にメッセージを送信する。
 */
export async function sendTabbyMessage<T>(message: TabbyMessage): Promise<T> {
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
    throw new Error('Chrome 拡張機能ランタイムが利用できません。');
  }

  const response = (await chrome.runtime.sendMessage(message)) as TabbyResponse<T> | undefined;
  if (!response) {
    throw new Error('Background からの応答がありません。');
  }
  if (!response.ok) {
    throw new Error(response.error || '不明なエラーが発生しました。');
  }
  return response.data;
}

export const fetchBookmarkTree = () =>
  sendTabbyMessage<BookmarkNodeDTO[]>({ type: 'BOOKMARKS_GET_TREE' });

export const createBookmarkFolder = (parentId: string, title: string) =>
  sendTabbyMessage<BookmarkNodeDTO>({ type: 'BOOKMARKS_CREATE_FOLDER', parentId, title });

export const renameBookmark = (id: string, title: string) =>
  sendTabbyMessage<BookmarkNodeDTO>({ type: 'BOOKMARKS_RENAME', id, title });

export const moveBookmark = (id: string, parentId: string) =>
  sendTabbyMessage<BookmarkNodeDTO>({ type: 'BOOKMARKS_MOVE', id, parentId });

export const removeBookmark = (id: string, isFolder: boolean) =>
  sendTabbyMessage<void>({ type: 'BOOKMARKS_REMOVE', id, isFolder });

export const sendUrlToDump = (title: string, url: string) =>
  sendTabbyMessage<AddBookmarkResult>({ type: 'BOOKMARKS_SEND_TO_DUMP', title, url });

export const sendUrlToFavorites = (title: string, url: string) =>
  sendTabbyMessage<AddBookmarkResult>({ type: 'BOOKMARKS_SEND_TO_FAVORITES', title, url });

export const fetchWindowGroups = () =>
  sendTabbyMessage<WindowGroupDTO[]>({ type: 'TABS_GET_WINDOWS' });

export const focusTab = (tabId: number, windowId: number) =>
  sendTabbyMessage<void>({ type: 'TABS_FOCUS', tabId, windowId });

export const closeTab = (tabId: number) =>
  sendTabbyMessage<void>({ type: 'TABS_CLOSE', tabId });

export const toggleWindowAutoClose = (windowId: number, enabled: boolean) =>
  sendTabbyMessage<void>({ type: 'TABS_TOGGLE_WINDOW_AUTOCLOSE', windowId, enabled });

export const saveWindowSession = (windowId: number, closeWindow: boolean) =>
  sendTabbyMessage<SaveSessionResult>({ type: 'TABS_SAVE_WINDOW_SESSION', windowId, closeWindow });

export const fetchSavedSessions = () =>
  sendTabbyMessage<SavedSessionDTO[]>({ type: 'TABS_GET_SAVED_SESSIONS' });

export const restoreSession = (sessionFolderId: string) =>
  sendTabbyMessage<void>({ type: 'TABS_RESTORE_SESSION', sessionFolderId });

export const deleteSession = (sessionFolderId: string) =>
  sendTabbyMessage<void>({ type: 'TABS_DELETE_SESSION', sessionFolderId });

export const connectDrive = (oauthClientId?: string) =>
  sendTabbyMessage<RemoteConfigSummary[]>({ type: 'DRIVE_CONNECT', oauthClientId });

export const disconnectDrive = () =>
  sendTabbyMessage<void>({ type: 'DRIVE_DISCONNECT' });

export const syncDriveNow = () =>
  sendTabbyMessage<void>({ type: 'DRIVE_SYNC_NOW' });

export const listRemoteConfigs = () =>
  sendTabbyMessage<RemoteConfigSummary[]>({ type: 'DRIVE_LIST_REMOTE_CONFIGS' });

export const importRemoteConfig = (fileId: string, options: ConfigImportOptions) =>
  sendTabbyMessage<void>({ type: 'DRIVE_IMPORT_REMOTE_CONFIG', fileId, options });

export const listDriveBackups = () =>
  sendTabbyMessage<BackupFileDTO[]>({ type: 'DRIVE_LIST_BACKUPS' });

export const createDriveBackup = () =>
  sendTabbyMessage<BackupFileDTO>({ type: 'DRIVE_CREATE_BACKUP' });

export const restoreDriveBackup = (fileId: string, fileName: string) =>
  sendTabbyMessage<void>({ type: 'DRIVE_RESTORE_BACKUP', fileId, fileName });

export const dismissDriveWizard = () =>
  sendTabbyMessage<void>({ type: 'DRIVE_DISMISS_WIZARD' });

export const testOllamaConnection = (endpoint?: string) =>
  sendTabbyMessage<OllamaRuntimeState>({ type: 'OLLAMA_TEST_CONNECTION', endpoint });

export const analyzeDumpAll = () =>
  sendTabbyMessage<{ queued: boolean; analyzedCount: number }>({ type: 'DUMP_ANALYZE_ALL' });

export const analyzeDumpOne = (bookmarkId: string) =>
  sendTabbyMessage<{ queued: boolean; analyzedCount: number }>({
    type: 'DUMP_ANALYZE_ONE',
    bookmarkId,
  });

export const approveDumpProposals = (proposals: DumpProposal[]) =>
  sendTabbyMessage<void>({ type: 'DUMP_APPROVE_PROPOSALS', proposals });

export const discardDumpProposal = (bookmarkId: string) =>
  sendTabbyMessage<void>({ type: 'DUMP_DISCARD_PROPOSAL', bookmarkId });

export const undoLastDumpMove = () =>
  sendTabbyMessage<void>({ type: 'DUMP_UNDO_LAST_MOVE' });

export const runHealthCheck = (scope: 'dump' | 'all', excludedFolderIds?: string[]) =>
  sendTabbyMessage<HealthCheckIssue[]>({
    type: 'HEALTH_CHECK_SCOPE',
    scope,
    excludedFolderIds,
  });

export const updateBookmarkUrl = (id: string, url: string) =>
  sendTabbyMessage<void>({ type: 'BOOKMARKS_UPDATE_URL', id, url });

export const fetchTodayHistory = () =>
  sendTabbyMessage<DailyHistoryEntry[]>({ type: 'SUMMARY_GET_TODAY_HISTORY' });

export const generateTodaySummary = () =>
  sendTabbyMessage<{ fileName: string; markdown: string; appended: boolean }>({
    type: 'SUMMARY_GENERATE_TODAY',
  });

export const listSummaryFiles = () =>
  sendTabbyMessage<SummaryFileItem[]>({ type: 'SUMMARY_LIST_FILES' });

export const fetchSummaryContent = (fileName: string, fileId?: string) =>
  sendTabbyMessage<string>({ type: 'SUMMARY_GET_CONTENT', fileName, fileId });

export const fetchCurrentWindowId = () =>
  sendTabbyMessage<number | null>({ type: 'WINDOW_GET_CURRENT_ID' });
