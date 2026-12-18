import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Cloud,
  CloudOff,
  Download,
  HardDriveUpload,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Sun,
  X,
} from 'lucide-react';
import type {
  BackupFileDTO,
  BookmarkNodeDTO,
  DriveSyncState,
  NotchConfig,
  OllamaConfig,
  OllamaRuntimeState,
  PromptConfig,
  TabAutoCloseConfig,
  TabbyConfig,
  ThemeMode,
} from '@/types';

interface SettingsViewProps {
  config: TabbyConfig;
  bookmarkTree: BookmarkNodeDTO[];
  driveState: DriveSyncState;
  ollamaState: OllamaRuntimeState;
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeNotch: (patch: Partial<NotchConfig>) => void;
  onUpdateConfig: (patch: Partial<TabbyConfig>) => void;
  onChangeTabAutoClose: (patch: Partial<TabAutoCloseConfig>) => void;
  onChangeOllama: (patch: Partial<OllamaConfig>) => void;
  onChangePrompts: (patch: Partial<PromptConfig>) => void;
  onTestOllama: (endpoint?: string) => Promise<OllamaRuntimeState>;
  onConnectDrive: (oauthClientId?: string) => Promise<unknown>;
  onDisconnectDrive: () => Promise<void>;
  onSyncDriveNow: () => Promise<void>;
  onOpenImportWizard: () => void;
  onListBackups: () => Promise<BackupFileDTO[]>;
  onCreateBackup: () => Promise<BackupFileDTO>;
  onRestoreBackup: (fileId: string, fileName: string) => Promise<void>;
  onBack: () => void;
}

const THEME_OPTIONS: { value: ThemeMode; label: string; icon: React.ReactNode }[] = [
  { value: 'system', label: 'OS追従', icon: <Monitor className="h-3.5 w-3.5" /> },
  { value: 'light', label: 'ライト', icon: <Sun className="h-3.5 w-3.5" /> },
  { value: 'dark', label: 'ダーク', icon: <Moon className="h-3.5 w-3.5" /> },
];

