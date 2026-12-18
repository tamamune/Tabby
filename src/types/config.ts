/** テーマ設定 */
export type ThemeMode = 'system' | 'light' | 'dark';

/** メインタブバーのデザインパターン（5パターン） */
export type TabBarStyle = 'segment' | 'pill' | 'underline' | 'glow' | 'contrast';

/** Apple HIG + Liquid Glass デザインパターン（5種類） */
export type UiDesignPattern =
  | 'liquid-clear'
  | 'liquid-mint'
  | 'frosted-mac'
  | 'vibrant-capsule'
  | 'minimal-pro';

/** ノッチ開閉トリガー */
export type NotchTriggerMode = 'click' | 'hover';

/** 左端ノッチUI設定 */
export interface NotchConfig {
  /** 縦位置（画面高さに対する割合 %: 10〜90） */
  verticalPosition: number;
  /** 半透明度（0.2〜1.0） */
  opacity: number;
  /** 開閉トリガー（クリック / ホバー） */
  trigger: NotchTriggerMode;
  /** スライドパネル幅（px: 320〜600、デフォルト 400） */
  panelWidth: number;
  /** フルスクリーン時にノッチを自動非表示にする */
  hideInFullscreen: boolean;
}

/** タブ自動クローズのトリガー方式（Phase 2 で使用） */
export type TabAutoCloseTrigger = 'lastActive' | 'opened';

/** タブ自動クローズ設定（Phase 2 で使用） */
export interface TabAutoCloseConfig {
  enabled: boolean;
  trigger: TabAutoCloseTrigger;
  hours: number;
  whitelistDomains: string[];
  focusMode: boolean;
}

/** Ollama 連携設定（Phase 4 で使用） */
export interface OllamaConfig {
  endpoint: string;
  model: string;
  autoMove: boolean;
  formatTitle: boolean;
}

/** カスタムプロンプト設定（Phase 4〜5 で使用） */
export interface PromptConfig {
  classifySystemPrompt: string;
  summarySystemPrompt: string;
}

/** PCごとの設定全体（SPEC.md 5.3 configs/config_<PC名>.json 準拠） */
export interface TabbyConfig {
  version: number;
  pcName: string;
  favoritesFolderId: string;
  favoritesFolderPath: string;
  theme: ThemeMode;
  tabBarStyle: TabBarStyle;
  uiPattern: UiDesignPattern;
  notch: NotchConfig;
  tabAutoClose: TabAutoCloseConfig;
  ollama: OllamaConfig;
  prompts: PromptConfig;
  unreadReminderDays: number;
  dailySummaryTime: string;
  healthCheckExcludedFolderIds: string[];
  healthCheckExcludedFolderPaths: string[];
  allowFullBookmarkCheck: boolean;
  updatedAt: string;
}

/** 初期設定値 */
export const DEFAULT_TABBY_CONFIG: TabbyConfig = {
  version: 1,
  pcName: 'MainPC',
  favoritesFolderId: '',
  favoritesFolderPath: '',
  theme: 'system',
  tabBarStyle: 'pill',
  uiPattern: 'liquid-mint',
  notch: {
    verticalPosition: 50,
    opacity: 0.85,
    trigger: 'click',
    panelWidth: 400,
    hideInFullscreen: true,
  },
  tabAutoClose: {
    enabled: false,
    trigger: 'lastActive',
    hours: 24,
    whitelistDomains: ['mail.google.com', 'calendar.google.com', 'localhost'],
    focusMode: false,
  },
  ollama: {
    endpoint: 'http://localhost:11434',
    model: '',
    autoMove: false,
    formatTitle: true,
  },
  prompts: {
    classifySystemPrompt: '',
    summarySystemPrompt: '',
  },
  unreadReminderDays: 14,
  dailySummaryTime: '23:00',
  healthCheckExcludedFolderIds: [],
  healthCheckExcludedFolderPaths: [],
  allowFullBookmarkCheck: true,
  updatedAt: new Date(0).toISOString(),
};
