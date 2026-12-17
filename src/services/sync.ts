import type { TabbyConfig } from '@/types';

/**
 * Google Drive 同期サービスのインターフェース（Phase 3 で本格実装）。
 * 変更時にデバウンス処理を経てバックグラウンドで同期する想定。
 */
export interface SyncService {
  scheduleConfigSync(config: TabbyConfig): void;
}

class StubSyncService implements SyncService {
  scheduleConfigSync(_config: TabbyConfig): void {
    // Phase 3 で Google Drive へのデバウンスアップロードを実装する
  }
}

export const syncService: SyncService = new StubSyncService();
