import {
  getConfig,
  getDriveState,
  getLocalSummaries,
  saveLocalSummary,
  STORAGE_KEYS,
} from '@/services/storage';
import type { SummaryFileItem } from '@/types';
import {
  acquireAccessToken,
  downloadText,
  findFile,
  listFiles,
  upsertTextFile,
} from './driveClient';
import { ensureTabbyDriveFolders } from './driveSync';
import { getTodayDateString, getTodayHistoryEntries } from './historyTracker';
import { generateOllamaText } from './ollamaClient';

export const DEFAULT_SUMMARY_SYSTEM_PROMPT = `あなたは優秀なパーソナルアシスタントです。
本日のWeb閲覧履歴をもとに、以下の構成で分かりやすい日本語のMarkdown日次まとめを作成してください。
- ## 本日の主なトピック（箇条書きで簡潔に）
- ## 学び・注目ポイント
- ## あとで見返すべきリンク（重要なURLを数件ピックアップ）`;

function appendWithTimestamp(existing: string, added: string): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const hhmm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return `${existing.trimEnd()}\n\n---\n## 追記 (${hhmm})\n\n${added.trim()}`;
}

/**
 * 本日の閲覧履歴からローカルLLMで日次まとめを生成し、Drive / ローカルへ保存する。
 */
export async function generateTodaySummary(): Promise<{
  fileName: string;
  markdown: string;
  appended: boolean;
}> {
  const config = await getConfig();
  if (!config.ollama.model) {
    throw new Error('Ollama の使用モデルが設定されていません。設定画面から選択してください。');
  }

  const entries = await getTodayHistoryEntries();
  if (entries.length === 0) {
    throw new Error('本日の閲覧履歴がまだありません。');
  }

  const historyText = entries
    .slice(0, 60)
    .map((e, i) => `${i + 1}. ${e.title} (${e.url}) [閲覧回数: ${e.visitCount}]`)
    .join('\n');

  const systemPrompt =
    config.prompts.summarySystemPrompt.trim() || DEFAULT_SUMMARY_SYSTEM_PROMPT;
  const userPrompt = `日付: ${getTodayDateString()}\nPC名: ${config.pcName}\n\n閲覧履歴一覧:\n${historyText}`;

  const generated = await generateOllamaText(
    config.ollama.endpoint,
    config.ollama.model,
    systemPrompt,
    userPrompt,
  );

  const today = getTodayDateString();
  const fileName = `${today}_${config.pcName || 'MainPC'}.md`;
  const driveState = await getDriveState();
  const localSummaries = await getLocalSummaries();

  let finalMarkdown = `# ${today} のまとめ (${config.pcName})\n\n${generated}`;
  let appended = false;

  if (driveState.connected) {
    try {
      const token = await acquireAccessToken(false);
      const folders = await ensureTabbyDriveFolders(token);
      const existing = await findFile(
        token,
        `'${folders.summariesId}' in parents and name = '${fileName.replace(/'/g, "\\'")}' and trashed = false`,
      );

      if (existing) {
        const prevText = await downloadText(token, existing.id);
        finalMarkdown = appendWithTimestamp(prevText, generated);
        appended = true;
      }

      await upsertTextFile(
        token,
        folders.summariesId,
        fileName,
        finalMarkdown,
        'text/markdown',
        existing?.id,
      );
    } catch (err) {
      console.warn('[Tabby] Drive への日次まとめ保存に失敗（ローカルへ保存）:', err);
      if (localSummaries[fileName]) {
        finalMarkdown = appendWithTimestamp(localSummaries[fileName], generated);
        appended = true;
      }
    }
  } else if (localSummaries[fileName]) {
    finalMarkdown = appendWithTimestamp(localSummaries[fileName], generated);
    appended = true;
  }

  await saveLocalSummary(fileName, finalMarkdown);
  return { fileName, markdown: finalMarkdown, appended };
}

/**
 * 指定時刻を過ぎていれば日次まとめを自動生成する（1日1回）。
 */
export async function checkAndRunAutoSummary(): Promise<void> {
  const config = await getConfig();
  if (!config.ollama.model || !config.dailySummaryTime) return;

  const today = getTodayDateString();
  const res = await chrome.storage.local.get(STORAGE_KEYS.LAST_AUTO_SUMMARY_DATE);
  if (res[STORAGE_KEYS.LAST_AUTO_SUMMARY_DATE] === today) return;

  const [hhStr, mmStr] = config.dailySummaryTime.split(':');
  const targetMinutes = Number(hhStr) * 60 + Number(mmStr);
  if (Number.isNaN(targetMinutes)) return;

  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  if (currentMinutes < targetMinutes) return;

  try {
    await generateTodaySummary();
    await chrome.storage.local.set({ [STORAGE_KEYS.LAST_AUTO_SUMMARY_DATE]: today });
  } catch (err) {
    console.warn('[Tabby] 自動日次まとめ生成スキップ:', err);
  }
}

function parseSummaryFileName(fileName: string): { date: string; pcName: string } {
  const base = fileName.replace(/\.md$/, '');
  const match = base.match(/^(\d{4}-\d{2}-\d{2})_(.+)$/);
  if (match) {
    return { date: match[1], pcName: match[2] };
  }
  return { date: base, pcName: 'Unknown' };
}

/**
 * Drive およびローカルに保存された日次まとめ一覧を取得する。
 */
export async function listSummaryFiles(): Promise<SummaryFileItem[]> {
  const map = new Map<string, SummaryFileItem>();
  const localSummaries = await getLocalSummaries();

  for (const fileName of Object.keys(localSummaries)) {
    const { date, pcName } = parseSummaryFileName(fileName);
    map.set(fileName, {
      fileName,
      date,
      pcName,
      source: 'local',
    });
  }

  const driveState = await getDriveState();
  if (driveState.connected) {
    try {
      const token = await acquireAccessToken(false);
      const folders = await ensureTabbyDriveFolders(token);
      const files = await listFiles(
        token,
        `'${folders.summariesId}' in parents and name contains '.md' and trashed = false`,
        'name desc',
      );
      for (const f of files) {
        const { date, pcName } = parseSummaryFileName(f.name);
        map.set(f.name, {
          fileName: f.name,
          date,
          pcName,
          source: 'drive',
          fileId: f.id,
          modifiedTime: f.modifiedTime,
        });
      }
    } catch {
      // Drive 取得失敗時はローカル分のみ返す
    }
  }

  return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * 指定された日次まとめの Markdown 本文を取得する。
 */
export async function getSummaryContent(fileName: string, fileId?: string): Promise<string> {
  if (fileId) {
    try {
      const token = await acquireAccessToken(false);
      const text = await downloadText(token, fileId);
      await saveLocalSummary(fileName, text);
      return text;
    } catch {
      // フォールバック
    }
  }
  const localSummaries = await getLocalSummaries();
  return localSummaries[fileName] ?? '';
}
