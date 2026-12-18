import type { OllamaStatus } from './ui';

/** Ollama 実行時ステータス */
export interface OllamaRuntimeState {
  status: OllamaStatus;
  availableModels: string[];
  queueCount: number;
  lastCheckedAt: string | null;
  lastError: string | null;
}

/** Ollama 未起動時の待機キュー項目 */
export interface DumpQueueItem {
  bookmarkId: string;
  title: string;
  url: string;
  enqueuedAt: string;
}

/** AI による Dump 分類提案 */
export interface DumpProposal {
  bookmarkId: string;
  originalTitle: string;
  url: string;
  suggestedTitle: string;
  folderPath: string;
  isNewFolder: boolean;
  tags: string[];
  summary: string;
  analyzedAt: string;
}

/** Dump 解析のフェーズ */
export type DumpAnalysisPhase =
  | 'idle'
  | 'connecting'
  | 'fetching'
  | 'thinking'
  | 'saving'
  | 'done'
  | 'error';

/** Dump 解析のリアルタイム進捗 */
export interface DumpAnalysisProgress {
  running: boolean;
  phase: DumpAnalysisPhase;
  total: number;
  currentIndex: number;
  currentBookmarkId: string | null;
  currentTitle: string;
  currentUrl: string;
  model: string;
  detail: string;
  snippetPreview: string;
  streamText: string;
  updatedAt: string;
}

/** 1ステップ元に戻す（Undo）用スナップショット */
export interface UndoSnapshot {
  createdAt: string;
  movedItems: {
    bookmarkId: string;
    originalParentId: string;
    originalTitle: string;
  }[];
  createdFolderIds: string[];
}

/** URL ヘルスチェック異常項目 */
export interface HealthCheckIssue {
  bookmarkId: string;
  title: string;
  url: string;
  healthStatus: 'broken' | 'redirect';
  redirectUrl: string | null;
  statusCode?: number;
}

/** 重複 URL グループ */
export interface DuplicateGroup {
  normalizedUrl: string;
  items: {
    bookmarkId: string;
    title: string;
    url: string;
    folderPath: string;
  }[];
}
