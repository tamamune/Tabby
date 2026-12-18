import {
  DEFAULT_TABBY_CONFIG,
  type BookmarkMetadata,
  type DailyHistoryStore,
  type DriveSyncState,
  type DumpAnalysisProgress,
  type DumpProposal,
  type DumpQueueItem,
  type MainTabId,
  type NotchConfig,
  type OllamaRuntimeState,
  type TabbyConfig,
  type TabbyMetadata,
  type UndoSnapshot,
} from '@/types';
import { normalizeUrl } from '@/utils/url';
import { syncService } from './sync';

export const STORAGE_KEYS = {
  CONFIG: 'tabby_config',
  METADATA: 'tabby_metadata',
  TAB_TRACKING: 'tabby_tab_tracking',
  WINDOW_AUTOCLOSE: 'tabby_window_autoclose',
  BOOKMARKS_REV: 'tabby_bookmarks_rev',
  TABS_REV: 'tabby_tabs_rev',
  DRIVE_STATE: 'tabby_drive_state',
  DRIVE_TOKEN: 'tabby_drive_token',
  OLLAMA_STATE: 'tabby_ollama_state',
  OLLAMA_QUEUE: 'tabby_ollama_queue',
  DUMP_PROPOSALS: 'tabby_dump_proposals',
  DUMP_ANALYSIS_PROGRESS: 'tabby_dump_analysis_progress',
  UNDO_SNAPSHOT: 'tabby_undo_snapshot',
  DAILY_HISTORY: 'tabby_daily_history',
  LOCAL_SUMMARIES: 'tabby_local_summaries',
  LAST_AUTO_SUMMARY_DATE: 'tabby_last_auto_summary_date',
  OVERLAY_STATE: 'tabby_overlay_state',
} as const;

const hasChromeStorage = (): boolean =>
  typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);

/**
 * 保存済み設定と既定値を安全にマージする。
 */
export function mergeConfig(raw?: Partial<TabbyConfig> | null): TabbyConfig {
  if (!raw) {
    return {
      ...DEFAULT_TABBY_CONFIG,
      notch: { ...DEFAULT_TABBY_CONFIG.notch },
      tabAutoClose: { ...DEFAULT_TABBY_CONFIG.tabAutoClose },
      ollama: { ...DEFAULT_TABBY_CONFIG.ollama },
      prompts: { ...DEFAULT_TABBY_CONFIG.prompts },
    };
  }

  return {
    ...DEFAULT_TABBY_CONFIG,
    ...raw,
    healthCheckExcludedFolderIds: Array.isArray(raw.healthCheckExcludedFolderIds)
      ? raw.healthCheckExcludedFolderIds
      : [...DEFAULT_TABBY_CONFIG.healthCheckExcludedFolderIds],
    healthCheckExcludedFolderPaths: Array.isArray(raw.healthCheckExcludedFolderPaths)
      ? raw.healthCheckExcludedFolderPaths
      : [...DEFAULT_TABBY_CONFIG.healthCheckExcludedFolderPaths],
    notch: {
      ...DEFAULT_TABBY_CONFIG.notch,
      ...(raw.notch ?? {}),
    },
    tabAutoClose: {
      ...DEFAULT_TABBY_CONFIG.tabAutoClose,
      ...(raw.tabAutoClose ?? {}),
      whitelistDomains: Array.isArray(raw.tabAutoClose?.whitelistDomains)
        ? raw.tabAutoClose.whitelistDomains
        : [...DEFAULT_TABBY_CONFIG.tabAutoClose.whitelistDomains],
    },
    ollama: {
      ...DEFAULT_TABBY_CONFIG.ollama,
      ...(raw.ollama ?? {}),
    },
    prompts: {
      ...DEFAULT_TABBY_CONFIG.prompts,
      ...(raw.prompts ?? {}),
    },
  };
}

/**
 * 設定を chrome.storage.local から取得する。
 */
