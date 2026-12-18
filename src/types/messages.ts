import type {
  BackupFileDTO,
  ConfigImportOptions,
  RemoteConfigSummary,
} from './drive';
import type { DumpProposal, HealthCheckIssue, OllamaRuntimeState } from './ollama';
import type { DailyHistoryEntry, SummaryFileItem } from './summary';

/** Background 経由でやり取りするブックマークノード DTO */
export interface BookmarkNodeDTO {
  id: string;
  parentId?: string;
  title: string;
  url?: string;
  dateAdded?: number;
  children?: BookmarkNodeDTO[];
  /** ルート配下からのフォルダパス（例: 開発/AI） */
  folderPath?: string;
}

/** Background 経由でやり取りするタブ情報 DTO */
export interface TabInfoDTO {
  id: number;
  windowId: number;
  title: string;
  url: string;
  favIconUrl?: string;
  active: boolean;
  pinned: boolean;
  audible: boolean;
  openedAt: number;
  lastActiveAt: number;
}

/** ウィンドウ単位のタブグループ DTO */
export interface WindowGroupDTO {
  windowId: number;
  focused: boolean;
  autoCloseEnabled: boolean;
  tabs: TabInfoDTO[];
}

/** 退避済みセッション DTO */
export interface SavedSessionDTO {
  id: string;
  title: string;
  dateAdded?: number;
  tabCount: number;
  tabs: { id: string; title: string; url: string }[];
}

/** URL 追加結果 */
export interface AddBookmarkResult {
  node: BookmarkNodeDTO;
  duplicated: boolean;
}

/** セッション退避結果 */
export interface SaveSessionResult {
  sessionFolderId: string;
  title: string;
  savedCount: number;
}

/** Background RPC メッセージ定義 */
export type TabbyMessage =
  | { type: 'BOOKMARKS_GET_TREE' }
  | { type: 'BOOKMARKS_CREATE_FOLDER'; parentId: string; title: string }
  | { type: 'BOOKMARKS_RENAME'; id: string; title: string }
  | { type: 'BOOKMARKS_MOVE'; id: string; parentId: string }
  | { type: 'BOOKMARKS_REMOVE'; id: string; isFolder: boolean }
  | { type: 'BOOKMARKS_ADD_URL'; parentId: string; title: string; url: string }
  | { type: 'BOOKMARKS_SEND_TO_DUMP'; title: string; url: string }
  | { type: 'BOOKMARKS_SEND_TO_FAVORITES'; title: string; url: string }
  | { type: 'TABS_GET_WINDOWS' }
  | { type: 'TABS_FOCUS'; tabId: number; windowId: number }
  | { type: 'TABS_CLOSE'; tabId: number }
  | { type: 'TABS_TOGGLE_WINDOW_AUTOCLOSE'; windowId: number; enabled: boolean }
  | { type: 'TABS_SAVE_WINDOW_SESSION'; windowId: number; closeWindow: boolean }
  | { type: 'TABS_GET_SAVED_SESSIONS' }
  | { type: 'TABS_RESTORE_SESSION'; sessionFolderId: string }
  | { type: 'TABS_DELETE_SESSION'; sessionFolderId: string }
  | { type: 'DRIVE_CONNECT'; oauthClientId?: string }
  | { type: 'DRIVE_DISCONNECT' }
  | { type: 'DRIVE_SYNC_NOW' }
  | { type: 'DRIVE_LIST_REMOTE_CONFIGS' }
  | { type: 'DRIVE_IMPORT_REMOTE_CONFIG'; fileId: string; options: ConfigImportOptions }
  | { type: 'DRIVE_LIST_BACKUPS' }
  | { type: 'DRIVE_CREATE_BACKUP' }
  | { type: 'DRIVE_RESTORE_BACKUP'; fileId: string; fileName: string }
  | { type: 'DRIVE_DISMISS_WIZARD' }
  | { type: 'OLLAMA_TEST_CONNECTION'; endpoint?: string }
  | { type: 'DUMP_ANALYZE_ALL' }
  | { type: 'DUMP_ANALYZE_ONE'; bookmarkId: string }
  | { type: 'DUMP_APPROVE_PROPOSALS'; proposals: DumpProposal[] }
  | { type: 'DUMP_DISCARD_PROPOSAL'; bookmarkId: string }
  | { type: 'DUMP_UNDO_LAST_MOVE' }
  | { type: 'HEALTH_CHECK_SCOPE'; scope: 'dump' | 'all'; excludedFolderIds?: string[] }
  | { type: 'BOOKMARKS_UPDATE_URL'; id: string; url: string }
  | { type: 'SUMMARY_GET_TODAY_HISTORY' }
  | { type: 'SUMMARY_GENERATE_TODAY' }
  | { type: 'SUMMARY_LIST_FILES' }
  | { type: 'SUMMARY_GET_CONTENT'; fileName: string; fileId?: string }
  | { type: 'WINDOW_GET_CURRENT_ID' };

export type {
  BackupFileDTO,
  DailyHistoryEntry,
  HealthCheckIssue,
  OllamaRuntimeState,
  RemoteConfigSummary,
  SummaryFileItem,
};

/** Background RPC レスポンス */
export type TabbyResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string };
