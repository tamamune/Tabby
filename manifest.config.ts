import { defineManifest } from '@crxjs/vite-plugin';

const googleClientId = (
  globalThis as { process?: { env?: Record<string, string | undefined> } }
).process?.env?.VITE_GOOGLE_CLIENT_ID?.trim();

export default defineManifest({
  manifest_version: 3,
  name: 'Tabby',
  version: '0.1.0',
  description: 'ブックマーク管理・タブ自動整理・ローカルLLM分類・Google Drive同期を統合した画面常駐型ブラウザアシスタント',
  permissions: [
    'bookmarks',
    'tabs',
    'history',
    'storage',
    'alarms',
    'contextMenus',
    'sidePanel',
    'identity',
    'scripting',
  ],
  host_permissions: ['<all_urls>', 'http://localhost:11434/*'],
  action: {
    default_title: 'Tabby を開く',
    default_icon: {
      16: 'icons/icon16.png',
      48: 'icons/icon48.png',
      128: 'icons/icon128.png',
    },
  },
  icons: {
    16: 'icons/icon16.png',
    48: 'icons/icon48.png',
    128: 'icons/icon128.png',
  },
  side_panel: {
    default_path: 'src/sidepanel/index.html',
  },
  background: {
    service_worker: 'src/background/index.ts',
    type: 'module',
  },
  content_scripts: [
    {
      matches: ['<all_urls>'],
      js: ['src/content/index.tsx'],
      run_at: 'document_idle',
    },
  ],
  ...(googleClientId
    ? {
        oauth2: {
          client_id: googleClientId,
          scopes: ['https://www.googleapis.com/auth/drive.file'],
        },
      }
    : {}),
});