export async function getConfig(): Promise<TabbyConfig> {
  if (hasChromeStorage()) {
    const result = await chrome.storage.local.get(STORAGE_KEYS.CONFIG);
    return mergeConfig(result[STORAGE_KEYS.CONFIG] as Partial<TabbyConfig> | undefined);
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CONFIG);
    return mergeConfig(raw ? (JSON.parse(raw) as Partial<TabbyConfig>) : undefined);
  } catch {
    return mergeConfig();
  }
}

/**
 * 設定を chrome.storage.local へ保存し、同期スケジュールを登録する。
 */
export async function saveConfig(config: TabbyConfig): Promise<void> {
  const next: TabbyConfig = {
    ...config,
    updatedAt: new Date().toISOString(),
  };

  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [STORAGE_KEYS.CONFIG]: next });
  } else {
    localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(next));
  }

  syncService.scheduleConfigSync(next);
}

/**
 * 現在の設定に対して部分更新または関数更新を適用して保存する。
 */
export async function updateConfig(
  updater: Partial<TabbyConfig> | ((prev: TabbyConfig) => TabbyConfig),
): Promise<TabbyConfig> {
  const current = await getConfig();
  const next =
    typeof updater === 'function'
      ? updater(current)
      : mergeConfig({ ...current, ...updater });

  await saveConfig(next);
  return next;
}

/**
 * ノッチUI設定のみを部分更新して保存する。
 */
export async function updateNotchConfig(patch: Partial<NotchConfig>): Promise<TabbyConfig> {
  return updateConfig((prev) => ({
    ...prev,
    notch: {
      ...prev.notch,
      ...patch,
    },
  }));
}

/**
 * chrome.storage.local の設定変更をリアルタイムに購読する。
 */
export function onConfigChanged(listener: (config: TabbyConfig) => void): () => void {
  if (!hasChromeStorage() || !chrome.storage.onChanged) {
    return () => {};
  }

  const handleChange = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ) => {
    if (areaName !== 'local') return;
    const change = changes[STORAGE_KEYS.CONFIG];
    if (!change) return;
    listener(mergeConfig(change.newValue as Partial<TabbyConfig> | undefined));
  };

  chrome.storage.onChanged.addListener(handleChange);
  return () => {
    chrome.storage.onChanged.removeListener(handleChange);
  };
}

export const DEFAULT_DRIVE_STATE: DriveSyncState = {
  connected: false,
  status: 'offline',
  lastSyncedAt: null,
  error: null,
  oauthClientId: '',
  wizardPending: false,
};

/**
 * Google Drive 同期状態を取得する。
 */
export async function getDriveState(): Promise<DriveSyncState> {
  if (hasChromeStorage()) {
    const result = await chrome.storage.local.get(STORAGE_KEYS.DRIVE_STATE);
    const raw = result[STORAGE_KEYS.DRIVE_STATE] as Partial<DriveSyncState> | undefined;
    return { ...DEFAULT_DRIVE_STATE, ...(raw ?? {}) };
  }
  return { ...DEFAULT_DRIVE_STATE };
}

/**
 * Google Drive 同期状態を保存する。
 */
export async function saveDriveState(patch: Partial<DriveSyncState>): Promise<DriveSyncState> {
  const current = await getDriveState();
  const next: DriveSyncState = { ...current, ...patch };
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [STORAGE_KEYS.DRIVE_STATE]: next });
  }
  return next;
}

/**
 * Google Drive 同期状態の変更を購読する。
 */
export function onDriveStateChanged(listener: (state: DriveSyncState) => void): () => void {
  if (!hasChromeStorage() || !chrome.storage.onChanged) {
    return () => {};
  }

  const handleChange = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ) => {
    if (areaName !== 'local') return;
    const change = changes[STORAGE_KEYS.DRIVE_STATE];
    if (!change?.newValue) return;
    listener({ ...DEFAULT_DRIVE_STATE, ...(change.newValue as Partial<DriveSyncState>) });
  };

  chrome.storage.onChanged.addListener(handleChange);
  return () => {
    chrome.storage.onChanged.removeListener(handleChange);
  };
}

