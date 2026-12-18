import {
  DEFAULT_DUMP_ANALYSIS_PROGRESS,
  getConfig,
  getDumpProposals,
  getMetadata,
  getOllamaQueue,
  getUndoSnapshot,
  saveDumpAnalysisProgress,
  saveDumpProposals,
  saveOllamaQueue,
  saveUndoSnapshot,
  updateBookmarkMeta,
} from '@/services/storage';
import type {
  BookmarkNodeDTO,
  DumpAnalysisProgress,
  DumpProposal,
  TabbyConfig,
  TabbyMetadata,
} from '@/types';
import {
  ensureDumpFolder,
  ensureFolder,
  getBookmarkTreeWithPaths,
  getRootOtherBookmarksId,
} from './bookmarkManager';
import { checkOllamaConnection, generateOllamaJson } from './ollamaClient';

export const DEFAULT_CLASSIFY_SYSTEM_PROMPT = `あなたは優秀なブックマーク整理アシスタントです。
与えられたWebページの情報と既存のブックマークフォルダ一覧（および分類ルール）をもとに、必ず以下のJSON形式のみで回答してください。
{
  "folderPath": "最適な移動先フォルダパス（例: 開発/AI）。既存フォルダに適切なものがあれば必ず既存パスを優先し、無ければ新しいパスを提案",
  "suggestedTitle": "冗長なサイト名や装飾を省いた簡潔で分かりやすい日本語タイトル",
  "tags": ["タグ1", "タグ2", "タグ3"],
  "summary": "1行目の解説\\n2行目の解説\\n3行目の解説"
}`;

interface OllamaClassifyResult {
  folderPath?: string;
  suggestedTitle?: string;
  tags?: string[];
  summary?: string;
}

