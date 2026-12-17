import { getDriveState, STORAGE_KEYS } from '@/services/storage';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

interface CachedToken {
  token: string;
  expiresAt: number;
}

export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType?: string;
  createdTime?: string;
  modifiedTime?: string;
  size?: string;
}

async function getCachedToken(): Promise<CachedToken | null> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.DRIVE_TOKEN);
  const raw = res[STORAGE_KEYS.DRIVE_TOKEN] as CachedToken | undefined;
  if (!raw?.token || !raw?.expiresAt) return null;
  if (Date.now() > raw.expiresAt - 60_000) return null;
  return raw;
}

async function setCachedToken(token: string, expiresInSec = 3500): Promise<void> {
  const payload: CachedToken = {
    token,
    expiresAt: Date.now() + expiresInSec * 1000,
  };
  await chrome.storage.local.set({ [STORAGE_KEYS.DRIVE_TOKEN]: payload });
}

/**
 * キャッシュされたアクセストークンを破棄する。
 */
export async function clearAccessToken(): Promise<void> {
  const cached = await getCachedToken();
  await chrome.storage.local.remove(STORAGE_KEYS.DRIVE_TOKEN);
  if (cached?.token && chrome.identity?.removeCachedAuthToken) {
    await chrome.identity.removeCachedAuthToken({ token: cached.token }).catch(() => {});
  }
}

/**
 * Google OAuth 2.0 アクセストークンを取得する。
 * customClientId が指定されている場合は launchWebAuthFlow、未指定時は getAuthToken を使用する。
 */