const DEFAULT_METADATA: TabbyMetadata = {
  version: 1,
  updatedAt: new Date(0).toISOString(),
  folderRules: {},
  bookmarks: {},
};

/**
 * メタデータ（タグ・3行解説・フォルダルール等）を取得する。
 */
export async function getMetadata(): Promise<TabbyMetadata> {
  if (hasChromeStorage()) {
    const result = await chrome.storage.local.get(STORAGE_KEYS.METADATA);
    const raw = result[STORAGE_KEYS.METADATA] as Partial<TabbyMetadata> | undefined;
    if (!raw) return { ...DEFAULT_METADATA, folderRules: {}, bookmarks: {} };
    return {
      version: raw.version ?? 1,
      updatedAt: raw.updatedAt ?? DEFAULT_METADATA.updatedAt,
      folderRules: raw.folderRules ?? {},
      bookmarks: raw.bookmarks ?? {},
    };
  }
  return { ...DEFAULT_METADATA, folderRules: {}, bookmarks: {} };
}

/**
 * メタデータを保存する。
 */
export async function saveMetadata(metadata: TabbyMetadata): Promise<void> {
  const next: TabbyMetadata = {
    ...metadata,
    updatedAt: new Date().toISOString(),
  };
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [STORAGE_KEYS.METADATA]: next });
  }
}

/**
 * フォルダ分類ルールを更新する（空文字の場合は削除）。
 */
export async function updateFolderRule(folderPath: string, rule: string): Promise<TabbyMetadata> {
  const current = await getMetadata();
  const nextRules = { ...current.folderRules };
  const trimmed = rule.trim();
  if (trimmed) {
    nextRules[folderPath] = trimmed;
  } else {
    delete nextRules[folderPath];
  }
  const next: TabbyMetadata = {
    ...current,
    folderRules: nextRules,
    updatedAt: new Date().toISOString(),
  };
  await saveMetadata(next);
  return next;
}

/**
 * ブックマーク単位の拡張メタデータを更新する。
 */
export async function updateBookmarkMeta(
  rawUrl: string,
  patch: Partial<BookmarkMetadata>,
): Promise<TabbyMetadata> {
  const key = normalizeUrl(rawUrl);
  const current = await getMetadata();
  const existing: BookmarkMetadata = current.bookmarks[key] ?? {
    summary: '',
    tags: [],
    lastVisitedAt: '',
    healthStatus: 'unknown',
    redirectUrl: null,
    checkedAt: '',
    updatedAt: new Date().toISOString(),
  };

  const next: TabbyMetadata = {
    ...current,
    bookmarks: {
      ...current.bookmarks,
      [key]: {
        ...existing,
        ...patch,
        updatedAt: new Date().toISOString(),
      },
    },
    updatedAt: new Date().toISOString(),
  };
  await saveMetadata(next);
  return next;
}

/**
 * メタデータ変更をリアルタイム購読する。
 */
export function onMetadataChanged(listener: (metadata: TabbyMetadata) => void): () => void {
  if (!hasChromeStorage() || !chrome.storage.onChanged) {
    return () => {};
  }

  const handleChange = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ) => {
    if (areaName !== 'local') return;
    const change = changes[STORAGE_KEYS.METADATA];
    if (!change?.newValue) return;
    const raw = change.newValue as Partial<TabbyMetadata>;
    listener({
      version: raw.version ?? 1,
      updatedAt: raw.updatedAt ?? DEFAULT_METADATA.updatedAt,
      folderRules: raw.folderRules ?? {},
      bookmarks: raw.bookmarks ?? {},
    });
  };

  chrome.storage.onChanged.addListener(handleChange);
  return () => {
    chrome.storage.onChanged.removeListener(handleChange);
  };
}

/**
 * ブックマーク・タブのリビジョンキー変更を購読する。
 */