async function fetchPageSnippet(url: string): Promise<string> {
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return '';
    const html = await res.text();
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const descMatch = html.match(
      /<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["']/i,
    );
    const bodyText = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 2200);

    return [
      titleMatch?.[1] ? `HTMLタイトル: ${titleMatch[1].trim()}` : '',
      descMatch?.[1] ? `説明: ${descMatch[1].trim()}` : '',
      bodyText ? `本文抜粋: ${bodyText}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  } catch {
    return '';
  }
}

function collectExistingFolders(
  nodes: BookmarkNodeDTO[],
  acc: string[] = [],
): string[] {
  for (const node of nodes) {
    if (!node.url) {
      if (node.folderPath && node.id !== '1' && node.id !== '2') {
        acc.push(node.folderPath);
      }
      if (node.children) collectExistingFolders(node.children, acc);
    }
  }
  return acc;
}

async function analyzeOneItem(
  bookmark: chrome.bookmarks.BookmarkTreeNode,
  config: TabbyConfig,
  metadata: TabbyMetadata,
  existingFolders: string[],
  onProgress?: (patch: Partial<DumpAnalysisProgress>) => Promise<void>,
): Promise<DumpProposal> {
  const snippet = bookmark.url ? await fetchPageSnippet(bookmark.url) : '';
  await onProgress?.({
    phase: 'thinking',
    snippetPreview: snippet.slice(0, 240),
    detail: `Ollama (${config.ollama.model}) で分類・要約を生成しています...`,
  });

  const folderListText = existingFolders
    .map((path) => {
      const rule = metadata.folderRules[path];
      return rule ? `- ${path} (ルール: ${rule})` : `- ${path}`;
    })
    .join('\n');

  const systemPrompt =
    config.prompts.classifySystemPrompt.trim() || DEFAULT_CLASSIFY_SYSTEM_PROMPT;

  const userPrompt = [
    `タイトル: ${bookmark.title}`,
    `URL: ${bookmark.url ?? ''}`,
    snippet,
    '',
    '既存フォルダ一覧:',
    folderListText || '(なし)',
  ]
    .filter(Boolean)
    .join('\n');

  const result = await generateOllamaJson<OllamaClassifyResult>(
    config.ollama.endpoint,
    config.ollama.model,
    systemPrompt,
    userPrompt,
    (preview) => {
      void onProgress?.({
        phase: 'thinking',
        streamText: preview.length > 1200 ? preview.slice(-1200) : preview,
      });
    },
  );

  const folderPath = (result.folderPath || '未分類').trim().replace(/^\/+|\/+$/g, '');
  const isNewFolder = !existingFolders.includes(folderPath);
  const suggestedTitle = config.ollama.formatTitle
    ? (result.suggestedTitle || bookmark.title).trim()
    : bookmark.title;

  return {
    bookmarkId: bookmark.id,
    originalTitle: bookmark.title,
    url: bookmark.url ?? '',
    suggestedTitle,
    folderPath,
    isNewFolder,
    tags: Array.isArray(result.tags) ? result.tags.slice(0, 5) : [],
    summary: (result.summary || '').trim(),
    analyzedAt: new Date().toISOString(),
  };
}

/**
 * Dump フォルダ内の項目を解析する（Ollama 未接続時は待機キューへ積む）。
 */
export async function analyzeDumpBookmarks(
  targetBookmarkId?: string,
): Promise<{ queued: boolean; analyzedCount: number }> {
  const config = await getConfig();
  const dumpFolder = await ensureDumpFolder();
  const children = await chrome.bookmarks.getChildren(dumpFolder.id);
  const targets = children.filter(
    (c) => Boolean(c.url) && (!targetBookmarkId || c.id === targetBookmarkId),
  );

  if (targets.length === 0) {
    return { queued: false, analyzedCount: 0 };
  }

  let progress: DumpAnalysisProgress = {
    ...DEFAULT_DUMP_ANALYSIS_PROGRESS,
    running: true,
    phase: 'connecting',
    total: targets.length,
    currentIndex: 0,
    model: config.ollama.model,
    detail: 'Ollama への接続を確認しています...',
  };
  const pushProgress = async (patch: Partial<DumpAnalysisProgress>) => {
    progress = { ...progress, ...patch };
    await saveDumpAnalysisProgress(progress);
  };

  await pushProgress({});

  const state = await checkOllamaConnection();
  if (state.status !== 'connected' || !config.ollama.model) {
    const queue = await getOllamaQueue();
    const existingIds = new Set(queue.map((q) => q.bookmarkId));
    const nextQueue = [...queue];
    for (const t of targets) {
      if (!existingIds.has(t.id) && t.url) {
        nextQueue.push({
          bookmarkId: t.id,
          title: t.title,
          url: t.url,
          enqueuedAt: new Date().toISOString(),
        });
      }
    }
    await saveOllamaQueue(nextQueue);
    await checkOllamaConnection();
    await pushProgress({
      running: false,
      phase: 'idle',
      detail: 'Ollama 未接続のため待機キューへ追加しました。',
    });
    return { queued: true, analyzedCount: 0 };
  }

  const [tree, metadata, existingProposals] = await Promise.all([
    getBookmarkTreeWithPaths(),
    getMetadata(),
    getDumpProposals(),
  ]);
  const existingFolders = collectExistingFolders(tree);
  const proposalMap = new Map(existingProposals.map((p) => [p.bookmarkId, p]));

  let analyzedCount = 0;
  try {
    for (let i = 0; i < targets.length; i += 1) {
      const item = targets[i];
      await pushProgress({
        phase: 'fetching',
        currentIndex: i + 1,
        currentBookmarkId: item.id,
        currentTitle: item.title || item.url || '(無題)',
        currentUrl: item.url ?? '',
        detail: 'Webページのタイトル・本文を取得しています...',
        snippetPreview: '',
        streamText: '',
      });

      const proposal = await analyzeOneItem(
        item,
        config,
        metadata,
        existingFolders,
        pushProgress,
      );

      await pushProgress({
        phase: 'saving',
        detail: config.ollama.autoMove && !proposal.isNewFolder
          ? '分類結果を自動移動して保存しています...'
          : '分類案を保存しています...',
      });

      if (config.ollama.autoMove && !proposal.isNewFolder) {
        await approveProposals([proposal]);
      } else {
        proposalMap.set(proposal.bookmarkId, proposal);
        await saveDumpProposals(Array.from(proposalMap.values()));
      }
      analyzedCount += 1;
    }

    await pushProgress({
      running: false,
      phase: 'done',
      currentBookmarkId: null,
      detail: `${analyzedCount} 件の解析が完了しました。`,
    });
    return { queued: false, analyzedCount };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    await pushProgress({
      running: false,
      phase: 'error',
      detail: errMsg,
    });
    throw err;
  }
}

/**
 * 待機キューに溜まった項目を Ollama 復旧時に自動処理する。
 */
export async function processPendingOllamaQueue(): Promise<void> {
  const queue = await getOllamaQueue();
  if (queue.length === 0) return;

  const config = await getConfig();
  if (!config.ollama.model) return;

  const state = await checkOllamaConnection();
  if (state.status !== 'connected') return;

  await saveOllamaQueue([]);
  for (const item of queue) {
    await analyzeDumpBookmarks(item.bookmarkId).catch(() => {});
  }
}

async function resolveOrCreateFolderPath(
  folderPath: string,
  createdFolderIds: string[],
): Promise<string> {
  const segments = folderPath
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);

  const tree = await chrome.bookmarks.getTree();
  const rootChildren = tree[0]?.children ?? [];
  let parentId = await getRootOtherBookmarksId();

  // 先頭セグメントが「ブックマーク バー」等のルート直下フォルダに一致すればそれを起点にする
  if (segments.length > 0) {
    const topMatch = rootChildren.find((c) => !c.url && c.title === segments[0]);
    if (topMatch) {
      parentId = topMatch.id;
      segments.shift();
    }
  }

  for (const seg of segments) {
    const children = await chrome.bookmarks.getChildren(parentId);
    const existing = children.find((c) => !c.url && c.title === seg);
    if (existing) {
      parentId = existing.id;
    } else {
      const created = await ensureFolder(parentId, seg);
      createdFolderIds.push(created.id);
      parentId = created.id;
    }
  }

  return parentId;
}

/**
 * 承認された提案を一括移動し、メタデータ保存と Undo スナップショット作成を行う。
 */
export async function approveProposals(proposals: DumpProposal[]): Promise<void> {
  if (proposals.length === 0) return;

  const movedItems: {
    bookmarkId: string;
    originalParentId: string;
    originalTitle: string;
  }[] = [];
  const createdFolderIds: string[] = [];

  for (const p of proposals) {
    const [current] = await chrome.bookmarks.get(p.bookmarkId).catch(() => []);
    if (!current) continue;

    movedItems.push({
      bookmarkId: current.id,
      originalParentId: current.parentId ?? '2',
      originalTitle: current.title,
    });

    const targetFolderId = await resolveOrCreateFolderPath(p.folderPath, createdFolderIds);
    await chrome.bookmarks.move(current.id, { parentId: targetFolderId });
    if (p.suggestedTitle && p.suggestedTitle !== current.title) {
      await chrome.bookmarks.update(current.id, { title: p.suggestedTitle });
    }

    if (current.url) {
      await updateBookmarkMeta(current.url, {
        tags: p.tags,
        summary: p.summary,
      });
    }
  }

  if (movedItems.length > 0) {
    await saveUndoSnapshot({
      createdAt: new Date().toISOString(),
      movedItems,
      createdFolderIds,
    });
  }

  const approvedIds = new Set(proposals.map((p) => p.bookmarkId));
  const remaining = (await getDumpProposals()).filter((p) => !approvedIds.has(p.bookmarkId));
  await saveDumpProposals(remaining);
}

export async function discardProposal(bookmarkId: string): Promise<void> {
  const remaining = (await getDumpProposals()).filter((p) => p.bookmarkId !== bookmarkId);
  await saveDumpProposals(remaining);
}

/**
 * 直前の移動操作を 1 ステップ元に戻す（Undo）。
 */
export async function undoLastMove(): Promise<void> {
  const snapshot = await getUndoSnapshot();
  if (!snapshot) return;

  for (const item of snapshot.movedItems) {
    await chrome.bookmarks
      .move(item.bookmarkId, { parentId: item.originalParentId })
      .catch(() => {});
    await chrome.bookmarks
      .update(item.bookmarkId, { title: item.originalTitle })
      .catch(() => {});
  }

  for (const folderId of [...snapshot.createdFolderIds].reverse()) {
    const children = await chrome.bookmarks.getChildren(folderId).catch(() => []);
    if (children.length === 0) {
      await chrome.bookmarks.remove(folderId).catch(() => {});
    }
  }

  await saveUndoSnapshot(null);
}
