import React from 'react';
import type { AppStatus } from '@/types';

interface FooterProps {
  status: AppStatus;
  pcName: string;
}

export const Footer: React.FC<FooterProps> = ({ status, pcName }) => {
  const renderOllamaStatus = () => {
    if (status.ollamaStatus === 'connected') {
      return '🟢 Ollama接続済';
    }
    if (status.ollamaStatus === 'queued') {
      return `🟡 待機キュー: ${status.ollamaQueueCount}件`;
    }
    return '⚪ Ollama未接続';
  };

  const renderDriveStatus = () => {
    if (status.driveSyncStatus === 'syncing') {
      return '🔄 同期中';
    }
    if (status.driveSyncStatus === 'synced') {
      return '☁️ 同期済';
    }
    return '☁️ オフライン';
  };

  return (
    <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-[#00C7BE]/15 bg-white/50 px-3 py-1.5 text-[11px] text-neutral-600 backdrop-blur-md dark:border-[#63E6E2]/15 dark:bg-black/30 dark:text-neutral-400">
      <div className="flex items-center gap-2.5 truncate">
        <span className="truncate" title="Ollama 接続ステータス">
          {renderOllamaStatus()}
        </span>
        <span className="text-[#00C7BE]/30 dark:text-[#63E6E2]/25">|</span>
        <span className="truncate" title="Google Drive 同期ステータス">
          {renderDriveStatus()}
        </span>
      </div>
      <span
        className="shrink-0 font-medium text-[#00857E] dark:text-[#63E6E2]"
        title="現在のPC名"
      >
        💻 {pcName}
      </span>
    </footer>
  );
};
