import {
  getConfig,
  getDriveState,
  getMetadata,
  mergeConfig,
  saveConfig,
  saveDriveState,
  saveMetadata,
} from '@/services/storage';
import type {
  BackupFileDTO,
  ConfigImportOptions,
  RemoteConfigSummary,
  TabbyConfig,
  TabbyMetadata,
} from '@/types';
import {
  getRootOtherBookmarksId,
  resolveFolderIdsByPaths,
  resolveFolderPathsByIds,
} from './bookmarkManager';
import {
  acquireAccessToken,
  clearAccessToken,
  deleteDriveFile,
  downloadJson,
  ensureDriveFolder,
  findFile,
  listFiles,
  upsertJsonFile,
} from './driveClient';

interface TabbyDriveFolders {
  rootId: string;
  configsId: string;
  summariesId: string;
  backupsId: string;
}

let suppressSyncUntil = 0;
let syncDebounceTimer: ReturnType<typeof setTimeout> | null = null;

export function isSyncSuppressed(): boolean {
  return Date.now() < suppressSyncUntil;
}

/**
 * マイドライブ直下に Tabby/ フォルダ階層を確保する。
 */
export async function ensureTabbyDriveFolders(token: string): Promise<TabbyDriveFolders> {
  const rootId = await ensureDriveFolder(token, 'Tabby');
  const [configsId, summariesId, backupsId] = await Promise.all([
    ensureDriveFolder(token, 'configs', rootId),
    ensureDriveFolder(token, 'summaries', rootId),
    ensureDriveFolder(token, 'backups', rootId),
  ]);
  return { rootId, configsId, summariesId, backupsId };
}

/**
 * metadata.json の競合マージ（URL 単位で新しい updatedAt を優先）。
 */
export function mergeMetadata(local: TabbyMetadata, remote: TabbyMetadata): TabbyMetadata {
  const mergedRules: Record<string, string> = {
    ...(remote.folderRules ?? {}),
    ...(local.folderRules ?? {}),
  };

  const mergedBookmarks: TabbyMetadata['bookmarks'] = {};
  const allUrls = new Set([
    ...Object.keys(remote.bookmarks ?? {}),
    ...Object.keys(local.bookmarks ?? {}),
  ]);

  for (const url of allUrls) {
    const l = local.bookmarks?.[url];
    const r = remote.bookmarks?.[url];
    if (l && !r) {
      mergedBookmarks[url] = l;
    } else if (!l && r) {
      mergedBookmarks[url] = r;
    } else if (l && r) {
      const lTime = Date.parse(l.updatedAt || '') || 0;
      const rTime = Date.parse(r.updatedAt || '') || 0;
      mergedBookmarks[url] = lTime >= rTime ? l : r;
    }
  }

  return {
    version: Math.max(local.version || 1, remote.version || 1),
    updatedAt: new Date().toISOString(),
    folderRules: mergedRules,
    bookmarks: mergedBookmarks,
  };
}

