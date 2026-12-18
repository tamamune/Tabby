import React, { useMemo, useState } from 'react';
import {
  Archive,
  Clock,
  FolderArchive,
  PauseCircle,
  Pin,
  RotateCcw,
  Star,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type { SavedSessionDTO, TabAutoCloseConfig, TabInfoDTO, WindowGroupDTO } from '@/types';
import { getFaviconUrl, isDomainWhitelisted, isTrackableUrl } from '@/utils/url';

type SubView = 'open' | 'sessions';

interface TabsViewProps {
  windows: WindowGroupDTO[];
  sessions: SavedSessionDTO[];
  now: number;
  tabAutoClose: TabAutoCloseConfig;
  searchQuery: string;
  isLoading: boolean;
  error: string | null;
  onToggleFocusMode: () => Promise<void>;
  onToggleAutoCloseEnabled: () => Promise<void>;
  onFocusTab: (tabId: number, windowId: number) => Promise<void>;
  onCloseTab: (tabId: number) => Promise<void>;
  onSendToDump: (title: string, url: string) => Promise<{ duplicated: boolean }>;
  onSendToFavorites: (title: string, url: string) => Promise<{ duplicated: boolean }>;
  onToggleWindowAutoClose: (windowId: number, enabled: boolean) => Promise<void>;
  onSaveWindowSession: (windowId: number, closeWindow: boolean) => Promise<{ savedCount: number }>;
  onRestoreSession: (sessionFolderId: string) => Promise<void>;
  onDeleteSession: (sessionFolderId: string) => Promise<void>;
}

function formatRemaining(ms: number): string {
  if (ms <= 0) return 'まもなく';
  const totalMin = Math.ceil(ms / 60_000);
  if (totalMin < 60) return `あと${totalMin}分`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `あと${h}時間${m}分` : `あと${h}時間`;
}

function formatDeadlineTime(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface ArchiveProgressInfo {
  progress: number;
  remainingLabel: string;
  tooltip: string;
}

export const TabsView: React.FC<TabsViewProps> = ({
  windows,
  sessions,
  now,
  tabAutoClose,
  searchQuery,
  isLoading,
  error,
  onToggleFocusMode,
  onToggleAutoCloseEnabled,
  onFocusTab,
  onCloseTab,
  onSendToDump,
  onSendToFavorites,
  onToggleWindowAutoClose,
  onSaveWindowSession,
  onRestoreSession,
  onDeleteSession,
}) => {
  const [subView, setSubView] = useState<SubView>('open');
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  const filteredWindows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return windows;
    return windows
      .map((w) => ({
        ...w,
        tabs: w.tabs.filter(
          (t) =>
            t.title.toLowerCase().includes(q) || t.url.toLowerCase().includes(q),
        ),
      }))
      .filter((w) => w.tabs.length > 0);
  }, [windows, searchQuery]);

  const getArchiveProgress = (
    tab: TabInfoDTO,
    winAutoClose: boolean,
  ): ArchiveProgressInfo | null => {
    if (!tabAutoClose.enabled || !winAutoClose) return null;
    if (tab.pinned || tab.audible || tab.active) return null;
    if (!isTrackableUrl(tab.url)) return null;
    if (isDomainWhitelisted(tab.url, tabAutoClose.whitelistDomains)) return null;

    const hours = Math.max(1, tabAutoClose.hours);
    const totalMs = hours * 3600_000;
    const base = tabAutoClose.trigger === 'opened' ? tab.openedAt : tab.lastActiveAt;
    const elapsedMs = Math.max(0, now - base);
    const remainingMs = Math.max(0, totalMs - elapsedMs);
    const progress = Math.min(1, Math.max(0, elapsedMs / totalMs));
    const percent = Math.round(progress * 100);
    const remainingText = formatRemaining(remainingMs);
    const remainingLabel = tabAutoClose.focusMode
      ? `一時停止 (${remainingText})`
      : remainingText;
    const tooltip = `アーカイブ予定: ${formatDeadlineTime(base + totalMs)}（経過 ${percent}% / 設定 ${hours}時間）`;

    return { progress, remainingLabel, tooltip };
  };

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-slate-400">
        タブ情報を読み込み中...
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 text-xs text-rose-600 dark:text-rose-400">
        エラー: {error}
      </div>
    );
  }

  return (
    <div className="relative flex h-full flex-col">
      {/* 上部ツールバー */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#00C7BE]/18 bg-white/40 px-2.5 py-1.5 dark:border-[#63E6E2]/18 dark:bg-black/20">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSubView('open')}
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
              subView === 'open'
                ? 'bg-white text-[#008F88] shadow-sm dark:bg-[#162626] dark:text-[#63E6E2]'
                : 'text-[#2D4A48] hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-slate-800/60'
            }`}
          >
            開いているタブ
          </button>
          <button
            type="button"
            onClick={() => setSubView('sessions')}
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
              subView === 'sessions'
                ? 'bg-white text-[#008F88] shadow-sm dark:bg-[#162626] dark:text-[#63E6E2]'
                : 'text-[#2D4A48] hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-slate-800/60'
            }`}
          >
            退避済み ({sessions.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => void onToggleFocusMode()}
          title="全ウィンドウの自動クローズを一時停止"
          className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
            tabAutoClose.focusMode
              ? 'border-amber-400 bg-amber-50 text-amber-700 dark:border-amber-500/70 dark:bg-amber-950/60 dark:text-amber-300'
              : 'border-[#00C7BE]/18 bg-white text-[#2D4A48] hover:bg-slate-100 dark:border-[#63E6E2]/25 dark:bg-[#162626] dark:text-[#B0D6D3]'
          }`}
        >
          <PauseCircle className="h-3 w-3" />
          <span>{tabAutoClose.focusMode ? '集中モード中' : '集中モード'}</span>
        </button>
      </div>

      {/* トースト通知 */}
      {toast && (
        <div className="mx-2.5 mt-2 rounded-lg bg-slate-800 px-3 py-1.5 text-[11px] text-white shadow dark:bg-slate-700">
          {toast}
        </div>
      )}

      <div className="tabby-scroll flex-1 space-y-3 overflow-y-auto p-2.5">
        {subView === 'open' && !tabAutoClose.enabled && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#00C7BE]/20 bg-white/70 px-3 py-2 text-[11px] text-[#2D4A48] dark:border-[#63E6E2]/20 dark:bg-[#101C1C]/70 dark:text-[#B0D6D3]">
            <span>自動クローズ＆アーカイブは現在 OFF です</span>
            <button
              type="button"
              onClick={() => void onToggleAutoCloseEnabled()}
              className="shrink-0 rounded-md bg-[#00C7BE] px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-[#009992] dark:bg-[#63E6E2] dark:text-black dark:hover:bg-[#4fd9d4]"
            >
              ON にする
            </button>
          </div>
        )}

        {subView === 'open' ? (
          filteredWindows.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              表示できるタブがありません。
            </div>
          ) : (
            filteredWindows.map((win, idx) => (
              <section
                key={win.windowId}
                className="overflow-hidden rounded-xl border border-[#00C7BE]/18 bg-white dark:border-[#63E6E2]/18 dark:bg-[#101C1C]/70"
              >
                {/* ウィンドウヘッダー */}
                <div className="flex items-center justify-between gap-2 border-b border-[#00C7BE]/18 bg-white/70 px-3 py-2 dark:border-[#63E6E2]/18 dark:bg-[#101C1C]">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#18302E] dark:text-[#D5F5F3]">
                    <span>
                      ウィンドウ #{idx + 1}
                      {win.focused ? '（現在）' : ''}
                    </span>
                    <span className="text-[11px] font-normal text-slate-400">
                      ({win.tabs.length})
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void onToggleWindowAutoClose(win.windowId, !win.autoCloseEnabled)
                      }
                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition ${
                        !tabAutoClose.enabled
                          ? 'bg-slate-200 text-slate-500 dark:bg-[#162626] dark:text-slate-400'
                          : win.autoCloseEnabled
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-slate-200 text-[#2D4A48] dark:bg-[#162626] dark:text-slate-400'
                      }`}
                    >
                      {!tabAutoClose.enabled
                        ? '自動クローズ: 全体OFF'
                        : `自動クローズ: ${win.autoCloseEnabled ? 'ON' : 'OFF'}`}
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        const res = await onSaveWindowSession(win.windowId, false);
                        showToast(`${res.savedCount}件のタブをセッション退避しました`);
                      }}
                      title="ウィンドウ内の全タブをお気に入りへ退避"
                      className="flex items-center gap-1 rounded border border-[#00C7BE]/18 bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#2D4A48] hover:bg-slate-100 dark:border-[#63E6E2]/25 dark:bg-[#162626] dark:text-[#B0D6D3] dark:hover:bg-slate-700"
                    >
                      <FolderArchive className="h-3 w-3" />
                      <span>退避</span>
                    </button>
                  </div>
                </div>

                {/* タブ一覧 */}
                <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {win.tabs.map((tab) => {
                    const archiveProgress = getArchiveProgress(tab, win.autoCloseEnabled);
                    const iconSrc = tab.favIconUrl || getFaviconUrl(tab.url);

                    const barColorClass = tabAutoClose.focusMode
                      ? 'bg-amber-400/60'
                      : archiveProgress && archiveProgress.progress >= 0.9
                        ? 'bg-rose-500 dark:bg-rose-400'
                        : archiveProgress && archiveProgress.progress >= 0.7
                          ? 'bg-amber-500 dark:bg-amber-400'
                          : 'bg-[#00C7BE] dark:bg-[#63E6E2]';

                    const labelColorClass = tabAutoClose.focusMode
                      ? 'text-amber-600 dark:text-amber-400'
                      : archiveProgress && archiveProgress.progress >= 0.9
                        ? 'text-rose-600 dark:text-rose-400'
                        : archiveProgress && archiveProgress.progress >= 0.7
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-500 dark:text-slate-400';

                    return (
                      <div
                        key={tab.id}
                        className={`group flex flex-col gap-1 px-2.5 py-1.5 hover:bg-white/70 dark:hover:bg-slate-800/60 ${
                          tab.active ? 'bg-[#00C7BE]/10 dark:bg-[#63E6E2]/10' : ''
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {iconSrc ? (
                            <img src={iconSrc} alt="" className="h-3.5 w-3.5 shrink-0 rounded-sm" />
                          ) : (
                            <div className="h-3.5 w-3.5 shrink-0 rounded-sm bg-slate-200 dark:bg-slate-700" />
                          )}

                          <button
                            type="button"
                            onClick={() => void onFocusTab(tab.id, win.windowId)}
                            title={tab.url}
                            className="min-w-0 flex-1 truncate text-left text-xs text-[#18302E] hover:text-[#008F88] dark:text-[#D5F5F3] dark:hover:text-[#63E6E2]"
                          >
                            {tab.title}
                          </button>

                          {/* 状態アイコン */}
                          <div className="flex shrink-0 items-center gap-1">
                            {tab.pinned && (
                              <span title="ピン留め">
                                <Pin className="h-3 w-3 text-[#00C7BE]" />
                              </span>
                            )}
                            {tab.audible && (
                              <span title="音声再生中">
                                <Volume2 className="h-3 w-3 text-emerald-500" />
                              </span>
                            )}
                          </div>

                          {/* ホバーアクション */}
                          <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex">
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await onSendToDump(tab.title, tab.url);
                                showToast(
                                  res.duplicated ? '既に Dump に登録済みです' : 'Dump へ保存しました',
                                );
                              }}
                              title="Dumpへ送る"
                              className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-[#008F88] dark:hover:bg-slate-700 dark:hover:text-[#63E6E2]"
                            >
                              <Archive className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await onSendToFavorites(tab.title, tab.url);
                                showToast(
                                  res.duplicated
                                    ? '既にお気に入りに登録済みです'
                                    : 'お気に入りへ保存しました',
                                );
                              }}
                              title="お気に入りへ送る"
                              className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-amber-500 dark:hover:bg-slate-700 dark:hover:text-amber-400"
                            >
                              <Star className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onCloseTab(tab.id)}
                              title="タブを閉じる"
                              className="rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-950 dark:hover:text-rose-400"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        </div>

                        {archiveProgress && (
                          <div
                            title={archiveProgress.tooltip}
                            className="flex items-center gap-2 pl-[22px]"
                          >
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${barColorClass}`}
                                style={{ width: `${archiveProgress.progress * 100}%` }}
                              />
                            </div>
                            <span
                              className={`flex shrink-0 items-center gap-0.5 text-[10px] tabular-nums ${labelColorClass}`}
                            >
                              <Clock className="h-2.5 w-2.5" />
                              {archiveProgress.remainingLabel}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )
        ) : sessions.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center text-xs text-slate-400">
            <FolderArchive className="mb-2 h-6 w-6 text-slate-300 dark:text-[#2D4A48]" />
            <p>退避済みセッションはありません。</p>
            <p className="mt-1 text-[11px]">
              ウィンドウヘッダーの「退避」から一括保存できます。
            </p>
          </div>
        ) : (
          sessions.map((session) => (
            <div
              key={session.id}
              className="rounded-xl border border-[#00C7BE]/18 bg-white p-3 dark:border-[#63E6E2]/18 dark:bg-[#101C1C]/70"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-[#0C1A19] dark:text-[#F0FDFC]">
                    {session.title}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {session.tabCount} 件のタブ
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      await onRestoreSession(session.id);
                      showToast('セッションを新しいウィンドウで復元しました');
                    }}
                    className="flex items-center gap-1 rounded-lg bg-[#00C7BE] dark:bg-[#63E6E2] dark:text-black px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#009992] dark:hover:bg-[#4fd9d4]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    すべて復元
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteSession(session.id)}
                    title="セッションを削除"
                    className="rounded-lg border border-[#00C7BE]/18 p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:border-[#63E6E2]/25 dark:hover:bg-rose-950 dark:hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