export async function acquireAccessToken(
  interactive: boolean,
  customClientId?: string,
): Promise<string> {
  const cached = await getCachedToken();
  if (cached) return cached.token;

  const clientId = (customClientId ?? (await getDriveState()).oauthClientId).trim();

  if (clientId) {
    if (!interactive) {
      throw new Error('アクセストークンの有効期限が切れました。設定画面から再接続してください。');
    }
    const redirectUri = chrome.identity.getRedirectURL();
    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('response_type', 'token');
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('scope', DRIVE_SCOPE);
    authUrl.searchParams.set('prompt', 'consent');

    const responseUrl = await chrome.identity.launchWebAuthFlow({
      url: authUrl.toString(),
      interactive: true,
    });

    if (!responseUrl) {
      throw new Error('Google 認証がキャンセルされました。');
    }

    const hashParams = new URLSearchParams(new URL(responseUrl).hash.replace(/^#/, ''));
    const token = hashParams.get('access_token');
    const expiresIn = Number(hashParams.get('expires_in') ?? '3500');
    if (!token) {
      throw new Error('アクセストークンを取得できませんでした。');
    }

    await setCachedToken(token, Number.isFinite(expiresIn) ? expiresIn : 3500);
    return token;
  }

  try {
    const result = await chrome.identity.getAuthToken({ interactive });
    if (!result?.token) {
      throw new Error('アクセストークンを取得できませんでした。');
    }
    await setCachedToken(result.token, 3500);
    return result.token;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('OAuth2') || msg.includes('client_id') || msg.includes('manifest')) {
      throw new Error(
        'OAuth クライアント ID が未設定です。設定画面の Google Drive 連携からクライアント ID を入力してください。',
      );
    }
    throw err;
  }
}

async function driveFetch(token: string, url: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 401) {
    await clearAccessToken();
    throw new Error('Google Drive 認証の有効期限が切れました。再接続してください。');
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Google Drive API エラー (${res.status}): ${text.slice(0, 200)}`);
  }

  return res;
}

/**
 * 条件に一致するファイル一覧を取得する。
 */
export async function listFiles(
  token: string,
  query: string,
  orderBy = 'modifiedTime desc',
): Promise<DriveFileMeta[]> {
  const url = new URL(`${DRIVE_API_BASE}/files`);
  url.searchParams.set('q', query);
  url.searchParams.set('orderBy', orderBy);
  url.searchParams.set('fields', 'files(id,name,mimeType,createdTime,modifiedTime,size)');
  url.searchParams.set('spaces', 'drive');

  const res = await driveFetch(token, url.toString());
  const data = (await res.json()) as { files?: DriveFileMeta[] };
  return data.files ?? [];
}

/**
 * 条件に一致する先頭ファイルを取得する。
 */
export async function findFile(token: string, query: string): Promise<DriveFileMeta | null> {
  const files = await listFiles(token, query);
  return files[0] ?? null;
}

/**
 * 指定名のフォルダを検索し、無ければ作成して ID を返す。
 */
export async function ensureDriveFolder(
  token: string,
  name: string,
  parentId?: string,
): Promise<string> {
  const escaped = name.replace(/'/g, "\\'");
  const parentClause = parentId ? `'${parentId}' in parents and ` : `'root' in parents and `;
  const query = `${parentClause}name = '${escaped}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;

  const existing = await findFile(token, query);
  if (existing) return existing.id;

  const res = await driveFetch(token, `${DRIVE_API_BASE}/files`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  const created = (await res.json()) as DriveFileMeta;
  return created.id;
}

/**
 * Drive 上の JSON ファイルをダウンロードしてパースする。
 */
export async function downloadJson<T>(token: string, fileId: string): Promise<T> {
  const res = await driveFetch(token, `${DRIVE_API_BASE}/files/${fileId}?alt=media`);
  return (await res.json()) as T;
}

/**
 * JSON ファイルを新規作成または上書き更新する。
 */
export async function upsertJsonFile(
  token: string,
  parentId: string,
  fileName: string,
  data: unknown,
  existingFileId?: string,
): Promise<DriveFileMeta> {
  const jsonBody = JSON.stringify(data, null, 2);

  if (existingFileId) {
    const res = await driveFetch(
      token,
      `${DRIVE_UPLOAD_BASE}/files/${existingFileId}?uploadType=media`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: jsonBody,
      },
    );
    return (await res.json()) as DriveFileMeta;
  }

  const boundary = `tabby_boundary_${Date.now()}`;
  const metadata = JSON.stringify({
    name: fileName,
    parents: [parentId],
    mimeType: 'application/json',
  });

  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    jsonBody,
    `--${boundary}--`,
  ].join('\r\n');

  const res = await driveFetch(
    token,
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,createdTime,modifiedTime,size`,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    },
  );
  return (await res.json()) as DriveFileMeta;
}

/**
 * Drive 上のファイルを削除する。
 */
export async function deleteDriveFile(token: string, fileId: string): Promise<void> {
  await driveFetch(token, `${DRIVE_API_BASE}/files/${fileId}`, {
    method: 'DELETE',
  });
}

/**
 * Drive 上のテキストファイル（Markdown 等）をダウンロードする。
 */
export async function downloadText(token: string, fileId: string): Promise<string> {
  const res = await driveFetch(token, `${DRIVE_API_BASE}/files/${fileId}?alt=media`);
  return res.text();
}

/**
 * テキストファイルを新規作成または上書き更新する。
 */
export async function upsertTextFile(
  token: string,
  parentId: string,
  fileName: string,
  content: string,
  mimeType = 'text/markdown',
  existingFileId?: string,
): Promise<DriveFileMeta> {
  if (existingFileId) {
    const res = await driveFetch(
      token,
      `${DRIVE_UPLOAD_BASE}/files/${existingFileId}?uploadType=media`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': `${mimeType}; charset=UTF-8` },
        body: content,
      },
    );
    return (await res.json()) as DriveFileMeta;
  }

  const boundary = `tabby_text_${Date.now()}`;
  const metadata = JSON.stringify({
    name: fileName,
    parents: [parentId],
    mimeType,
  });

  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    `Content-Type: ${mimeType}; charset=UTF-8`,
    '',
    content,
    `--${boundary}--`,
  ].join('\r\n');

  const res = await driveFetch(
    token,
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,createdTime,modifiedTime,size`,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    },
  );
  return (await res.json()) as DriveFileMeta;
}
