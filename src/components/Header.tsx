import React from 'react';
import { Search, Settings, X } from 'lucide-react';

interface HeaderProps {
  mode: 'sidepanel' | 'overlay';
  searchQuery: string;
  onSearchChange: (value: string) => void;
  isSettingsOpen: boolean;
  onToggleSettings: () => void;
  onClose?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  mode,
  searchQuery,
  onSearchChange,
  isSettingsOpen,
  onToggleSettings,
  onClose,
}) => {
  return (
    <header className="flex shrink-0 items-center gap-2 border-b border-[#00C7BE]/15 bg-white/50 px-3 py-2.5 backdrop-blur-md dark:border-[#63E6E2]/15 dark:bg-black/30">
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#008F88]/70 dark:text-[#63E6E2]/70" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="タイトル・タグ・解説を検索..."
          aria-label="横断検索"
          className="h-8 w-full rounded-full border border-[#00C7BE]/20 bg-white/80 pl-8 pr-7 text-xs text-[#0C1A19] placeholder-neutral-400 outline-none transition focus:border-[#00C7BE] focus:bg-white dark:border-[#63E6E2]/20 dark:bg-[#101C1C]/80 dark:text-white dark:placeholder-neutral-500 dark:focus:border-[#63E6E2] dark:focus:bg-[#142424]"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            aria-label="検索をクリア"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-neutral-400 hover:bg-[#00C7BE]/15 hover:text-[#008F88] dark:hover:text-[#63E6E2]"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={onToggleSettings}
        aria-label="設定"
        title="設定"
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition ${
          isSettingsOpen
            ? 'border-[#00C7BE]/60 bg-[#00C7BE]/20 text-[#00857E] shadow-[0_0_10px_rgba(0,199,190,0.22)] dark:border-[#63E6E2]/60 dark:bg-[#63E6E2]/20 dark:text-[#63E6E2]'
            : 'border-[#00C7BE]/20 bg-white/75 text-neutral-600 hover:bg-[#00C7BE]/12 hover:text-[#00857E] dark:border-[#63E6E2]/20 dark:bg-[#101C1C]/80 dark:text-neutral-300 dark:hover:bg-[#63E6E2]/15 dark:hover:text-[#63E6E2]'
        }`}
      >
        <Settings className="h-4 w-4" />
      </button>

      {mode === 'overlay' && onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="パネルを閉じる"
          title="閉じる"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#00C7BE]/20 bg-white/75 text-neutral-500 transition hover:bg-[#00C7BE]/12 hover:text-[#00857E] dark:border-[#63E6E2]/20 dark:bg-[#101C1C]/80 dark:text-neutral-400 dark:hover:bg-[#63E6E2]/15 dark:hover:text-[#63E6E2]"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </header>
  );
};
