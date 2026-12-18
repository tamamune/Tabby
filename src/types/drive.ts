import type { DriveSyncStatus } from './ui';

/** Google Drive 同期状態 */
export interface DriveSyncState {
  connected: boolean;
  status: DriveSyncStatus;
  lastSyncedAt: string | null;
  error: string | null;
  oauthClientId: string;
  wizardPending: boolean;
}

/** Drive 上の PC 別設定ファイル概要 */
export interface RemoteConfigSummary {
  fileId: string;
  fileName: string;
  pcName: string;
  modifiedTime: string;
}

/** 他PC設定インポート時の選択オプション */
export interface ConfigImportOptions {
  fullRestore: boolean;
  includeTheme: boolean;
  includeNotch: boolean;
  includeTabAutoClose: boolean;
  includeOllama: boolean;
  includePrompts: boolean;
  includeBasic?: boolean;
  includeHealthCheck?: boolean;
}

/** Drive 上の世代バックアップファイル情報 */
export interface BackupFileDTO {
  fileId: string;
  fileName: string;
  createdTime: string;
  size?: string;
}
