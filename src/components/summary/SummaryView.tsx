import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ExternalLink, FileText, RefreshCw, Sparkles } from 'lucide-react';
import {
  fetchSummaryContent,
  fetchTodayHistory,
  generateTodaySummary,
  listSummaryFiles,
} from '@/services/bridge';
import type { DailyHistoryEntry, SummaryFileItem } from '@/types';
import { extractHostname } from '@/utils/url';
import { MarkdownRenderer } from './MarkdownRenderer';

type SubView = 'today' | 'archive';

export const SummaryView: React.FC = () => {
  const [subView, setSubView] = useState<SubView>('today');
  const [history, setHistory] = useState<DailyHistoryEntry[]>([]);
  const [todayMarkdown, setTodayMarkdown] = useState<string | null>(null);
  const [files, setFiles] = useState<SummaryFileItem[]>([]);
  const [pcFilter, setPcFilter] = useState<string>('all');
  const [selectedFile, setSelectedFile] = useState<SummaryFileItem | null>(null);
  const [selectedContent, setSelectedContent] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadToday = async () => {
    try {
      const entries = await fetchTodayHistory();
      setHistory(entries);
    } catch {
      // ignore
    }
  };

  const loadArchive = async () => {
    try {
      const list = await listSummaryFiles();
      setFiles(list);
      if (list[0] && !selectedFile) {
        setSelectedFile(list[0]);
        const text = await fetchSummaryContent(list[0].fileName, list[0].fileId);
        setSelectedContent(text);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadToday();
    void loadArchive();
  }, []);

  const pcNames = useMemo(() => {
    const set = new Set(files.map((f) => f.pcName));
    return Array.from(set);
  }, [files]);

  const filteredFiles = useMemo(() => {
    if (pcFilter === 'all') return files;
    return files.filter((f) => f.pcName === pcFilter);
  }, [files, pcFilter]);

  const handleGenerateToday = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await generateTodaySummary();
      setTodayMarkdown(res.markdown);
      setMessage(
        res.appended
          ? `${res.fileName} にタイムスタンプ付きで追記しました。`
          : `${res.fileName} を生成・保存しました。`,
      );
      void loadArchive();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '生成に失敗しました');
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
            onClick={() => setSubView('today')}
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
              subView === 'today'
                ? 'bg-white text-[#008F88] shadow-sm dark:bg-[#162626] dark:text-[#63E6E2]'
                : 'text-[#2D4A48] hover:bg-slate-200/60 dark:text-slate-400'
            }`}
          >
            ✨ 今日のまとめ
          </button>
          <button
            type="button"
            onClick={() => {
              setSubView('archive');
              void loadArchive();
            }}
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
              subView === 'archive'
                ? 'bg-white text-[#008F88] shadow-sm dark:bg-[#162626] dark:text-[#63E6E2]'
                : 'text-[#2D4A48] hover:bg-slate-200/60 dark:text-slate-400'
            }`}
          >
            📅 過去の振り返り ({files.length})
          </button>
        </div>
      </div>

      {message && (
        <div className="mx-2.5 mt-2 rounded-lg bg-slate-800 px-3 py-1.5 text-[11px] text-white dark:bg-slate-700">
          {message}
        </div>
      )}

      <div className="tabby-scroll flex-1 space-y-3 overflow-y-auto p-2.5">
        {subView === 'today' ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={busy || history.length === 0}
                onClick={() => void handleGenerateToday()}
                className="flex items-center gap-1.5 rounded-lg bg-[#00C7BE] dark:bg-[#63E6E2] dark:text-black px-3 py-1.5 text-xs font-medium text-white hover:bg-[#009992] dark:hover:bg-[#4fd9d4] disabled:opacity-50"
              >
                <Sparkles className={`h-3.5 w-3.5 ${busy ? 'animate-pulse' : ''}`} />
                <span>{busy ? 'まとめ生成中...' : '今日のまとめを生成'}</span>
              </button>

              <button
                type="button"
                onClick={() => void loadToday()}
                title="履歴を更新"
                className="rounded-lg border border-[#00C7BE]/18 bg-white p-1.5 text-slate-500 hover:bg-slate-100 dark:border-[#63E6E2]/25 dark:bg-[#162626] dark:text-[#B0D6D3]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>

            {todayMarkdown && (
              <div className="rounded-xl border border-[#00C7BE]/30 bg-[#00C7BE]/10 p-3 dark:border-[#63E6E2]/30 dark:bg-[#63E6E2]/10">
                <MarkdownRenderer content={todayMarkdown} />
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-[#18302E] dark:text-[#D5F5F3]">
                  本日の閲覧履歴 ({history.length}件)
                </span>
                <span>※ホワイトリスト除外済</span>
              </div>

              {history.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#00C7BE]/18 py-8 text-center text-xs text-slate-400 dark:border-[#63E6E2]/18">
                  本日の閲覧履歴はまだありません。
                </div>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-[#00C7BE]/18 bg-white dark:divide-slate-800 dark:border-[#63E6E2]/18 dark:bg-[#101C1C]/70">
                  {history.map((item) => (
                    <a
                      key={item.url}
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-white/70 dark:hover:bg-slate-800/60"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs text-[#0C1A19] dark:text-[#F0FDFC]">
                          {item.title}
                        </div>
                        <div className="truncate text-[10px] text-slate-400">
                          {extractHostname(item.url)} ・{' '}
                          {new Date(item.lastVisitedAt).toLocaleTimeString('ja-JP', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </div>
                      <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="space-y-3">
            {/* PC フィルタ */}
            {pcNames.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setPcFilter('all')}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                    pcFilter === 'all'
                      ? 'border-[#00C7BE] bg-[#00C7BE]/12 text-[#008F88] dark:border-[#63E6E2] dark:bg-[#63E6E2]/15 dark:text-[#63E6E2]'
                      : 'border-[#00C7BE]/18 text-[#2D4A48] dark:border-[#63E6E2]/25 dark:text-[#B0D6D3]'
                  }`}
                >
                  すべて
                </button>
                {pcNames.map((pc) => (
                  <button
                    key={pc}
                    type="button"
                    onClick={() => setPcFilter(pc)}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                      pcFilter === pc
                        ? 'border-[#00C7BE] bg-[#00C7BE]/12 text-[#008F88] dark:border-[#63E6E2] dark:bg-[#63E6E2]/15 dark:text-[#63E6E2]'
                        : 'border-[#00C7BE]/18 text-[#2D4A48] dark:border-[#63E6E2]/25 dark:text-[#B0D6D3]'
                    }`}
                  >
                    💻 {pc}
                  </button>
                ))}
              </div>
            )}

            {filteredFiles.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#00C7BE]/18 py-10 text-center text-xs text-slate-400 dark:border-[#63E6E2]/18">
                <CalendarDays className="mb-2 h-6 w-6 text-slate-300 dark:text-[#2D4A48]" />
                <span>保存された日次まとめはまだありません。</span>
              </div>
            ) : (
              <>
                <div className="divide-y divide-slate-100 rounded-xl border border-[#00C7BE]/18 bg-white dark:divide-slate-800 dark:border-[#63E6E2]/18 dark:bg-[#101C1C]/70">
                  {filteredFiles.map((f) => {
                    const active = selectedFile?.fileName === f.fileName;
                    return (
                      <button
                        key={f.fileName}
                        type="button"
                        onClick={async () => {
                          setSelectedFile(f);
                          const text = await fetchSummaryContent(f.fileName, f.fileId);
                          setSelectedContent(text);
                        }}
                        className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition ${
                          active
                            ? 'bg-[#00C7BE]/10 dark:bg-[#63E6E2]/15'
                            : 'hover:bg-white/70 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="h-3.5 w-3.5 shrink-0 text-[#00C7BE]" />
                          <span className="truncate text-xs font-medium text-[#0C1A19] dark:text-[#F0FDFC]">
                            {f.date} ({f.pcName})
                          </span>
                        </div>
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-[#162626] dark:text-slate-400">
                          {f.source === 'drive' ? '☁️ Drive' : '💾 ローカル'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {selectedContent && (
                  <div className="rounded-xl border border-[#00C7BE]/18 bg-white p-3 dark:border-[#63E6E2]/18 dark:bg-[#101C1C]/75">
                    <MarkdownRenderer content={selectedContent} />
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
