import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  Copy,
  ExternalLink,
  HeartPulse,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { FlatBookmarkItem } from '@/hooks/useBookmarks';
import type {
  BookmarkNodeDTO,
  DuplicateGroup,
  DumpProposal,
  HealthCheckIssue,
  OllamaRuntimeState,
  UndoSnapshot,
} from '@/types';
import { normalizeUrl } from '@/utils/url';

type SubView = 'ai' | 'health';

interface DumpViewProps {
  tree: BookmarkNodeDTO[];
  flatBookmarks: FlatBookmarkItem[];
  ollamaState: OllamaRuntimeState;
  proposals: DumpProposal[];
  undoSnapshot: UndoSnapshot | null;
  onAnalyzeAll: () => Promise<{ queued: boolean; analyzedCount: number }>;
  onAnalyzeOne: (bookmarkId: string) => Promise<{ queued: boolean; analyzedCount: number }>;
  onApproveProposals: (proposals: DumpProposal[]) => Promise<void>;
  onDiscardProposal: (bookmarkId: string) => Promise<void>;
  onUndoLastMove: () => Promise<void>;
  onRunHealthCheck: (scope: 'dump' | 'all') => Promise<HealthCheckIssue[]>;
  onUpdateBookmarkUrl: (id: string, url: string) => Promise<void>;
  onRemoveBookmark: (id: string, isFolder: boolean) => Promise<void>;
}

function findDumpItems(nodes: BookmarkNodeDTO[]): BookmarkNodeDTO[] {
  for (const node of nodes) {
    if (!node.url && node.title === 'Dump') {
      return (node.children ?? []).filter((c) => Boolean(c.url));
    }
    if (node.children) {
      const found = findDumpItems(node.children);
      if (found.length > 0) return found;
    }
  }
  return [];
}

