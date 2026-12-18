import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FolderTree,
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
  DumpAnalysisPhase,
  DumpAnalysisProgress,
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
  analysisProgress: DumpAnalysisProgress;
  pcName: string;
  allowFullBookmarkCheck: boolean;
  excludedFolderIds: string[];
  onChangeExcludedFolderIds: (ids: string[]) => void;
  onAnalyzeAll: () => Promise<{ queued: boolean; analyzedCount: number }>;
  onAnalyzeOne: (bookmarkId: string) => Promise<{ queued: boolean; analyzedCount: number }>;
  onApproveProposals: (proposals: DumpProposal[]) => Promise<void>;
  onDiscardProposal: (bookmarkId: string) => Promise<void>;
  onUndoLastMove: () => Promise<void>;
  onRunHealthCheck: (scope: 'dump' | 'all', excludedFolderIds?: string[]) => Promise<HealthCheckIssue[]>;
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

function countBookmarksInNode(node: BookmarkNodeDTO): number {
  if (node.url) return 1;
  return (node.children ?? []).reduce((sum, child) => sum + countBookmarksInNode(child), 0);
}

function collectIncludedBookmarks(
  nodes: BookmarkNodeDTO[],
  excludedIds: Set<string>,
  acc: { node: BookmarkNodeDTO; folderPath: string }[] = [],
): { node: BookmarkNodeDTO; folderPath: string }[] {
  for (const node of nodes) {
    if (!node.url && excludedIds.has(node.id)) continue;
    if (node.url) {
      acc.push({ node, folderPath: node.folderPath || 'ルート' });
    } else if (node.children) {
      collectIncludedBookmarks(node.children, excludedIds, acc);
    }
  }
  return acc;
}

function buildFolderMaps(nodes: BookmarkNodeDTO[]) {
  const parentMap = new Map<string, string | null>();
  const childrenFolderMap = new Map<string, string[]>();

  const walk = (list: BookmarkNodeDTO[], parentId: string | null) => {
    for (const node of list) {
      if (node.url) continue;
      parentMap.set(node.id, parentId);
      const childFolders = (node.children ?? []).filter((c) => !c.url).map((c) => c.id);
      childrenFolderMap.set(node.id, childFolders);
      if (node.children?.length) {
        walk(node.children, node.id);
      }
    }
  };
  walk(nodes, null);
  return { parentMap, childrenFolderMap };
}

