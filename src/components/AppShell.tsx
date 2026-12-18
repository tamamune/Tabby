import React, { useEffect, useState } from 'react';
import { useBookmarks } from '@/hooks/useBookmarks';
import { useDriveSync } from '@/hooks/useDriveSync';
import { useDump } from '@/hooks/useDump';
import { useTabbyConfig } from '@/hooks/useTabbyConfig';
import { useTabs } from '@/hooks/useTabs';
import { useTheme } from '@/hooks/useTheme';
import type { AppStatus, MainTabId } from '@/types';
import { BookmarksView } from './bookmarks/BookmarksView';
import { SetupWizardModal } from './drive/SetupWizardModal';
import { DumpView } from './dump/DumpView';
import { Footer } from './Footer';
import { Header } from './Header';
import { SettingsView } from './SettingsView';
import { SummaryView } from './summary/SummaryView';
import { TabBar } from './TabBar';
import { TabsView } from './tabs/TabsView';

interface AppShellProps {
  mode: 'sidepanel' | 'overlay';
  initialTab?: MainTabId;
  onTabChange?: (tab: MainTabId) => void;
  onClose?: () => void;
}

export const AppShell: React.FC<AppShellProps> = ({
  mode,
  initialTab = 'bookmarks',
  onTabChange,
  onClose,
}) => {
  const { config, setTheme, updateConfig, updateNotchConfig } = useTabbyConfig();
  const resolvedTheme = useTheme(config.theme);

  const bookmarks = useBookmarks(config.unreadReminderDays);
  const tabs = useTabs();
  const drive = useDriveSync();
  const dump = useDump();

  const [activeTab, setActiveTab] = useState<MainTabId>(initialTab);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isManualWizardOpen, setIsManualWizardOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const handleSelectTab = (tab: MainTabId) => {
    setActiveTab(tab);
    onTabChange?.(tab);
  };

  const appStatus: AppStatus = {
    ollamaStatus: dump.ollamaState.status,
    ollamaQueueCount: dump.ollamaState.queueCount,
    driveSyncStatus: drive.state.status,
    dumpPendingCount: bookmarks.dumpCount,
  };

  const renderTabContent = () => {
    switch (activeTab) {
      case 'bookmarks':
        return (
          <BookmarksView
            tree={bookmarks.tree}
            metadata={bookmarks.metadata}
            flatBookmarks={bookmarks.flatBookmarks}
            tagCounts={bookmarks.tagCounts}
            unreadBookmarks={bookmarks.unreadBookmarks}
            unreadReminderDays={config.unreadReminderDays}
            searchQuery={searchQuery}
            isLoading={bookmarks.isLoading}
            error={bookmarks.error}
            onCreateFolder={bookmarks.createFolder}
            onRename={bookmarks.rename}
            onMove={bookmarks.move}
            onRemove={bookmarks.remove}
            onSaveFolderRule={bookmarks.saveFolderRule}
            onUpdateUrl={dump.updateBookmarkUrl}
            onBookmarkOpen={mode === 'overlay' ? onClose : undefined}
          />
        );
      case 'tabs':
        return (
          <TabsView
            windows={tabs.windows}
            sessions={tabs.sessions}
            now={tabs.now}
            tabAutoClose={config.tabAutoClose}
            searchQuery={searchQuery}
            isLoading={tabs.isLoading}
            error={tabs.error}
            onToggleFocusMode={async () => {
              await updateConfig((prev) => ({
                ...prev,
                tabAutoClose: {
                  ...prev.tabAutoClose,
                  focusMode: !prev.tabAutoClose.focusMode,
                },
              }));
            }}
            onToggleAutoCloseEnabled={async () => {
              await updateConfig((prev) => ({
                ...prev,
                tabAutoClose: {
                  ...prev.tabAutoClose,
                  enabled: !prev.tabAutoClose.enabled,
                },
              }));
            }}
            onFocusTab={tabs.focusTab}
            onCloseTab={tabs.closeTab}
            onSendToDump={tabs.sendUrlToDump}
            onSendToFavorites={tabs.sendUrlToFavorites}
            onToggleWindowAutoClose={tabs.toggleWindowAutoClose}
            onSaveWindowSession={tabs.saveWindowSession}
            onRestoreSession={tabs.restoreSession}
            onDeleteSession={tabs.deleteSession}
          />
        );
      case 'dump':
        return (
          <DumpView
            tree={bookmarks.tree}
            flatBookmarks={bookmarks.flatBookmarks}
            ollamaState={dump.ollamaState}
            proposals={dump.proposals}
            undoSnapshot={dump.undoSnapshot}
            analysisProgress={dump.analysisProgress}
            pcName={config.pcName}
            allowFullBookmarkCheck={config.allowFullBookmarkCheck}
            excludedFolderIds={config.healthCheckExcludedFolderIds}
            onChangeExcludedFolderIds={(ids) =>
              void updateConfig({ healthCheckExcludedFolderIds: ids })
            }
            onAnalyzeAll={dump.analyzeAll}
            onAnalyzeOne={dump.analyzeOne}
            onApproveProposals={dump.approveProposals}
            onDiscardProposal={dump.discardProposal}
            onUndoLastMove={dump.undoLastMove}
            onRunHealthCheck={dump.runHealthCheck}
            onUpdateBookmarkUrl={dump.updateBookmarkUrl}
            onRemoveBookmark={bookmarks.remove}
          />
        );
      case 'summary':
        return <SummaryView />;
    }
  };

  return (
    <div className={`h-full w-full ${resolvedTheme === 'dark' ? 'dark' : ''}`}>
      <div
        className={`tabby-root flex h-full w-full flex-col overflow-hidden text-[#0C1A19] dark:text-[#F0FDFC] ${
          mode === 'overlay' ? 'bg-transparent' : 'bg-[#F6FCFB] dark:bg-[#070E0E]'
        }`}
      >
      <Header
        mode={mode}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        isSettingsOpen={isSettingsOpen}
        onToggleSettings={() => setIsSettingsOpen((prev) => !prev)}
        onClose={onClose}
      />

      {!isSettingsOpen && (
        <TabBar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          dumpPendingCount={appStatus.dumpPendingCount}
        />
      )}

      <main className="tabby-scroll flex-1 overflow-y-auto bg-transparent">
        {isSettingsOpen ? (
          <SettingsView
            config={config}
            bookmarkTree={bookmarks.tree}
            driveState={drive.state}
            ollamaState={dump.ollamaState}
            onChangeTheme={setTheme}
            onChangeNotch={updateNotchConfig}
            onUpdateConfig={(patch) => void updateConfig(patch)}
            onChangeTabAutoClose={(patch) =>
              void updateConfig((prev) => ({
                ...prev,
                tabAutoClose: { ...prev.tabAutoClose, ...patch },
              }))
            }
            onChangeOllama={(patch) =>
              void updateConfig((prev) => ({
                ...prev,
                ollama: { ...prev.ollama, ...patch },
              }))
            }
            onChangePrompts={(patch) =>
              void updateConfig((prev) => ({
                ...prev,
                prompts: { ...prev.prompts, ...patch },
              }))
            }
            onTestOllama={dump.testConnection}
            onConnectDrive={drive.connect}
            onDisconnectDrive={drive.disconnect}
            onSyncDriveNow={drive.syncNow}
            onOpenImportWizard={() => setIsManualWizardOpen(true)}
            onListBackups={drive.listBackups}
            onCreateBackup={drive.createBackup}
            onRestoreBackup={drive.restoreBackup}
            onBack={() => setIsSettingsOpen(false)}
          />
        ) : (
          renderTabContent()
        )}
      </main>

      <Footer status={appStatus} pcName={config.pcName} />

      {(drive.state.wizardPending || isManualWizardOpen) && (
        <SetupWizardModal
          onLoadConfigs={drive.listRemoteConfigs}
          onImport={async (fileId, options) => {
            await drive.importRemoteConfig(fileId, options);
            setIsManualWizardOpen(false);
          }}
          onDismiss={async () => {
            await drive.dismissWizard();
            setIsManualWizardOpen(false);
          }}
        />
      )}
      </div>
    </div>
  );
};