export const DumpView: React.FC<DumpViewProps> = ({
  tree,
  flatBookmarks,
  ollamaState,
  proposals,
  undoSnapshot,
  onAnalyzeAll,
  onAnalyzeOne,
  onApproveProposals,
  onDiscardProposal,
  onUndoLastMove,
  onRunHealthCheck,
  onUpdateBookmarkUrl,
  onRemoveBookmark,
}) => {
  const [subView, setSubView] = useState<SubView>('ai');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [editedProposals, setEditedProposals] = useState<Record<string, Partial<DumpProposal>>>({});
  const [issues, setIssues] = useState<HealthCheckIssue[]>([]);

  const dumpItems = useMemo(() => findDumpItems(tree), [tree]);
  const proposalIds = useMemo(() => new Set(proposals.map((p) => p.bookmarkId)), [proposals]);
  const unanalyzedItems = useMemo(
    () => dumpItems.filter((item) => !proposalIds.has(item.id)),
    [dumpItems, proposalIds],
  );

  const duplicateGroups = useMemo<DuplicateGroup[]>(() => {
    const map = new Map<string, DuplicateGroup['items']>();
    for (const item of flatBookmarks) {
      if (!item.node.url) continue;
      const norm = normalizeUrl(item.node.url);
      if (!norm) continue;
      const list = map.get(norm) ?? [];
      list.push({
        bookmarkId: item.node.id,
        title: item.node.title || item.node.url,
        url: item.node.url,
        folderPath: item.folderPath || 'ルート',
      });
      map.set(norm, list);
    }
    return Array.from(map.entries())
      .filter(([, items]) => items.length > 1)
      .map(([normalizedUrl, items]) => ({ normalizedUrl, items }));
  }, [flatBookmarks]);

  const getMergedProposal = (p: DumpProposal): DumpProposal => ({
    ...p,
    ...(editedProposals[p.bookmarkId] ?? {}),
  });

  const handleAnalyzeAll = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await onAnalyzeAll();
      if (res.queued) {
        setMessage('Ollama 未接続のため待機キューへ追加しました。接続復旧時に自動再開します。');
      } else {
        setMessage(`${res.analyzedCount} 件を解析しました。`);
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '解析に失敗しました');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveSelected = async () => {
    const targets = proposals
      .filter((p) => selectedIds[p.bookmarkId] ?? true)
      .map(getMergedProposal);
    if (targets.length === 0) return;

    setBusy(true);
    setMessage(null);
    try {
      await onApproveProposals(targets);
      setMessage(`${targets.length} 件を移動しました。`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '移動に失敗しました');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      {/* サブビュー切替 */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#00C7BE]/18 bg-white/40 px-2.5 py-1.5 dark:border-[#63E6E2]/18 dark:bg-black/20">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSubView('ai')}
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
              subView === 'ai'
                ? 'bg-white text-[#008F88] shadow-sm dark:bg-[#162626] dark:text-[#63E6E2]'
                : 'text-[#2D4A48] hover:bg-slate-200/60 dark:text-slate-400'
            }`}
          >
            🤖 AI解析・承認 ({proposals.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('health')}
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
              subView === 'health'
                ? 'bg-white text-[#008F88] shadow-sm dark:bg-[#162626] dark:text-[#63E6E2]'
                : 'text-[#2D4A48] hover:bg-slate-200/60 dark:text-slate-400'
            }`}
          >
            🩺 ヘルス＆重複 ({issues.length + duplicateGroups.length})
          </button>
        </div>
      </div>

      {message && (
        <div className="mx-2.5 mt-2 rounded-lg bg-slate-800 px-3 py-1.5 text-[11px] text-white dark:bg-slate-700">
          {message}
        </div>
      )}

      <div className="tabby-scroll flex-1 space-y-3 overflow-y-auto p-2.5">
        {subView === 'ai' ? (
          <>
            {/* アクションバー */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={busy || dumpItems.length === 0}
                onClick={() => void handleAnalyzeAll()}
                className="flex items-center gap-1 rounded-lg bg-[#00C7BE] dark:bg-[#63E6E2] dark:text-black px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#009992] dark:hover:bg-[#4fd9d4] disabled:opacity-50"
              >
                <Sparkles className={`h-3.5 w-3.5 ${busy ? 'animate-pulse' : ''}`} />
                <span>{busy ? '解析中...' : `Dumpを一括解析 (${dumpItems.length})`}</span>
              </button>

              {undoSnapshot && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await onUndoLastMove();
                      setMessage('直前の移動を元に戻しました。');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="flex items-center gap-1 rounded-lg border border-[#00C7BE]/18 bg-white px-2.5 py-1.5 text-xs font-medium text-[#18302E] hover:bg-slate-100 dark:border-[#63E6E2]/25 dark:bg-[#162626] dark:text-[#D5F5F3]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>1つ戻す</span>
                </button>
              )}
            </div>

            {ollamaState.queueCount > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200">
                🟡 Ollama 待機キュー: {ollamaState.queueCount} 件（接続復旧時に自動再開します）
              </div>
            )}

            {/* プレビュー承認カード */}
            {proposals.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[#2D4A48] dark:text-[#B0D6D3]">
                    承認待ちの分類案 ({proposals.length}件)
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleApproveSelected()}
                    className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <Check className="h-3 w-3" />
                    <span>承認したものを一括移動</span>
                  </button>
                </div>

                {proposals.map((raw) => {
                  const p = getMergedProposal(raw);
                  const checked = selectedIds[p.bookmarkId] ?? true;

                  return (
                    <div
                      key={p.bookmarkId}
                      className="space-y-2 rounded-xl border border-[#00C7BE]/18 bg-white p-3 dark:border-[#63E6E2]/18 dark:bg-[#101C1C]/75"
                    >
                      <div className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setSelectedIds((prev) => ({
                              ...prev,
                              [p.bookmarkId]: e.target.checked,
                            }))
                          }
                          className="mt-1 accent-[#00C7BE]"
                        />
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <input
                            type="text"
                            value={p.suggestedTitle}
                            onChange={(e) =>
                              setEditedProposals((prev) => ({
                                ...prev,
                                [p.bookmarkId]: {
                                  ...(prev[p.bookmarkId] ?? {}),
                                  suggestedTitle: e.target.value,
                                },
                              }))
                            }
                            className="w-full rounded border border-[#00C7BE]/18 bg-white/70 px-2 py-1 text-xs font-medium text-[#0C1A19] outline-none focus:border-[#00C7BE] dark:border-[#63E6E2]/25 dark:bg-[#162626] dark:text-[#F0FDFC]"
                          />
                          <div className="truncate text-[10px] text-slate-400">{p.url}</div>

                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={p.folderPath}
                              onChange={(e) =>
                                setEditedProposals((prev) => ({
                                  ...prev,
                                  [p.bookmarkId]: {
                                    ...(prev[p.bookmarkId] ?? {}),
                                    folderPath: e.target.value,
                                  },
                                }))
                              }
                              className="min-w-0 flex-1 rounded border border-[#00C7BE]/18 bg-white px-2 py-0.5 text-[11px] text-[#18302E] outline-none focus:border-[#00C7BE] dark:border-[#63E6E2]/25 dark:bg-[#101C1C] dark:text-[#D5F5F3]"
                            />
                            {p.isNewFolder && (
                              <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                                ✨ 新規作成
                              </span>
                            )}
                          </div>

                          {p.tags.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {p.tags.map((t) => (
                                <span
                                  key={t}
                                  className="rounded bg-[#00C7BE]/12 px-1.5 py-0.5 text-[10px] font-medium text-[#008F88] dark:bg-[#63E6E2]/15 dark:text-[#63E6E2]"
                                >
                                  #{t}
                                </span>
                              ))}
                            </div>
                          )}

                          {p.summary && (
                            <p className="whitespace-pre-line text-[11px] text-[#2D4A48] dark:text-[#B0D6D3]">
                              {p.summary}
                            </p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => void onDiscardProposal(p.bookmarkId)}
                          title="提案を破棄"
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-[#2D4A48] dark:hover:bg-slate-800"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* 未解析の Dump アイテム */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[#2D4A48] dark:text-[#B0D6D3]">
                未解析の Dump 項目 ({unanalyzedItems.length}件)
              </div>
              {unanalyzedItems.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#00C7BE]/18 py-8 text-center text-xs text-slate-400 dark:border-[#63E6E2]/18">
                  <Archive className="mb-1.5 h-5 w-5 text-slate-300 dark:text-[#2D4A48]" />
                  <span>未解析の Dump 項目はありません。</span>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-[#00C7BE]/18 bg-white dark:divide-slate-800 dark:border-[#63E6E2]/18 dark:bg-[#101C1C]/70">
                  {unanalyzedItems.map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs text-[#0C1A19] dark:text-[#F0FDFC]">
                          {item.title || item.url}
                        </div>
                        <div className="truncate text-[10px] text-slate-400">{item.url}</div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onAnalyzeOne(item.id)}
                        className="shrink-0 rounded-md border border-[#00C7BE]/18 px-2 py-1 text-[11px] font-medium text-[#008F88] hover:bg-[#00C7BE]/12 dark:border-[#63E6E2]/25 dark:text-[#63E6E2] dark:hover:bg-indigo-950/50"
                      >
                        解析
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          /* URLヘルス＆重複チェック */
          <div className="space-y-4">
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const res = await onRunHealthCheck('dump');
                    setIssues(res);
                    setMessage(`Dump 内をチェックしました（異常: ${res.length}件）`);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="flex items-center gap-1 rounded-lg bg-[#00C7BE] dark:bg-[#63E6E2] dark:text-black px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#009992] dark:hover:bg-[#4fd9d4] disabled:opacity-50"
              >
                <HeartPulse className="h-3.5 w-3.5" />
                <span>Dumpをチェック</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const res = await onRunHealthCheck('all');
                    setIssues(res);
                    setMessage(`全ブックマークをチェックしました（異常: ${res.length}件）`);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="flex items-center gap-1 rounded-lg border border-[#00C7BE]/18 bg-white px-2.5 py-1.5 text-xs font-medium text-[#18302E] hover:bg-slate-100 dark:border-[#63E6E2]/25 dark:bg-[#162626] dark:text-[#D5F5F3]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                <span>全BMをチェック</span>
              </button>
            </div>

            {/* 異常URL一覧 */}
            <div className="space-y-2">
              <h3 className="flex items-center gap-1 text-xs font-semibold text-[#18302E] dark:text-[#D5F5F3]">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                <span>リンク切れ・リダイレクト ({issues.length}件)</span>
              </h3>
              {issues.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#00C7BE]/18 p-4 text-center text-xs text-slate-400 dark:border-[#63E6E2]/18">
                  検出された異常はありません。
                </div>
              ) : (
                <div className="space-y-2">
                  {issues.map((issue) => (
                    <div
                      key={issue.bookmarkId}
                      className="space-y-1.5 rounded-xl border border-[#00C7BE]/18 bg-white p-2.5 dark:border-[#63E6E2]/18 dark:bg-[#101C1C]/75"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-medium text-[#0C1A19] dark:text-[#F0FDFC]">
                          {issue.title}
                        </span>
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            issue.healthStatus === 'broken'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                              : 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300'
                          }`}
                        >
                          {issue.healthStatus === 'broken'
                            ? `リンク切れ${issue.statusCode ? ` (${issue.statusCode})` : ''}`
                            : 'リダイレクト'}
                        </span>
                      </div>
                      <div className="truncate text-[10px] text-slate-400">{issue.url}</div>
                      {issue.redirectUrl && (
                        <div className="truncate text-[10px] text-emerald-600 dark:text-emerald-400">
                          → {issue.redirectUrl}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {issue.healthStatus === 'broken' && (
                          <a
                            href={`https://web.archive.org/web/*/${issue.url}`}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1 rounded bg-sky-50 px-2 py-1 text-[10px] font-medium text-sky-700 hover:bg-sky-100 dark:bg-sky-950/60 dark:text-sky-300"
                          >
                            <ExternalLink className="h-3 w-3" />
                            <span>Wayback Machineで開く</span>
                          </a>
                        )}
                        {issue.healthStatus === 'redirect' && issue.redirectUrl && (
                          <button
                            type="button"
                            onClick={async () => {
                              await onUpdateBookmarkUrl(issue.bookmarkId, issue.redirectUrl!);
                              setIssues((prev) =>
                                prev.filter((i) => i.bookmarkId !== issue.bookmarkId),
                              );
                            }}
                            className="rounded bg-emerald-600 px-2 py-1 text-[10px] font-medium text-white hover:bg-emerald-700"
                          >
                            移動先URLへ更新
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            await onRemoveBookmark(issue.bookmarkId, false);
                            setIssues((prev) =>
                              prev.filter((i) => i.bookmarkId !== issue.bookmarkId),
                            );
                          }}
                          className="flex items-center gap-1 rounded bg-rose-50 px-2 py-1 text-[10px] font-medium text-rose-600 hover:bg-rose-100 dark:bg-rose-950/60 dark:text-rose-400"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>削除</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 重複URL一覧 */}
            <div className="space-y-2">
              <h3 className="flex items-center gap-1 text-xs font-semibold text-[#18302E] dark:text-[#D5F5F3]">
                <Copy className="h-3.5 w-3.5 text-[#00C7BE]" />
                <span>重複 URL ({duplicateGroups.length}グループ)</span>
              </h3>
              {duplicateGroups.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#00C7BE]/18 p-4 text-center text-xs text-slate-400 dark:border-[#63E6E2]/18">
                  重複しているブックマークはありません。
                </div>
              ) : (
                duplicateGroups.map((group) => (
                  <div
                    key={group.normalizedUrl}
                    className="space-y-1.5 rounded-xl border border-[#00C7BE]/18 bg-white p-2.5 dark:border-[#63E6E2]/18 dark:bg-[#101C1C]/75"
                  >
                    <div className="truncate text-[10px] font-medium text-slate-500">
                      {group.normalizedUrl}
                    </div>
                    {group.items.map((item) => (
                      <div
                        key={item.bookmarkId}
                        className="flex items-center justify-between gap-2 text-[11px]"
                      >
                        <span className="truncate text-[#18302E] dark:text-[#D5F5F3]">
                          [{item.folderPath}] {item.title}
                        </span>
                        <button
                          type="button"
                          onClick={() => void onRemoveBookmark(item.bookmarkId, false)}
                          className="shrink-0 text-rose-500 hover:text-rose-700"
                        >
                          削除
                        </button>
                      </div>
                    ))}
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