export function onRevisionChanged(
  key: typeof STORAGE_KEYS.BOOKMARKS_REV | typeof STORAGE_KEYS.TABS_REV,
  listener: () => void,
): () => void {
  if (!hasChromeStorage() || !chrome.storage.onChanged) {
    return () => {};
  }

  const handleChange = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ) => {
    if (areaName !== 'local') return;
    if (changes[key]) {
      listener();
    }
  };

  chrome.storage.onChanged.addListener(handleChange);
  return () => {
    chrome.storage.onChanged.removeListener(handleChange);
  };
}

export const DEFAULT_OLLAMA_STATE: OllamaRuntimeState = {
  status: 'disconnected',
  availableModels: [],
  queueCount: 0,
  lastCheckedAt: null,
  lastError: null,
};

export async function getOllamaState(): Promise<OllamaRuntimeState> {
  if (!hasChromeStorage()) return { ...DEFAULT_OLLAMA_STATE };
  const res = await chrome.storage.local.get(STORAGE_KEYS.OLLAMA_STATE);
  const raw = res[STORAGE_KEYS.OLLAMA_STATE] as Partial<OllamaRuntimeState> | undefined;
  return { ...DEFAULT_OLLAMA_STATE, ...(raw ?? {}) };
}

export async function saveOllamaState(
  patch: Partial<OllamaRuntimeState>,
): Promise<OllamaRuntimeState> {
  const current = await getOllamaState();
  const next: OllamaRuntimeState = { ...current, ...patch };
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [STORAGE_KEYS.OLLAMA_STATE]: next });
  }
  return next;
}

export function onOllamaStateChanged(
  listener: (state: OllamaRuntimeState) => void,
): () => void {
  if (!hasChromeStorage() || !chrome.storage.onChanged) return () => {};
  const handle = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area !== 'local' || !changes[STORAGE_KEYS.OLLAMA_STATE]?.newValue) return;
    listener({
      ...DEFAULT_OLLAMA_STATE,
      ...(changes[STORAGE_KEYS.OLLAMA_STATE].newValue as Partial<OllamaRuntimeState>),
    });
  };
  chrome.storage.onChanged.addListener(handle);
  return () => chrome.storage.onChanged.removeListener(handle);
}

export async function getOllamaQueue(): Promise<DumpQueueItem[]> {
  if (!hasChromeStorage()) return [];
  const res = await chrome.storage.local.get(STORAGE_KEYS.OLLAMA_QUEUE);
  return (res[STORAGE_KEYS.OLLAMA_QUEUE] as DumpQueueItem[] | undefined) ?? [];
}

export async function saveOllamaQueue(queue: DumpQueueItem[]): Promise<void> {
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [STORAGE_KEYS.OLLAMA_QUEUE]: queue });
  }
  await saveOllamaState({ queueCount: queue.length });
}

export async function getDumpProposals(): Promise<DumpProposal[]> {
  if (!hasChromeStorage()) return [];
  const res = await chrome.storage.local.get(STORAGE_KEYS.DUMP_PROPOSALS);
  return (res[STORAGE_KEYS.DUMP_PROPOSALS] as DumpProposal[] | undefined) ?? [];
}

export async function saveDumpProposals(proposals: DumpProposal[]): Promise<void> {
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [STORAGE_KEYS.DUMP_PROPOSALS]: proposals });
  }
}

export function onDumpProposalsChanged(
  listener: (proposals: DumpProposal[]) => void,
): () => void {
  if (!hasChromeStorage() || !chrome.storage.onChanged) return () => {};
  const handle = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area !== 'local' || !changes[STORAGE_KEYS.DUMP_PROPOSALS]) return;
    listener((changes[STORAGE_KEYS.DUMP_PROPOSALS].newValue as DumpProposal[] | undefined) ?? []);
  };
  chrome.storage.onChanged.addListener(handle);
  return () => chrome.storage.onChanged.removeListener(handle);
}

export const DEFAULT_DUMP_ANALYSIS_PROGRESS: DumpAnalysisProgress = {
  running: false,
  phase: 'idle',
  total: 0,
  currentIndex: 0,
  currentBookmarkId: null,
  currentTitle: '',
  currentUrl: '',
  model: '',
  detail: '',
  snippetPreview: '',
  streamText: '',
  updatedAt: '',
};

