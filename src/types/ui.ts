/** メインタブ識別子 */
export type MainTabId = 'bookmarks' | 'tabs' | 'dump' | 'summary';

/** Ollama 接続ステータス */
export type OllamaStatus = 'connected' | 'disconnected' | 'queued';

/** Google Drive 同期ステータス */
export type DriveSyncStatus = 'synced' | 'syncing' | 'offline';

/** フッターおよびバッジ表示用のアプリ状態 */
export interface AppStatus {
  ollamaStatus: OllamaStatus;
  ollamaQueueCount: number;
  driveSyncStatus: DriveSyncStatus;
  dumpPendingCount: number;
}
