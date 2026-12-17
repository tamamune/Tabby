/** 当日の閲覧履歴エントリ */
export interface DailyHistoryEntry {
  url: string;
  title: string;
  visitCount: number;
  lastVisitedAt: string;
  totalStaySec: number;
}

/** chrome.storage.local に保存する当日履歴ストア */
export interface DailyHistoryStore {
  date: string;
  entries: Record<string, DailyHistoryEntry>;
}

/** 振り返り一覧用の日次まとめファイル情報 */
export interface SummaryFileItem {
  fileName: string;
  date: string;
  pcName: string;
  source: 'drive' | 'local';
  fileId?: string;
  modifiedTime?: string;
}