export async function getDumpAnalysisProgress(): Promise<DumpAnalysisProgress> {
  if (!hasChromeStorage()) return { ...DEFAULT_DUMP_ANALYSIS_PROGRESS };
  const res = await chrome.storage.local.get(STORAGE_KEYS.DUMP_ANALYSIS_PROGRESS);
  const raw = res[STORAGE_KEYS.DUMP_ANALYSIS_PROGRESS] as Partial<DumpAnalysisProgress> | undefined;
  return { ...DEFAULT_DUMP_ANALYSIS_PROGRESS, ...(raw ?? {}) };
}

export async function saveDumpAnalysisProgress(progress: DumpAnalysisProgress): Promise<void> {
  if (hasChromeStorage()) {
    await chrome.storage.local.set({
      [STORAGE_KEYS.DUMP_ANALYSIS_PROGRESS]: {
        ...progress,
        updatedAt: new Date().toISOString(),
      },
    });
  }
}

export function onDumpAnalysisProgressChanged(
  listener: (progress: DumpAnalysisProgress) => void,
): () => void {
  if (!hasChromeStorage() || !chrome.storage.onChanged) return () => {};
  const handle = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area !== 'local' || !changes[STORAGE_KEYS.DUMP_ANALYSIS_PROGRESS]) return;
    const raw = changes[STORAGE_KEYS.DUMP_ANALYSIS_PROGRESS].newValue as
      | Partial<DumpAnalysisProgress>
      | undefined;
    listener({ ...DEFAULT_DUMP_ANALYSIS_PROGRESS, ...(raw ?? {}) });
  };
  chrome.storage.onChanged.addListener(handle);
  return () => chrome.storage.onChanged.removeListener(handle);
}

export async function getUndoSnapshot(): Promise<UndoSnapshot | null> {
  if (!hasChromeStorage()) return null;
  const res = await chrome.storage.local.get(STORAGE_KEYS.UNDO_SNAPSHOT);
  return (res[STORAGE_KEYS.UNDO_SNAPSHOT] as UndoSnapshot | undefined) ?? null;
}

export async function saveUndoSnapshot(snapshot: UndoSnapshot | null): Promise<void> {
  if (!hasChromeStorage()) return;
  if (snapshot) {
    await chrome.storage.local.set({ [STORAGE_KEYS.UNDO_SNAPSHOT]: snapshot });
  } else {
    await chrome.storage.local.remove(STORAGE_KEYS.UNDO_SNAPSHOT);
  }
}

export function onUndoSnapshotChanged(
  listener: (snapshot: UndoSnapshot | null) => void,
): () => void {
  if (!hasChromeStorage() || !chrome.storage.onChanged) return () => {};
  const handle = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area !== 'local' || !changes[STORAGE_KEYS.UNDO_SNAPSHOT]) return;
    listener((changes[STORAGE_KEYS.UNDO_SNAPSHOT].newValue as UndoSnapshot | undefined) ?? null);
  };
  chrome.storage.onChanged.addListener(handle);
  return () => chrome.storage.onChanged.removeListener(handle);
}

export async function getDailyHistory(): Promise<DailyHistoryStore | null> {
  if (!hasChromeStorage()) return null;
  const res = await chrome.storage.local.get(STORAGE_KEYS.DAILY_HISTORY);
  return (res[STORAGE_KEYS.DAILY_HISTORY] as DailyHistoryStore | undefined) ?? null;
}

export async function saveDailyHistory(store: DailyHistoryStore): Promise<void> {
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [STORAGE_KEYS.DAILY_HISTORY]: store });
  }
}

export async function getLocalSummaries(): Promise<Record<string, string>> {
  if (!hasChromeStorage()) return {};
  const res = await chrome.storage.local.get(STORAGE_KEYS.LOCAL_SUMMARIES);
  return (res[STORAGE_KEYS.LOCAL_SUMMARIES] as Record<string, string> | undefined) ?? {};
}