function sanitizePcName(pcName: string): string {
  const cleaned = pcName.trim().replace(/[\\/:*?"<>|]/g, '_');
  return cleaned || 'MainPC';
}

async function enrichConfigWithFolderPaths(config: TabbyConfig): Promise<TabbyConfig> {
  const idsToResolve: string[] = [];
  if (config.favoritesFolderId) {
    idsToResolve.push(config.favoritesFolderId);
  }
  for (const id of config.healthCheckExcludedFolderIds) {
    if (id) idsToResolve.push(id);
  }

  const pathMap = await resolveFolderPathsByIds(idsToResolve);
  const favoritesFolderPath = config.favoritesFolderId
    ? (pathMap[config.favoritesFolderId] ?? config.favoritesFolderPath ?? '')
    : '';
  const healthCheckExcludedFolderPaths = config.healthCheckExcludedFolderIds
    .map((id) => pathMap[id])
    .filter((p): p is string => Boolean(p));

  return {
    ...config,
    favoritesFolderPath,
    healthCheckExcludedFolderPaths:
      healthCheckExcludedFolderPaths.length > 0
        ? healthCheckExcludedFolderPaths
        : config.healthCheckExcludedFolderPaths,
  };
}

async function reconcileConfigFolderIds(config: TabbyConfig): Promise<TabbyConfig> {
  const pathsToResolve: string[] = [];
  if (config.favoritesFolderPath) {
    pathsToResolve.push(config.favoritesFolderPath);
  }
  for (const p of config.healthCheckExcludedFolderPaths) {
    if (p) pathsToResolve.push(p);
  }

  const existingIds = await resolveFolderPathsByIds([
    ...(config.favoritesFolderId ? [config.favoritesFolderId] : []),
    ...config.healthCheckExcludedFolderIds,
  ]);
  const pathToId = await resolveFolderIdsByPaths(pathsToResolve);

  const favoritesFolderId =
    config.favoritesFolderId && existingIds[config.favoritesFolderId]
      ? config.favoritesFolderId
      : config.favoritesFolderPath
        ? (pathToId[config.favoritesFolderPath] ?? '')
        : '';

  const resolvedExcludedIds = new Set<string>();
  for (const id of config.healthCheckExcludedFolderIds) {
    if (existingIds[id]) resolvedExcludedIds.add(id);
  }
  for (const path of config.healthCheckExcludedFolderPaths) {
    const resolvedId = pathToId[path];
    if (resolvedId) resolvedExcludedIds.add(resolvedId);
  }

  return {
    ...config,
    favoritesFolderId,
    healthCheckExcludedFolderIds: Array.from(resolvedExcludedIds),
  };
}

async function uploadCurrentConfig(token: string, configsId: string): Promise<void> {
  const raw = await getConfig();
  const config = await enrichConfigWithFolderPaths(raw);
  const fileName = `config_${sanitizePcName(config.pcName)}.json`;
  const existing = await findFile(
    token,
    `'${configsId}' in parents and name = '${fileName.replace(/'/g, "\\'")}' and trashed = false`,
  );
  await upsertJsonFile(token, configsId, fileName, config, existing?.id);
}

async function syncMetadataWithDrive(token: string, rootId: string): Promise<void> {
  const localMeta = await getMetadata();
  const existing = await findFile(
    token,
    `'${rootId}' in parents and name = 'metadata.json' and trashed = false`,
  );

  let merged = localMeta;
  if (existing) {
    const remoteMeta = await downloadJson<TabbyMetadata>(token, existing.id);
    merged = mergeMetadata(localMeta, remoteMeta);
    suppressSyncUntil = Date.now() + 2000;
    await saveMetadata(merged);
  }

  await upsertJsonFile(token, rootId, 'metadata.json', merged, existing?.id);
}

/**
 * 設定とメタデータの完全同期を実行する。
 */
export async function runFullSync(interactive = false): Promise<void> {
  await saveDriveState({ status: 'syncing', error: null });
  try {
    const token = await acquireAccessToken(interactive);
    const folders = await ensureTabbyDriveFolders(token);
    await Promise.all([
      uploadCurrentConfig(token, folders.configsId),
      syncMetadataWithDrive(token, folders.rootId),
    ]);
    await saveDriveState({
      connected: true,
      status: 'synced',
      lastSyncedAt: new Date().toISOString(),
      error: null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await saveDriveState({ status: 'offline', error: message });
    throw err;
  }
}

/**
 * デバウンス付きバックグラウンド同期をスケジュールする。
 */
export function scheduleDebouncedSync(): void {
  if (isSyncSuppressed()) return;
  if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
  syncDebounceTimer = setTimeout(() => {
    void (async () => {
      const state = await getDriveState();
      if (!state.connected) return;
      try {
        await runFullSync(false);
      } catch (err) {
        console.warn('[Tabby] バックグラウンド同期エラー:', err);
      }
    })();
  }, 3000);
}

async function listRemoteConfigsInternal(
  token: string,
  configsId: string,
): Promise<RemoteConfigSummary[]> {
  const files = await listFiles(
    token,
    `'${configsId}' in parents and name contains 'config_' and trashed = false`,
    'modifiedTime desc',
  );
  return files
    .filter((f) => f.name.startsWith('config_') && f.name.endsWith('.json'))
    .map((f) => ({
      fileId: f.id,
      fileName: f.name,
      pcName: f.name.replace(/^config_/, '').replace(/\.json$/, ''),
      modifiedTime: f.modifiedTime ?? '',
    }));
}

/**
 * 初回接続＆既存PC設定のスキャンを行う。
 */
export async function connectAndScanConfigs(
  oauthClientId?: string,
): Promise<RemoteConfigSummary[]> {
  if (oauthClientId !== undefined) {
    await saveDriveState({ oauthClientId: oauthClientId.trim() });
  }

  await saveDriveState({ status: 'syncing', error: null });
  try {
    const token = await acquireAccessToken(true, oauthClientId);
    const folders = await ensureTabbyDriveFolders(token);
    const configs = await listRemoteConfigsInternal(token, folders.configsId);

    if (configs.length > 0) {
      await saveDriveState({
        connected: true,
        status: 'synced',
        wizardPending: true,
        error: null,
      });
    } else {
      await saveDriveState({
        connected: true,
        wizardPending: false,
      });
      await runFullSync(false);
    }

    return configs;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await saveDriveState({ connected: false, status: 'offline', error: message });
    throw err;
  }
}

export async function disconnectDrive(): Promise<void> {
  await clearAccessToken();
  await saveDriveState({
    connected: false,
    status: 'offline',
    wizardPending: false,
    error: null,
  });
}

export async function listRemoteConfigs(): Promise<RemoteConfigSummary[]> {
  const token = await acquireAccessToken(false);
  const folders = await ensureTabbyDriveFolders(token);
  return listRemoteConfigsInternal(token, folders.configsId);
}

/**
 * 他PCの設定を丸ごと復元または一部インポートする。
 */
export async function importRemoteConfig(
  fileId: string,
  options: ConfigImportOptions,
): Promise<void> {
  const token = await acquireAccessToken(false);
  const remote = await downloadJson<Partial<TabbyConfig>>(token, fileId);
  const current = await getConfig();

  let next: TabbyConfig;
  if (options.fullRestore) {
    next = await reconcileConfigFolderIds(mergeConfig(remote));
  } else {
    const merged = mergeConfig({
      ...current,
      ...(options.includeTheme && remote.theme ? { theme: remote.theme } : {}),
      ...(options.includeTheme && remote.tabBarStyle ? { tabBarStyle: remote.tabBarStyle } : {}),
      ...(options.includeTheme && remote.uiPattern ? { uiPattern: remote.uiPattern } : {}),
      ...(options.includeNotch && remote.notch ? { notch: remote.notch } : {}),
      ...(options.includeTabAutoClose && remote.tabAutoClose
        ? { tabAutoClose: remote.tabAutoClose }
        : {}),
      ...(options.includeOllama && remote.ollama ? { ollama: remote.ollama } : {}),
      ...(options.includePrompts && remote.prompts ? { prompts: remote.prompts } : {}),
      ...(options.includeBasic
        ? {
            favoritesFolderId: remote.favoritesFolderId ?? current.favoritesFolderId,
            favoritesFolderPath: remote.favoritesFolderPath ?? current.favoritesFolderPath,
            unreadReminderDays: remote.unreadReminderDays ?? current.unreadReminderDays,
            dailySummaryTime: remote.dailySummaryTime ?? current.dailySummaryTime,
          }
        : {}),
      ...(options.includeHealthCheck
        ? {
            allowFullBookmarkCheck:
              remote.allowFullBookmarkCheck ?? current.allowFullBookmarkCheck,
            healthCheckExcludedFolderIds:
              remote.healthCheckExcludedFolderIds ?? current.healthCheckExcludedFolderIds,
            healthCheckExcludedFolderPaths:
              remote.healthCheckExcludedFolderPaths ?? current.healthCheckExcludedFolderPaths,
          }
        : {}),
    });
    next = await reconcileConfigFolderIds(merged);
  }

  suppressSyncUntil = Date.now() + 2000;
  await saveConfig(next);
  await saveDriveState({ wizardPending: false });
  await runFullSync(false);
}

export async function dismissWizard(): Promise<void> {
  await saveDriveState({ wizardPending: false });
  await runFullSync(false);
}

/**
 * 5世代スナップショット一覧を取得する。
 */
export async function listBookmarkBackups(): Promise<BackupFileDTO[]> {
  const token = await acquireAccessToken(false);
  const folders = await ensureTabbyDriveFolders(token);
  const files = await listFiles(
    token,
    `'${folders.backupsId}' in parents and name contains 'bookmarks_' and trashed = false`,
    'createdTime desc',
  );
  return files.map((f) => ({
    fileId: f.id,
    fileName: f.name,
    createdTime: f.createdTime ?? f.modifiedTime ?? '',
    size: f.size,
  }));
}

function formatBackupFileName(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const ymd = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const hm = `${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `bookmarks_${ymd}_${hm}.json`;
}

/**
 * ブックマークツリーの世代バックアップを作成し、直近5世代のみ保持する。
 */
export async function createBookmarkBackup(): Promise<BackupFileDTO> {
  const token = await acquireAccessToken(false);
  const folders = await ensureTabbyDriveFolders(token);
  const tree = await chrome.bookmarks.getTree();
  const fileName = formatBackupFileName();

  const created = await upsertJsonFile(token, folders.backupsId, fileName, tree);

  const allBackups = await listFiles(
    token,
    `'${folders.backupsId}' in parents and name contains 'bookmarks_' and trashed = false`,
    'createdTime desc',
  );
  if (allBackups.length > 5) {
    for (const oldFile of allBackups.slice(5)) {
      await deleteDriveFile(token, oldFile.id);
    }
  }

  return {
    fileId: created.id,
    fileName: created.name,
    createdTime: created.createdTime ?? new Date().toISOString(),
    size: created.size,
  };
}

async function restoreNodesRecursively(
  parentId: string,
  nodes: chrome.bookmarks.BookmarkTreeNode[],
): Promise<void> {
  for (const node of nodes) {
    if (node.url) {
      await chrome.bookmarks.create({
        parentId,
        title: node.title || node.url,
        url: node.url,
      });
    } else {
      const folder = await chrome.bookmarks.create({
        parentId,
        title: node.title || 'フォルダ',
      });
      if (node.children?.length) {
        await restoreNodesRecursively(folder.id, node.children);
      }
    }
  }
}

/**
 * バックアップ JSON を「その他のブックマーク > 復元_<日時>」配下へ安全に復元する。
 */
export async function restoreBookmarkBackup(fileId: string, fileName: string): Promise<void> {
  const token = await acquireAccessToken(false);
  const tree = await downloadJson<chrome.bookmarks.BookmarkTreeNode[]>(token, fileId);
  const rootChildren = tree[0]?.children ?? [];
  const otherId = await getRootOtherBookmarksId();
  const restoreFolder = await chrome.bookmarks.create({
    parentId: otherId,
    title: `復元_${fileName.replace(/\.json$/, '')}`,
  });

  await restoreNodesRecursively(restoreFolder.id, rootChildren);
}
