# Tabby

ブックマーク管理・タブ自動整理・ローカルLLM（Ollama）による分類＆日次サマリー・Google Drive 同期を統合した、画面常駐型 Chrome 拡張機能（Manifest V3）です。

## 必要環境

- Node.js（推奨: LTS 版）
- npm

## `dist` フォルダの作り方（ビルド手順）

1. 依存パッケージをインストールします。

   ```bash
   npm install
   ```

2. ビルドを実行します。型チェック（`tsc --noEmit`）のあと Vite（CRXJS）によるビルドが走り、`dist/` フォルダが生成されます。

   ```bash
   npm run build
   ```

### オプション: Google Drive 連携用のクライアント ID を設定する場合

Google Drive 同期（`chrome.identity` / OAuth 2.0）を有効にする場合は、プロジェクトルートに `.env` ファイルを作成（またはビルド時に環境変数を指定）して `VITE_GOOGLE_CLIENT_ID` を設定してから `npm run build` を実行してください。

```env
VITE_GOOGLE_CLIENT_ID=your-oauth-client-id.apps.googleusercontent.com
```

### その他の開発用スクリプト

- 型チェックのみ実行:
  ```bash
  npm run typecheck
  ```
- 開発モード（Vite dev server）で起動:
  ```bash
  npm run dev
  ```

## Chrome への拡張機能読み込み手順

1. Google Chrome で `chrome://extensions/` を開きます。
2. 右上の **デベロッパー モード** をオンにします。
3. **パッケージ化されていない拡張機能を読み込む** をクリックし、ビルドで生成された `dist` フォルダを選択します。