export const DumpView: React.FC<DumpViewProps> = ({
  tree,
  flatBookmarks,
  ollamaState,
  proposals,
  undoSnapshot,
  analysisProgress,
  pcName,
  allowFullBookmarkCheck,
  excludedFolderIds,
  onChangeExcludedFolderIds,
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
  const [isFolderPickerOpen, setIsFolderPickerOpen] = useState(false);
  const [expandedFolderIds, setExpandedFolderIds] = useState<Record<string, boolean>>({});

  const excludedSet = useMemo(() => new Set(excludedFolderIds), [excludedFolderIds]);
  const { parentMap, childrenFolderMap } = useMemo(() => buildFolderMaps(tree), [tree]);

  const isFolderIncluded = (folderId: string): boolean => {
    let cur: string | null | undefined = folderId;
    while (cur) {
      if (excludedSet.has(cur)) return false;
      cur = parentMap.get(cur) ?? null;
    }
    return true;
  };

  const toggleFolderIncluded = (folderId: string) => {
    const next = new Set(excludedSet);

    const removeDescendants = (id: string) => {
      for (const childId of childrenFolderMap.get(id) ?? []) {
        next.delete(childId);
        removeDescendants(childId);
      }
    };

    if (isFolderIncluded(folderId)) {
      next.add(folderId);
      removeDescendants(folderId);
    } else {
      next.delete(folderId);
      removeDescendants(folderId);

      // 祖先が除外されている場合は、最も上の除外祖先から対象までの経路を展開して兄弟を除外する
      const chain: string[] = [];
      let cur: string | null | undefined = folderId;
      while (cur) {
        chain.unshift(cur);
        cur = parentMap.get(cur) ?? null;
      }

      const firstExcludedIdx = chain.findIndex((id) => next.has(id));
      if (firstExcludedIdx !== -1) {
        for (let i = firstExcludedIdx; i < chain.length - 1; i++) {
          const ancestorId = chain[i];
          const nextOnPath = chain[i + 1];
          next.delete(ancestorId);
          for (const siblingId of childrenFolderMap.get(ancestorId) ?? []) {
            if (siblingId !== nextOnPath) {
              next.add(siblingId);
            }
          }
        }
      }
    }

    onChangeExcludedFolderIds(Array.from(next));
  };

  const includedBookmarks = useMemo(
    () => collectIncludedBookmarks(tree, excludedSet),
    [tree, excludedSet],
  );
  const totalBookmarkCount = flatBookmarks.length;
  const includedBookmarkCount = includedBookmarks.length;

  const dumpItems = useMemo(() => findDumpItems(tree), [tree]);
  const proposalIds = useMemo(() => new Set(proposals.map((p) => p.bookmarkId)), [proposals]);
  const unanalyzedItems = useMemo(
    () => dumpItems.filter((item) => !proposalIds.has(item.id)),
    [dumpItems, proposalIds],
  );

  const duplicateGroups = useMemo<DuplicateGroup[]>(() => {
    const map = new Map<string, DuplicateGroup['items']>();
    for (const item of includedBookmarks) {
      if (!item.node.url) continue;
      const norm = normalizeUrl(item.node.url);
      if (!norm) continue;
      const list = map.get(norm) ?? [];
      list.push({
        bookmarkId: item.node.id,
        title: item.node.title || item.node.url,
        url: item.node.url,
        folderPath: item.folderPath,
      });
      map.set(norm, list);
    }
    return Array.from(map.entries())
      .filter(([, items]) => items.length > 1)
      .map(([normalizedUrl, items]) => ({ normalizedUrl, items }));
  }, [includedBookmarks]);

  const getMergedProposal = (p: DumpProposal): DumpProposal => ({
    ...p,
    ...(editedProposals[p.bookmarkId] ?? {}),
  });

  const isAnalyzing = busy || analysisProgress.running;

  const phaseLabelMap: Record<DumpAnalysisPhase, string> = {
    idle: '待機中',
    connecting: '接続確認中',
    fetching: 'ページ取得中',
    thinking: 'AI推論中',
    saving: '保存中',
    done: '完了',
    error: 'エラー',
  };

  const handleAnalyzeOne = async (bookmarkId: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await onAnalyzeOne(bookmarkId);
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
                disabled={isAnalyzing || dumpItems.length === 0}
                onClick={() => void handleAnalyzeAll()}
                className="flex items-center gap-1 rounded-lg bg-[#00C7BE] dark:bg-[#63E6E2] dark:text-black px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#009992] dark:hover:bg-[#4fd9d4] disabled:opacity-50"
              >
                <Sparkles className={`h-3.5 w-3.5 ${isAnalyzing ? 'animate-pulse' : ''}`} />
                <span>{isAnalyzing ? '解析中...' : `Dumpを一括解析 (${dumpItems.length})`}</span>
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

            {analysisProgress.running && (
              <div className="space-y-2 rounded-xl border border-[#00C7BE]/35 bg-[#00C7BE]/8 p-3 dark:border-[#63E6E2]/35 dark:bg-[#63E6E2]/10">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#008F88] dark:text-[#63E6E2]">
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    <span>
                      解析中 ({analysisProgress.currentIndex}/{Math.max(1, analysisProgress.total)})
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {analysisProgress.model && (
                      <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] text-[#2D4A48] dark:bg-[#101C1C] dark:text-[#B0D6D3]">
                        {analysisProgress.model}
                      </span>
                    )}
                    <span className="rounded-full bg-[#00C7BE]/20 px-2 py-0.5 text-[10px] font-medium text-[#007D77] dark:bg-[#63E6E2]/20 dark:text-[#63E6E2]">
                      {phaseLabelMap[analysisProgress.phase]}
                    </span>
                  </div>
                </div>

                {analysisProgress.total > 0 && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-[#00C7BE] transition-all duration-300 dark:bg-[#63E6E2]"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            (analysisProgress.currentIndex / analysisProgress.total) * 100,
                          ),
                        )}%`,
                      }}
                    />
                  </div>
                )}

                {analysisProgress.currentTitle && (
                  <div className="space-y-0.5">
                    <div className="truncate text-xs font-medium text-[#0C1A19] dark:text-[#F0FDFC]">
                      {analysisProgress.currentTitle}
                    </div>
                    {analysisProgress.currentUrl && (
                      <div className="truncate text-[10px] text-slate-400">
                        {analysisProgress.currentUrl}
                      </div>
                    )}
                  </div>
                )}

                {analysisProgress.detail && (
                  <div className="text-[11px] text-[#2D4A48] dark:text-[#B0D6D3]">
                    {analysisProgress.detail}
                  </div>
                )}

                {analysisProgress.snippetPreview && (
                  <div className="space-y-1">
                    <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      取得したページ情報
                    </div>
                    <div className="tabby-scroll max-h-14 overflow-y-auto rounded bg-white/70 p-1.5 text-[10px] text-[#2D4A48] dark:bg-[#101C1C]/80 dark:text-[#B0D6D3]">
                      {analysisProgress.snippetPreview}
                    </div>
                  </div>
                )}

                {analysisProgress.streamText && (
                  <div className="space-y-1">
                    <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      AI 出力（リアルタイム）
                    </div>
                    <pre className="tabby-scroll max-h-32 overflow-y-auto whitespace-pre-wrap break-all rounded bg-black/5 p-2 font-mono text-[10px] text-[#0C1A19] dark:bg-black/30 dark:text-[#D5F5F3]">
                      {analysisProgress.streamText}
                    </pre>
                  </div>
                )}
              </div>
            )}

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
                  {unanalyzedItems.map((item) => {
                    const isItemAnalyzing =
                      analysisProgress.running && analysisProgress.currentBookmarkId === item.id;
                    return (
                      <div
                        key={item.id}
                        className={`flex items-center justify-between gap-2 px-3 py-2 ${
                          isItemAnalyzing ? 'bg-[#00C7BE]/10 dark:bg-[#63E6E2]/10' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs text-[#0C1A19] dark:text-[#F0FDFC]">
                            {item.title || item.url}
                          </div>
                          <div className="truncate text-[10px] text-slate-400">{item.url}</div>
                        </div>
                        <button
                          type="button"
                          disabled={isAnalyzing}
                          onClick={() => void handleAnalyzeOne(item.id)}
                          className="shrink-0 rounded-md border border-[#00C7BE]/18 px-2 py-1 text-[11px] font-medium text-[#008F88] hover:bg-[#00C7BE]/12 disabled:opacity-50 dark:border-[#63E6E2]/25 dark:text-[#63E6E2] dark:hover:bg-indigo-950/50"
                        >
                          {isItemAnalyzing ? '解析中...' : '解析'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        ) : (
          /* URLヘルス＆重複チェック */
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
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
                disabled={busy || includedBookmarkCount === 0 || !allowFullBookmarkCheck}
                title={
                  !allowFullBookmarkCheck
                    ? 'この端末では全BMチェックが無効です（設定画面から変更可能）'
                    : undefined
                }
                onClick={async () => {
                  setBusy(true);
                  try {
                    const res = await onRunHealthCheck('all', excludedFolderIds);
                    setIssues(res);
                    setMessage(
                      `対象ブックマーク（${includedBookmarkCount}件）をチェックしました（異常: ${res.length}件）`,
                    );
                  } catch (err) {
                    setMessage(err instanceof Error ? err.message : '全BMチェックに失敗しました');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="flex items-center gap-1 rounded-lg border border-[#00C7BE]/18 bg-white px-2.5 py-1.5 text-xs font-medium text-[#18302E] hover:bg-slate-100 disabled:opacity-50 dark:border-[#63E6E2]/25 dark:bg-[#162626] dark:text-[#D5F5F3]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                <span>全BMをチェック</span>
              </button>
              <button
                type="button"
                onClick={() => setIsFolderPickerOpen((prev) => !prev)}
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  isFolderPickerOpen || excludedFolderIds.length > 0
                    ? 'border-[#00C7BE] bg-[#00C7BE]/10 text-[#008F88] dark:border-[#63E6E2] dark:bg-[#63E6E2]/15 dark:text-[#63E6E2]'
                    : 'border-[#00C7BE]/18 bg-white text-[#2D4A48] hover:bg-slate-100 dark:border-[#63E6E2]/25 dark:bg-[#162626] dark:text-[#B0D6D3]'
                }`}
              >
                <FolderTree className="h-3.5 w-3.5" />
                <span>対象フォルダ</span>
                {excludedFolderIds.length > 0 && (
                  <span className="rounded-full bg-[#00C7BE]/20 px-1.5 py-0.2 text-[10px] dark:bg-[#63E6E2]/20">
                    {includedBookmarkCount}/{totalBookmarkCount}
                  </span>
                )}
              </button>
            </div>

            {!allowFullBookmarkCheck && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200">
                この端末（{pcName.trim() || 'MainPC'}）では全BMチェックが無効です。実行する場合は設定画面の「基本設定」から許可してください。
              </div>
            )}

            {isFolderPickerOpen && (
              <div className="space-y-2 rounded-xl border border-[#00C7BE]/20 bg-white/80 p-2.5 dark:border-[#63E6E2]/20 dark:bg-[#101C1C]/80">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-[#18302E] dark:text-[#D5F5F3]">
                    対象フォルダ（{includedBookmarkCount} / {totalBookmarkCount}件）
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onChangeExcludedFolderIds([])}
                      className="rounded px-1.5 py-0.5 text-[10px] font-medium text-[#008F88] hover:bg-[#00C7BE]/10 dark:text-[#63E6E2]"
                    >
                      すべて含める
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeExcludedFolderIds(
                          tree.filter((n) => !n.url).map((n) => n.id),
                        )
                      }
                      className="rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-slate-800"
                    >
                      すべて外す
                    </button>
                  </div>
                </div>

                <div className="tabby-scroll max-h-56 space-y-0.5 overflow-y-auto pr-1">
                  {(() => {
                    const renderFolderNodes = (nodes: BookmarkNodeDTO[], depth: number) =>
                      nodes
                        .filter((n) => !n.url)
                        .map((folder) => {
                          const childFolders = (folder.children ?? []).filter((c) => !c.url);
                          const hasChildren = childFolders.length > 0;
                          const isExpanded = expandedFolderIds[folder.id] ?? depth === 0;
                          const checked = isFolderIncluded(folder.id);
                          const count = countBookmarksInNode(folder);

                          return (
                            <div key={folder.id}>
                              <div
                                className="flex items-center gap-1.5 rounded px-1 py-1 text-xs hover:bg-slate-100/80 dark:hover:bg-slate-800/60"
                                style={{ paddingLeft: `${depth * 14 + 4}px` }}
                              >
                                {hasChildren ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedFolderIds((prev) => ({
                                        ...prev,
                                        [folder.id]: !isExpanded,
                                      }))
                                    }
                                    className="rounded p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                                  >
                                    {isExpanded ? (
                                      <ChevronDown className="h-3 w-3" />
                                    ) : (
                                      <ChevronRight className="h-3 w-3" />
                                    )}
                                  </button>
                                ) : (
                                  <span className="w-4 shrink-0" />
                                )}

                                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleFolderIncluded(folder.id)}
                                    className="h-3.5 w-3.5 shrink-0 rounded accent-[#00C7BE] dark:accent-[#63E6E2]"
                                  />
                                  <span className="truncate text-[11px] text-[#18302E] dark:text-[#D5F5F3]">
                                    {folder.title || '(無題フォルダ)'}
                                  </span>
                                  <span className="shrink-0 text-[10px] text-slate-400">
                                    ({count})
                                  </span>
                                </label>
                              </div>
                              {hasChildren && isExpanded && renderFolderNodes(childFolders, depth + 1)}
                            </div>
                          );
                        });
                    return renderFolderNodes(tree, 0);
                  })()}
                </div>
              </div>
            )}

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
