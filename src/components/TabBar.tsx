import React, { useId } from 'react';
import { Bot, CalendarDays, Folder, Layers } from 'lucide-react';
import type { MainTabId } from '@/types';

interface TabBarProps {
  activeTab: MainTabId;
  onSelectTab: (tab: MainTabId) => void;
  dumpPendingCount: number;
}

interface TabItem {
  id: MainTabId;
  label: string;
  icon: React.ReactNode;
}

const TABS: TabItem[] = [
  { id: 'bookmarks', label: 'BM', icon: <Folder className="h-3.5 w-3.5" /> },
  { id: 'tabs', label: 'タブ', icon: <Layers className="h-3.5 w-3.5" /> },
  { id: 'dump', label: 'Dump', icon: <Bot className="h-3.5 w-3.5" /> },
  { id: 'summary', label: 'まとめ', icon: <CalendarDays className="h-3.5 w-3.5" /> },
];

export const TabBar: React.FC<TabBarProps> = ({
  activeTab,
  onSelectTab,
  dumpPendingCount,
}) => {
  const listId = useId();
  const activeIndex = Math.max(
    0,
    TABS.findIndex((t) => t.id === activeTab),
  );

  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextIdx = idx;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      nextIdx = (idx + 1) % TABS.length;
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      nextIdx = (idx - 1 + TABS.length) % TABS.length;
    } else if (e.key === 'Home') {
      e.preventDefault();
      nextIdx = 0;
    } else if (e.key === 'End') {
      e.preventDefault();
      nextIdx = TABS.length - 1;
    } else {
      return;
    }
    const nextTab = TABS[nextIdx];
    if (nextTab) {
      onSelectTab(nextTab.id);
      document.getElementById(`${listId}-${nextTab.id}`)?.focus();
    }
  };

  return (
    <nav
      aria-label="メインタブ"
      className="shrink-0 border-b border-[#00C7BE]/15 bg-white/40 px-2.5 py-2 dark:border-[#63E6E2]/15 dark:bg-black/20"
    >
      <div
        role="tablist"
        aria-label="メインタブ"
        className="relative grid grid-cols-4 rounded-full border border-[#00C7BE]/25 bg-[#00C7BE]/[0.08] p-1 dark:border-[#63E6E2]/25 dark:bg-[#63E6E2]/[0.08]"
      >
        {/* Liquid Mint スライディングピル */}
        <div
          aria-hidden="true"
          style={{
            transform: `translateX(${activeIndex * 100}%)`,
            transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className="pointer-events-none absolute inset-y-1 left-1 w-[calc(25%-2px)] transition-transform duration-200"
        >
          <div className="h-full w-full rounded-full border border-[#00C7BE]/45 bg-gradient-to-b from-white/90 to-[#00C7BE]/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_2px_10px_rgba(0,199,190,0.22)] dark:border-[#63E6E2]/45 dark:from-[#63E6E2]/25 dark:to-[#00C7BE]/15 dark:shadow-[inset_0_1px_0_rgba(99,230,226,0.35),0_2px_10px_rgba(0,0,0,0.4)]" />
        </div>

        {TABS.map((tab, idx) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`${listId}-${tab.id}`}
              role="tab"
              type="button"
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              onClick={() => onSelectTab(tab.id)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={`relative z-10 flex cursor-pointer items-center justify-center gap-1.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C7BE] ${
                isActive
                  ? 'text-[#00857E] dark:text-[#63E6E2]'
                  : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
              }`}
            >
              <span className="shrink-0">{tab.icon}</span>
              <span>{tab.label}</span>
              {tab.id === 'dump' && dumpPendingCount > 0 && (
                <span className="inline-flex min-w-[16px] items-center justify-center rounded-full bg-[#00C7BE] px-1 py-0.5 text-[10px] font-semibold leading-none text-white dark:bg-[#63E6E2] dark:text-black">
                  {dumpPendingCount}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