export async function saveLocalSummary(fileName: string, markdown: string): Promise<void> {
  const current = await getLocalSummaries();
  current[fileName] = markdown;
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [STORAGE_KEYS.LOCAL_SUMMARIES]: current });
  }
}

export interface OverlayUiState {
  isOpen: boolean;
  activeTab: MainTabId;
}

export const DEFAULT_OVERLAY_STATE: OverlayUiState = {
  isOpen: false,
  activeTab: 'bookmarks',
};

export async function getOverlayStateForWindow(windowId: number): Promise<OverlayUiState> {
  if (!hasChromeStorage()) return { ...DEFAULT_OVERLAY_STATE };
  const res = await chrome.storage.local.get(STORAGE_KEYS.OVERLAY_STATE);
  const map = (res[STORAGE_KEYS.OVERLAY_STATE] as Record<string, Partial<OverlayUiState>> | undefined) ?? {};
  return { ...DEFAULT_OVERLAY_STATE, ...(map[String(windowId)] ?? {}) };
}

export async function saveOverlayStateForWindow(
  windowId: number,
  patch: Partial<OverlayUiState>,
): Promise<OverlayUiState> {
  if (!hasChromeStorage()) return { ...DEFAULT_OVERLAY_STATE, ...patch };
  const res = await chrome.storage.local.get(STORAGE_KEYS.OVERLAY_STATE);
  const map = (res[STORAGE_KEYS.OVERLAY_STATE] as Record<string, Partial<OverlayUiState>> | undefined) ?? {};
  const nextForWindow: OverlayUiState = {
    ...DEFAULT_OVERLAY_STATE,
    ...(map[String(windowId)] ?? {}),
    ...patch,
  };
  await chrome.storage.local.set({
    [STORAGE_KEYS.OVERLAY_STATE]: {
      ...map,
      [String(windowId)]: nextForWindow,
    },
  });
  return nextForWindow;
}

export async function removeOverlayStateForWindow(windowId: number): Promise<void> {
  if (!hasChromeStorage()) return;
  const res = await chrome.storage.local.get(STORAGE_KEYS.OVERLAY_STATE);
  const map = (res[STORAGE_KEYS.OVERLAY_STATE] as Record<string, OverlayUiState> | undefined) ?? {};
  if (String(windowId) in map) {
    const nextMap = { ...map };
    delete nextMap[String(windowId)];
    await chrome.storage.local.set({ [STORAGE_KEYS.OVERLAY_STATE]: nextMap });
  }
}

export async function clearAllOverlayStates(): Promise<void> {
  if (!hasChromeStorage()) return;
  await chrome.storage.local.remove(STORAGE_KEYS.OVERLAY_STATE);
}

export function onOverlayStateChangedForWindow(
  windowId: number,
  listener: (state: OverlayUiState) => void,
): () => void {
  if (!hasChromeStorage() || !chrome.storage.onChanged) return () => {};
  const key = String(windowId);
  const handle = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area !== 'local' || !changes[STORAGE_KEYS.OVERLAY_STATE]) return;
    const oldMap =
      (changes[STORAGE_KEYS.OVERLAY_STATE].oldValue as Record<string, Partial<OverlayUiState>> | undefined) ??
      {};
    const newMap =
      (changes[STORAGE_KEYS.OVERLAY_STATE].newValue as Record<string, Partial<OverlayUiState>> | undefined) ??
      {};
    const prev = { ...DEFAULT_OVERLAY_STATE, ...(oldMap[key] ?? {}) };
    const next = { ...DEFAULT_OVERLAY_STATE, ...(newMap[key] ?? {}) };
    if (prev.isOpen !== next.isOpen || prev.activeTab !== next.activeTab) {
      listener(next);
    }
  };
  chrome.storage.onChanged.addListener(handle);
  return () => chrome.storage.onChanged.removeListener(handle);
}