function collectFolderOptions(
  nodes: BookmarkNodeDTO[],
  acc: { id: string; label: string }[] = [],
): { id: string; label: string }[] {
  for (const node of nodes) {
    if (!node.url) {
      acc.push({
        id: node.id,
        label: node.folderPath || node.title || '(無題フォルダ)',
      });
      if (node.children?.length) {
        collectFolderOptions(node.children, acc);
      }
    }
  }
  return acc;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  config,
  bookmarkTree,
  driveState,
  ollamaState,
  onChangeTheme,
  onChangeNotch,
  onUpdateConfig,
  onChangeTabAutoClose,
  onChangeOllama,
  onChangePrompts,
  onTestOllama,
  onConnectDrive,
  onDisconnectDrive,
  onSyncDriveNow,
  onOpenImportWizard,
  onListBackups,
  onCreateBackup,
  onRestoreBackup,
  onBack,
}) => {
  const { notch, theme, tabAutoClose, ollama, prompts } = config;
  const folderOptions = useMemo(() => collectFolderOptions(bookmarkTree), [bookmarkTree]);
  const hasSelectedFavoriteFolder =
    !config.favoritesFolderId ||
    folderOptions.some((folder) => folder.id === config.favoritesFolderId);
  const selectedFavoriteFolderId = hasSelectedFavoriteFolder ? config.favoritesFolderId : '';
  const [newDomain, setNewDomain] = useState('');
  const [clientIdInput, setClientIdInput] = useState(driveState.oauthClientId);
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveMsg, setDriveMsg] = useState<string | null>(null);
  const [ollamaBusy, setOllamaBusy] = useState(false);
  const [ollamaMsg, setOllamaMsg] = useState<string | null>(null);
  const [backups, setBackups] = useState<BackupFileDTO[]>([]);
  const [backupsLoading, setBackupsLoading] = useState(false);

  useEffect(() => {
    setClientIdInput(driveState.oauthClientId);
  }, [driveState.oauthClientId]);

  useEffect(() => {
    if (!driveState.connected) {
      setBackups([]);
      return;
    }
    setBackupsLoading(true);
    onListBackups()
      .then(setBackups)
      .catch(() => {})
      .finally(() => setBackupsLoading(false));
  }, [driveState.connected, onListBackups]);

  const redirectUri =
    typeof chrome !== 'undefined' && chrome.identity?.getRedirectURL
      ? chrome.identity.getRedirectURL()
      : '';

  const handleAddDomain = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newDomain.trim().toLowerCase();
    if (!trimmed) return;
    if (!tabAutoClose.whitelistDomains.includes(trimmed)) {
      onChangeTabAutoClose({
        whitelistDomains: [...tabAutoClose.whitelistDomains, trimmed],
      });
    }
    setNewDomain('');
  };

  return (
    <div className="flex h-full flex-col bg-transparent">
      <div className="flex shrink-0 items-center gap-2 border-b border-[#00C7BE]/15 px-3 py-2 dark:border-[#63E6E2]/15">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#2D4A48] transition hover:bg-slate-100 hover:text-slate-900 dark:text-[#B0D6D3] dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          戻る
        </button>
        <h2 className="text-xs font-semibold text-[#0C1A19] dark:text-[#F0FDFC]">設定</h2>
      </div>

      <div className="tabby-scroll flex-1 space-y-5 overflow-y-auto p-4">
        {/* テーマ設定 */}
        <section className="space-y-2">
          <h3 className="text-xs font-semibold text-[#18302E] dark:text-[#D5F5F3]">テーマ設定</h3>
          <div className="grid grid-cols-3 gap-2">
            {THEME_OPTIONS.map((opt) => {
              const active = theme === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeTheme(opt.value)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition ${
                    active
                      ? 'border-[#00C7BE] bg-[#00C7BE]/12 text-[#008F88] dark:border-[#63E6E2] dark:bg-[#63E6E2]/15 dark:text-[#63E6E2]'
                      : 'border-[#00C7BE]/18 bg-white text-[#2D4A48] hover:bg-white/70 dark:border-[#63E6E2]/25 dark:bg-[#101C1C] dark:text-[#B0D6D3] dark:hover:bg-slate-800'
                  }`}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* ノッチUI設定 */}
        <section className="space-y-3.5 border-t border-[#00C7BE]/18 pt-4 dark:border-[#63E6E2]/18">
          <h3 className="text-xs font-semibold text-[#18302E] dark:text-[#D5F5F3]">
            左端ノッチUI設定
          </h3>

          {/* 縦位置 */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#2D4A48] dark:text-[#B0D6D3]">縦位置</span>
              <span className="font-mono text-[#0C1A19] dark:text-[#F0FDFC]">
                {notch.verticalPosition}%
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={90}
              step={1}
              value={notch.verticalPosition}
              onChange={(e) => onChangeNotch({ verticalPosition: Number(e.target.value) })}
              className="w-full accent-[#00C7BE] dark:accent-[#63E6E2]"
            />
          </div>

          {/* 半透明度 */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#2D4A48] dark:text-[#B0D6D3]">半透明度</span>
              <span className="font-mono text-[#0C1A19] dark:text-[#F0FDFC]">
                {Math.round(notch.opacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.05}
              value={notch.opacity}
              onChange={(e) => onChangeNotch({ opacity: Number(e.target.value) })}
              className="w-full accent-[#00C7BE] dark:accent-[#63E6E2]"
            />
          </div>

          {/* パネル幅 */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#2D4A48] dark:text-[#B0D6D3]">パネル幅</span>
              <span className="font-mono text-[#0C1A19] dark:text-[#F0FDFC]">
                {notch.panelWidth}px
              </span>
            </div>
            <input
              type="range"
              min={320}
              max={600}
              step={10}
              value={notch.panelWidth}
              onChange={(e) => onChangeNotch({ panelWidth: Number(e.target.value) })}
              className="w-full accent-[#00C7BE] dark:accent-[#63E6E2]"
            />
          </div>

          {/* 開閉トリガー */}
          <div className="space-y-1.5">
            <span className="block text-xs text-[#2D4A48] dark:text-[#B0D6D3]">開閉トリガー</span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { value: 'click', label: 'クリックで開く' },
                  { value: 'hover', label: 'ホバーで開く' },
                ] as const
              ).map((opt) => {
                const active = notch.trigger === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChangeNotch({ trigger: opt.value })}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                      active
                        ? 'border-[#00C7BE] bg-[#00C7BE]/12 text-[#008F88] dark:border-[#63E6E2] dark:bg-[#63E6E2]/15 dark:text-[#63E6E2]'
                        : 'border-[#00C7BE]/18 bg-white text-[#2D4A48] hover:bg-white/70 dark:border-[#63E6E2]/25 dark:bg-[#101C1C] dark:text-[#B0D6D3] dark:hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* フルスクリーン時の自動非表示 */}
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[#00C7BE]/18 bg-white/70 px-3 py-2.5 dark:border-[#63E6E2]/18 dark:bg-[#101C1C]">
            <span className="text-xs text-[#18302E] dark:text-[#D5F5F3]">
              フルスクリーン時にノッチを自動非表示
            </span>
            <input
              type="checkbox"
              checked={notch.hideInFullscreen}
              onChange={(e) => onChangeNotch({ hideInFullscreen: e.target.checked })}
              className="h-4 w-4 rounded accent-[#00C7BE] dark:accent-[#63E6E2]"
            />
          </label>
        </section>

        {/* 基本設定（PC名） */}
        <section className="space-y-2 border-t border-[#00C7BE]/18 pt-4 dark:border-[#63E6E2]/18">
          <h3 className="text-xs font-semibold text-[#18302E] dark:text-[#D5F5F3]">基本設定</h3>
          <div className="space-y-1">
            <label className="block text-xs text-[#2D4A48] dark:text-[#B0D6D3]">
              PC名（お気に入り・設定同期の識別子）
            </label>
            <input
              type="text"
              value={config.pcName}
              onChange={(e) => onUpdateConfig({ pcName: e.target.value })}
              placeholder="MainPC"
              className="w-full rounded-lg border border-[#00C7BE]/18 bg-white px-2.5 py-1.5 text-xs text-[#0C1A19] outline-none focus:border-[#00C7BE] dark:border-[#63E6E2]/25 dark:bg-[#101C1C] dark:text-[#F0FDFC]"
            />
          </div>
          <div className="space-y-1 pt-1">
            <label className="block text-xs text-[#2D4A48] dark:text-[#B0D6D3]">
              お気に入りフォルダ
            </label>
            <select
              value={selectedFavoriteFolderId}
              onChange={(e) => onUpdateConfig({ favoritesFolderId: e.target.value })}
              className="w-full rounded-lg border border-[#00C7BE]/18 bg-white px-2.5 py-1.5 text-xs text-[#0C1A19] outline-none focus:border-[#00C7BE] dark:border-[#63E6E2]/25 dark:bg-[#101C1C] dark:text-[#F0FDFC]"
            >
              <option value="">デフォルト（ブックマーク バー / お気に入り）</option>
              {folderOptions.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-[#2D4A48]/80 dark:text-[#B0D6D3]/80">
              選択したフォルダ配下に「{config.pcName.trim() || 'MainPC'}」フォルダを作成して保存します。
            </p>
            {!hasSelectedFavoriteFolder && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400">
                設定済みのフォルダが見つからないためデフォルトを使用します。
              </p>
            )}
          </div>
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[#00C7BE]/18 bg-white/70 px-3 py-2.5 dark:border-[#63E6E2]/18 dark:bg-[#101C1C]">
            <div className="space-y-0.5">
              <span className="block text-xs text-[#18302E] dark:text-[#D5F5F3]">
                この端末（{config.pcName.trim() || 'MainPC'}）で全BMチェックを許可
              </span>
              <span className="block text-[11px] text-[#2D4A48]/80 dark:text-[#B0D6D3]/80">
                オフにすると、この端末では「全BMをチェック」を実行できなくなります。
              </span>
            </div>
            <input
              type="checkbox"
              checked={config.allowFullBookmarkCheck}
              onChange={(e) => onUpdateConfig({ allowFullBookmarkCheck: e.target.checked })}
              className="h-4 w-4 shrink-0 rounded accent-[#00C7BE] dark:accent-[#63E6E2]"
            />
          </label>
          <div className="space-y-1 pt-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#2D4A48] dark:text-[#B0D6D3]">未読（積読）リマインド日数</span>
              <span className="font-mono text-[#0C1A19] dark:text-[#F0FDFC]">
                {config.unreadReminderDays}日
              </span>
            </div>
            <input
              type="range"
              min={3}
              max={60}
              step={1}
              value={config.unreadReminderDays}
              onChange={(e) => onUpdateConfig({ unreadReminderDays: Number(e.target.value) })}
              className="w-full accent-[#00C7BE] dark:accent-[#63E6E2]"
            />
          </div>
        </section>

        {/* タブ自動クローズ設定 */}
        <section className="space-y-3 border-t border-[#00C7BE]/18 pt-4 dark:border-[#63E6E2]/18">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#18302E] dark:text-[#D5F5F3]">
              タブ自動クローズ＆Dump退避
            </h3>
            <input
              type="checkbox"
              checked={tabAutoClose.enabled}
              onChange={(e) => onChangeTabAutoClose({ enabled: e.target.checked })}
              className="h-4 w-4 rounded accent-[#00C7BE] dark:accent-[#63E6E2]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { value: 'lastActive', label: '最終閲覧から' },
                { value: 'opened', label: '開いてから' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChangeTabAutoClose({ trigger: opt.value })}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  tabAutoClose.trigger === opt.value
                    ? 'border-[#00C7BE] bg-[#00C7BE]/12 text-[#008F88] dark:border-[#63E6E2] dark:bg-[#63E6E2]/15 dark:text-[#63E6E2]'
                    : 'border-[#00C7BE]/18 bg-white text-[#2D4A48] hover:bg-white/70 dark:border-[#63E6E2]/25 dark:bg-[#101C1C] dark:text-[#B0D6D3]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#2D4A48] dark:text-[#B0D6D3]">経過時間</span>
              <span className="font-mono text-[#0C1A19] dark:text-[#F0FDFC]">
                {tabAutoClose.hours}時間
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={168}
              step={1}
              value={tabAutoClose.hours}
              onChange={(e) => onChangeTabAutoClose({ hours: Number(e.target.value) })}
              className="w-full accent-[#00C7BE] dark:accent-[#63E6E2]"
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs text-[#2D4A48] dark:text-[#B0D6D3]">
              除外ドメイン（ホワイトリスト）
            </span>
            <form onSubmit={handleAddDomain} className="flex gap-1.5">
              <input
                type="text"
                value={newDomain}
                onChange={(e) => setNewDomain(e.target.value)}
                placeholder="例: github.com"
                className="min-w-0 flex-1 rounded-lg border border-[#00C7BE]/18 bg-white px-2.5 py-1 text-xs text-[#0C1A19] outline-none focus:border-[#00C7BE] dark:border-[#63E6E2]/25 dark:bg-[#101C1C] dark:text-[#F0FDFC]"
              />
              <button
                type="submit"
                className="flex items-center gap-1 rounded-lg bg-[#00C7BE] dark:bg-[#63E6E2] dark:text-black px-2.5 py-1 text-xs font-medium text-white hover:bg-[#009992] dark:hover:bg-[#4fd9d4]"
              >
                <Plus className="h-3 w-3" />
                追加
              </button>
            </form>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {tabAutoClose.whitelistDomains.map((domain) => (
                <span
                  key={domain}
                  className="inline-flex items-center gap-1 rounded-full border border-[#00C7BE]/18 bg-white/70 px-2 py-0.5 text-[11px] text-[#18302E] dark:border-[#63E6E2]/25 dark:bg-[#162626] dark:text-[#B0D6D3]"
                >
                  {domain}
                  <button
                    type="button"
                    onClick={() =>
                      onChangeTabAutoClose({
                        whitelistDomains: tabAutoClose.whitelistDomains.filter((d) => d !== domain),
                      })
                    }
                    className="text-slate-400 hover:text-rose-500"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* Google Drive 連携 */}
        <section className="space-y-3 border-t border-[#00C7BE]/18 pt-4 dark:border-[#63E6E2]/18">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#18302E] dark:text-[#D5F5F3]">
              <Cloud className="h-3.5 w-3.5 text-sky-500" />
              <span>Google Drive 連携（Tabby/）</span>
            </h3>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                driveState.connected
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-slate-100 text-slate-500 dark:bg-[#162626] dark:text-slate-400'
              }`}
            >
              {driveState.connected ? '接続済' : '未接続'}
            </span>
          </div>

          {driveState.lastSyncedAt && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              最終同期: {new Date(driveState.lastSyncedAt).toLocaleString('ja-JP')}
            </div>
          )}

          {(driveState.error || driveMsg) && (
            <div className="rounded-lg bg-slate-100 p-2 text-[11px] text-[#18302E] dark:bg-[#162626] dark:text-[#D5F5F3]">
              {driveMsg || driveState.error}
            </div>
          )}

          <div className="space-y-1">
            <label className="block text-[11px] text-[#2D4A48] dark:text-[#B0D6D3]">
              OAuth クライアント ID（Chrome Web App / Extension 用）
            </label>
            <input
              type="text"
              value={clientIdInput}
              onChange={(e) => setClientIdInput(e.target.value)}
              placeholder="xxxxxxxx.apps.googleusercontent.com"
              className="w-full rounded-lg border border-[#00C7BE]/18 bg-white px-2.5 py-1.5 text-xs text-[#0C1A19] outline-none focus:border-[#00C7BE] dark:border-[#63E6E2]/25 dark:bg-[#101C1C] dark:text-[#F0FDFC]"
            />
            {redirectUri && (
              <div className="break-all text-[10px] text-slate-400">
                リダイレクト URI: {redirectUri}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {!driveState.connected ? (
              <button
                type="button"
                disabled={driveBusy}
                onClick={async () => {
                  setDriveBusy(true);
                  setDriveMsg(null);
                  try {
                    await onConnectDrive(clientIdInput);
                    setDriveMsg('Google Drive に接続しました');
                  } catch (err) {
                    setDriveMsg(err instanceof Error ? err.message : '接続に失敗しました');
                  } finally {
                    setDriveBusy(false);
                  }
                }}
                className="flex items-center gap-1 rounded-lg bg-[#00C7BE] dark:bg-[#63E6E2] dark:text-black px-3 py-1.5 text-xs font-medium text-white hover:bg-[#009992] dark:hover:bg-[#4fd9d4] disabled:opacity-50"
              >
                <Cloud className="h-3.5 w-3.5" />
                <span>{driveBusy ? '接続中...' : 'Google Drive に接続'}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={driveBusy}
                  onClick={async () => {
                    setDriveBusy(true);
                    setDriveMsg(null);
                    try {
                      await onSyncDriveNow();
                      setDriveMsg('同期が完了しました');
                    } catch (err) {
                      setDriveMsg(err instanceof Error ? err.message : '同期に失敗しました');
                    } finally {
                      setDriveBusy(false);
                    }
                  }}
                  className="flex items-center gap-1 rounded-lg bg-[#00C7BE] dark:bg-[#63E6E2] dark:text-black px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#009992] dark:hover:bg-[#4fd9d4] disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${driveBusy ? 'animate-spin' : ''}`} />
                  <span>今すぐ同期</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenImportWizard}
                  className="flex items-center gap-1 rounded-lg border border-[#00C7BE]/18 bg-white px-2.5 py-1.5 text-xs text-[#18302E] hover:bg-white/70 dark:border-[#63E6E2]/25 dark:bg-[#101C1C] dark:text-[#D5F5F3] dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>他PC設定のインポート</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onDisconnectDrive()}
                  className="flex items-center gap-1 rounded-lg border border-[#00C7BE]/18 bg-white px-2.5 py-1.5 text-xs text-rose-600 hover:bg-rose-50 dark:border-[#63E6E2]/25 dark:bg-[#101C1C] dark:text-rose-400 dark:hover:bg-rose-950/50"
                >
                  <CloudOff className="h-3.5 w-3.5" />
                  <span>切断</span>
                </button>
              </>
            )}
          </div>

          {/* 5世代スナップショット */}
          {driveState.connected && (
            <div className="text-[11px] text-[#2D4A48]/80 dark:text-[#B0D6D3]/80">
              設定保存先: <span className="font-mono">Tabby/configs/config_{(config.pcName.trim().replace(/[\\/:*?"<>|]/g, '_') || 'MainPC')}.json</span>
            </div>
          )}
          {driveState.connected && (
            <div className="space-y-2 rounded-lg border border-[#00C7BE]/18 bg-white/70/70 p-2.5 dark:border-[#63E6E2]/18 dark:bg-[#101C1C]/70">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#18302E] dark:text-[#D5F5F3]">
                  ブックマーク世代バックアップ（直近5世代）
                </span>
                <button
                  type="button"
                  disabled={driveBusy}
                  onClick={async () => {
                    setDriveBusy(true);
                    setDriveMsg(null);
                    try {
                      await onCreateBackup();
                      const nextList = await onListBackups();
                      setBackups(nextList);
                      setDriveMsg('バックアップを作成しました');
                    } catch (err) {
                      setDriveMsg(err instanceof Error ? err.message : '作成に失敗しました');
                    } finally {
                      setDriveBusy(false);
                    }
                  }}
                  className="flex items-center gap-1 rounded border border-[#00C7BE]/18 bg-white px-2 py-1 text-[10px] font-medium text-[#18302E] hover:bg-slate-100 dark:border-[#63E6E2]/25 dark:bg-[#162626] dark:text-[#D5F5F3]"
                >
                  <HardDriveUpload className="h-3 w-3" />
                  <span>今すぐ作成</span>
                </button>
              </div>

              {backupsLoading ? (
                <div className="text-[11px] text-slate-400">読み込み中...</div>
              ) : backups.length === 0 ? (
                <div className="text-[11px] text-slate-400">バックアップはまだありません。</div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {backups.map((b) => (
                    <div key={b.fileId} className="flex items-center justify-between py-1.5 text-[11px]">
                      <div className="min-w-0 truncate text-[#18302E] dark:text-[#B0D6D3]">
                        {b.fileName}
                      </div>
                      <button
                        type="button"
                        disabled={driveBusy}
                        onClick={async () => {
                          setDriveBusy(true);
                          setDriveMsg(null);
                          try {
                            await onRestoreBackup(b.fileId, b.fileName);
                            setDriveMsg(
                              `「その他のブックマーク > 復元_${b.fileName.replace('.json', '')}」へ復元しました`,
                            );
                          } catch (err) {
                            setDriveMsg(err instanceof Error ? err.message : '復元に失敗しました');
                          } finally {
                            setDriveBusy(false);
                          }
                        }}
                        className="ml-2 flex shrink-0 items-center gap-1 rounded bg-slate-200 px-2 py-0.5 text-[10px] font-medium text-[#18302E] hover:bg-[#00C7BE] dark:bg-[#63E6E2] dark:text-black hover:text-white dark:bg-[#162626] dark:text-[#B0D6D3]"
                      >
                        <RotateCcw className="h-2.5 w-2.5" />
                        <span>復元</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Ollama（ローカルLLM）設定 */}
        <section className="space-y-3 border-t border-[#00C7BE]/18 pt-4 dark:border-[#63E6E2]/18">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#18302E] dark:text-[#D5F5F3]">
              Ollama（ローカルLLM）設定
            </h3>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                ollamaState.status === 'connected'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-slate-100 text-slate-500 dark:bg-[#162626] dark:text-slate-400'
              }`}
            >
              {ollamaState.status === 'connected' ? '接続済' : '未接続'}
            </span>
          </div>

          <div className="flex gap-1.5">
            <input
              type="text"
              value={ollama.endpoint}
              onChange={(e) => onChangeOllama({ endpoint: e.target.value })}
              placeholder="http://localhost:11434"
              className="min-w-0 flex-1 rounded-lg border border-[#00C7BE]/18 bg-white px-2.5 py-1.5 text-xs text-[#0C1A19] outline-none focus:border-[#00C7BE] dark:border-[#63E6E2]/25 dark:bg-[#101C1C] dark:text-[#F0FDFC]"
            />
            <button
              type="button"
              disabled={ollamaBusy}
              onClick={async () => {
                setOllamaBusy(true);
                setOllamaMsg(null);
                try {
                  const res = await onTestOllama(ollama.endpoint);
                  if (res.status === 'connected') {
                    setOllamaMsg(`接続成功（モデル ${res.availableModels.length} 件取得）`);
                    if (!ollama.model && res.availableModels[0]) {
                      onChangeOllama({ model: res.availableModels[0] });
                    }
                  } else {
                    setOllamaMsg(`接続失敗: ${res.lastError ?? '応答なし'}`);
                  }
                } finally {
                  setOllamaBusy(false);
                }
              }}
              className="shrink-0 rounded-lg bg-[#00C7BE] dark:bg-[#63E6E2] dark:text-black px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#009992] dark:hover:bg-[#4fd9d4] disabled:opacity-50"
            >
              {ollamaBusy ? '確認中...' : '接続テスト'}
            </button>
          </div>

          {ollamaMsg && (
            <div className="rounded-lg bg-slate-100 p-2 text-[11px] text-[#18302E] dark:bg-[#162626] dark:text-[#D5F5F3]">
              {ollamaMsg}
            </div>
          )}

          <div className="space-y-1">
            <label className="block text-[11px] text-[#2D4A48] dark:text-[#B0D6D3]">
              使用モデル
            </label>
            {ollamaState.availableModels.length > 0 ? (
              <select
                value={ollama.model}
                onChange={(e) => onChangeOllama({ model: e.target.value })}
                className="w-full rounded-lg border border-[#00C7BE]/18 bg-white px-2.5 py-1.5 text-xs text-[#0C1A19] outline-none focus:border-[#00C7BE] dark:border-[#63E6E2]/25 dark:bg-[#101C1C] dark:text-[#F0FDFC]"
              >
                <option value="">モデルを選択...</option>
                {ollamaState.availableModels.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={ollama.model}
                onChange={(e) => onChangeOllama({ model: e.target.value })}
                placeholder="例: qwen2.5:7b / llama3.2"
                className="w-full rounded-lg border border-[#00C7BE]/18 bg-white px-2.5 py-1.5 text-xs text-[#0C1A19] outline-none focus:border-[#00C7BE] dark:border-[#63E6E2]/25 dark:bg-[#101C1C] dark:text-[#F0FDFC]"
              />
            )}
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[#00C7BE]/18 bg-white/70 px-3 py-2 dark:border-[#63E6E2]/18 dark:bg-[#101C1C]">
            <span className="text-xs text-[#18302E] dark:text-[#D5F5F3]">
              確認なしで自動移動（新規フォルダ提案時は確認）
            </span>
            <input
              type="checkbox"
              checked={ollama.autoMove}
              onChange={(e) => onChangeOllama({ autoMove: e.target.checked })}
              className="h-4 w-4 accent-[#00C7BE]"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[#00C7BE]/18 bg-white/70 px-3 py-2 dark:border-[#63E6E2]/18 dark:bg-[#101C1C]">
            <span className="text-xs text-[#18302E] dark:text-[#D5F5F3]">
              タイトル自動整形（冗長なサイト名等を省略）
            </span>
            <input
              type="checkbox"
              checked={ollama.formatTitle}
              onChange={(e) => onChangeOllama({ formatTitle: e.target.checked })}
              className="h-4 w-4 accent-[#00C7BE]"
            />
          </label>

          <div className="space-y-1">
            <label className="block text-[11px] text-[#2D4A48] dark:text-[#B0D6D3]">
              分類用システムプロンプト（空欄時はデフォルトを使用）
            </label>
            <textarea
              rows={3}
              value={prompts.classifySystemPrompt}
              onChange={(e) => onChangePrompts({ classifySystemPrompt: e.target.value })}
              placeholder="カスタムプロンプトを入力..."
              className="w-full rounded-lg border border-[#00C7BE]/18 bg-white px-2.5 py-1.5 text-[11px] text-[#0C1A19] outline-none focus:border-[#00C7BE] dark:border-[#63E6E2]/25 dark:bg-[#101C1C] dark:text-[#F0FDFC]"
            />
          </div>

          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-[10px] text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
            接続できない場合は、環境変数 <code className="font-mono">OLLAMA_ORIGINS=&quot;*&quot;</code>{' '}
            を設定して Ollama を再起動してください。
          </div>
        </section>

        {/* 日次まとめ設定 */}
        <section className="space-y-3 border-t border-[#00C7BE]/18 pt-4 dark:border-[#63E6E2]/18">
          <h3 className="text-xs font-semibold text-[#18302E] dark:text-[#D5F5F3]">
            日次まとめ（Ollama）設定
          </h3>

          <div className="flex items-center justify-between gap-3">
            <label className="text-xs text-[#2D4A48] dark:text-[#B0D6D3]">
              自動生成時刻（毎日）
            </label>
            <input
              type="time"
              value={config.dailySummaryTime}
              onChange={(e) => onUpdateConfig({ dailySummaryTime: e.target.value })}
              className="rounded-lg border border-[#00C7BE]/18 bg-white px-2.5 py-1 text-xs text-[#0C1A19] outline-none focus:border-[#00C7BE] dark:border-[#63E6E2]/25 dark:bg-[#101C1C] dark:text-[#F0FDFC]"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] text-[#2D4A48] dark:text-[#B0D6D3]">
              日次まとめ用システムプロンプト（空欄時はデフォルトを使用）
            </label>
            <textarea
              rows={3}
              value={prompts.summarySystemPrompt}
              onChange={(e) => onChangePrompts({ summarySystemPrompt: e.target.value })}
              placeholder="カスタムプロンプトを入力..."
              className="w-full rounded-lg border border-[#00C7BE]/18 bg-white px-2.5 py-1.5 text-[11px] text-[#0C1A19] outline-none focus:border-[#00C7BE] dark:border-[#63E6E2]/25 dark:bg-[#101C1C] dark:text-[#F0FDFC]"
            />
          </div>
        </section>
      </div>
    </div>
  );
};
