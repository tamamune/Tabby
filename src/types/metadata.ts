/** URL ヘルスチェック状態（Phase 4 で使用） */
export type HealthStatus = 'ok' | 'broken' | 'redirect' | 'unknown';

/** ブックマーク拡張メタデータ（SPEC.md 5.3 準拠） */
export interface BookmarkMetadata {
  summary: string;
  tags: string[];
  lastVisitedAt: string;
  healthStatus: HealthStatus;
  redirectUrl: string | null;
  checkedAt: string;
  updatedAt: string;
}

/** 全PC共通のブックマーク拡張データ（metadata.json 準拠） */
export interface TabbyMetadata {
  version: number;
  updatedAt: string;
  folderRules: Record<string, string>;
  bookmarks: Record<string, BookmarkMetadata>;
}
