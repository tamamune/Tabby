import React, { useEffect, useState } from 'react';
import { CloudDownload, Laptop, Sparkles, X } from 'lucide-react';
import type { ConfigImportOptions, RemoteConfigSummary } from '@/types';

interface SetupWizardModalProps {
  initialConfigs?: RemoteConfigSummary[];
  onLoadConfigs: () => Promise<RemoteConfigSummary[]>;
  onImport: (fileId: string, options: ConfigImportOptions) => Promise<void>;
  onDismiss: () => Promise<void>;
}

type WizardMode = 'new' | 'full' | 'partial';

export const SetupWizardModal: React.FC<SetupWizardModalProps> = ({
  initialConfigs,
  onLoadConfigs,
  onImport,
  onDismiss,
}) => {
  const [configs, setConfigs] = useState<RemoteConfigSummary[]>(initialConfigs ?? []);
  const [selectedFileId, setSelectedFileId] = useState<string>(initialConfigs?.[0]?.fileId ?? '');
  const [mode, setMode] = useState<WizardMode>('new');
  const [isLoading, setIsLoading] = useState(!initialConfigs);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [partialOpts, setPartialOpts] = useState({
    includeTheme: true,
    includeNotch: true,
    includeTabAutoClose: true,
    includeOllama: true,
    includePrompts: true,
    includeBasic: true,
    includeHealthCheck: true,
  });

  useEffect(() => {
    if (initialConfigs) return;
    let active = true;
    onLoadConfigs()
      .then((list) => {
        if (!active) return;
        setConfigs(list);
        if (list[0]) setSelectedFileId(list[0].fileId);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : '設定一覧の取得に失敗しました');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialConfigs, onLoadConfigs]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      if (mode === 'new') {
        await onDismiss();
      } else {
        if (!selectedFileId) {
          throw new Error('引き継ぎ元の設定ファイルを選択してください。');
        }
        await onImport(selectedFileId, {
          fullRestore: mode === 'full',
          ...partialOpts,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '処理に失敗しました');
      setIsSubmitting(false);
    }
  };

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/50 p-3">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm space-y-3 rounded-xl border border-[#00C7BE]/18 bg-white p-4 shadow-2xl dark:border-[#63E6E2]/25 dark:bg-[#101C1C]"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0C1A19] dark:text-[#F0FDFC]">
            <Sparkles className="h-4 w-4 text-[#00C7BE]" />
            <span>Google Drive 設定引き継ぎ</span>
          </div>
          <button
            type="button"
            onClick={() => void onDismiss()}
            aria-label="閉じる"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Google Drive 上に既存の PC 設定が見つかりました。セットアップ方法を選択してください。
        </p>

        {isLoading ? (
          <div className="py-4 text-center text-xs text-slate-400">読み込み中...</div>
        ) : (
          <div className="space-y-2">
            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[#00C7BE]/18 p-2.5 text-xs dark:border-[#63E6E2]/25">
              <input
                type="radio"
                name="wizardMode"
                checked={mode === 'new'}
                onChange={() => setMode('new')}
                className="mt-0.5 accent-[#00C7BE]"
              />
              <div>
                <div className="font-medium text-[#0C1A19] dark:text-[#F0FDFC]">
                  新規PCとして設定を作成
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  現在のローカル設定をそのまま Drive へ保存します
                </div>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[#00C7BE]/18 p-2.5 text-xs dark:border-[#63E6E2]/25">
              <input
                type="radio"
                name="wizardMode"
                checked={mode === 'full'}
                onChange={() => setMode('full')}
                disabled={configs.length === 0}
                className="mt-0.5 accent-[#00C7BE]"
              />
              <div>
                <div className="font-medium text-[#0C1A19] dark:text-[#F0FDFC]">
                  既存PCの設定を丸ごと復元（再セットアップ）
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  PC名を含めて選択した設定ファイルを完全に引き継ぎます
                </div>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[#00C7BE]/18 p-2.5 text-xs dark:border-[#63E6E2]/25">
              <input
                type="radio"
                name="wizardMode"
                checked={mode === 'partial'}
                onChange={() => setMode('partial')}
                disabled={configs.length === 0}
                className="mt-0.5 accent-[#00C7BE]"
              />
              <div>
                <div className="font-medium text-[#0C1A19] dark:text-[#F0FDFC]">
                  他PCから設定を一部インポート
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  ホワイトリストやプロンプト等を選んでコピーします
                </div>
              </div>
            </label>

            {(mode === 'full' || mode === 'partial') && configs.length > 0 && (
              <div className="space-y-2 rounded-lg bg-white/70 p-2.5 dark:bg-[#162626]/60">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#2D4A48] dark:text-[#B0D6D3]">
                  <Laptop className="h-3.5 w-3.5" />
                  <span>引き継ぎ元のPC設定:</span>
                </div>
                <select
                  value={selectedFileId}
                  onChange={(e) => setSelectedFileId(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-[#0C1A19] dark:border-[#63E6E2]/25 dark:bg-[#101C1C] dark:text-[#F0FDFC]"
                >
                  {configs.map((c) => (
                    <option key={c.fileId} value={c.fileId}>
                      {c.pcName} ({c.fileName})
                    </option>
                  ))}
                </select>

                {mode === 'partial' && (
                  <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px] text-[#18302E] dark:text-[#B0D6D3]">
                    {(
                      [
                        ['includeTheme', 'テーマ設定'],
                        ['includeNotch', 'ノッチUI設定'],
                        ['includeTabAutoClose', 'タブ自動クローズ'],
                        ['includeOllama', 'Ollama設定'],
                        ['includePrompts', 'プロンプト'],
                        ['includeBasic', '基本設定（お気に入り等）'],
                        ['includeHealthCheck', '全BMチェック設定'],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={partialOpts[key]}
                          onChange={(e) =>
                            setPartialOpts((prev) => ({ ...prev, [key]: e.target.checked }))
                          }
                          className="accent-[#00C7BE]"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="rounded-md bg-rose-50 p-2 text-[11px] text-rose-600 dark:bg-rose-950/60 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => void onDismiss()}
            className="rounded-lg border border-[#00C7BE]/18 px-3 py-1.5 text-xs text-[#2D4A48] hover:bg-slate-100 dark:border-[#63E6E2]/25 dark:text-[#B0D6D3] dark:hover:bg-slate-800"
          >
            スキップ
          </button>
          <button
            type="submit"
            disabled={isSubmitting || isLoading}
            className="flex items-center gap-1 rounded-lg bg-[#00C7BE] dark:bg-[#63E6E2] dark:text-black px-3 py-1.5 text-xs font-medium text-white hover:bg-[#009992] dark:hover:bg-[#4fd9d4] disabled:opacity-50"
          >
            <CloudDownload className="h-3.5 w-3.5" />
            <span>{isSubmitting ? '処理中...' : '実行する'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
