import { getConfig, getMetadata, saveMetadata } from '@/services/storage';
import type { HealthCheckIssue } from '@/types';
import { isTrackableUrl, normalizeUrl } from '@/utils/url';
import { ensureDumpFolder } from './bookmarkManager';

interface CheckTarget {
  id: string;
  title: string;
  url: string;
}

function collectAllUrls(
  nodes: chrome.bookmarks.BookmarkTreeNode[],
  excludedIds: Set<string>,
  acc: CheckTarget[] = [],
): CheckTarget[] {
  for (const node of nodes) {
    if (!node.url && excludedIds.has(node.id)) {
      continue;
    }
    if (node.url && isTrackableUrl(node.url)) {
      acc.push({ id: node.id, title: node.title || node.url, url: node.url });
    } else if (node.children) {
      collectAllUrls(node.children, excludedIds, acc);
    }
  }
  return acc;
}

async function checkSingleUrl(
  target: CheckTarget,
): Promise<{
  target: CheckTarget;
  healthStatus: 'ok' | 'broken' | 'redirect';
  redirectUrl: string | null;
  statusCode?: number;
}> {
  try {
    const res = await fetch(target.url, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
    });

    if (res.status >= 400) {
      return {
        target,
        healthStatus: 'broken',
        redirectUrl: null,
        statusCode: res.status,
      };
    }

    if (res.redirected && normalizeUrl(res.url) !== normalizeUrl(target.url)) {
      return {
        target,
        healthStatus: 'redirect',
        redirectUrl: res.url,
        statusCode: res.status,
      };
    }

    return { target, healthStatus: 'ok', redirectUrl: null, statusCode: res.status };
  } catch {
    return { target, healthStatus: 'broken', redirectUrl: null };
  }
}

/**
 * 指定範囲（Dump 内または全ブックマーク）の URL ヘルスチェックを実行する。
 */
export async function runHealthCheck(
  scope: 'dump' | 'all',
  excludedFolderIds?: string[],
): Promise<HealthCheckIssue[]> {
  let targets: CheckTarget[] = [];

  if (scope === 'dump') {
    const dumpFolder = await ensureDumpFolder();
    const children = await chrome.bookmarks.getChildren(dumpFolder.id);
    targets = children
      .filter((c): c is chrome.bookmarks.BookmarkTreeNode & { url: string } =>
        Boolean(c.url && isTrackableUrl(c.url)),
      )
      .map((c) => ({ id: c.id, title: c.title || c.url, url: c.url }));
  } else {
    const config = await getConfig();
    if (!config.allowFullBookmarkCheck) {
      throw new Error(
        `この端末（${config.pcName.trim() || 'MainPC'}）では全BMチェックが許可されていません。設定画面から有効にしてください。`,
      );
    }
    const excluded = excludedFolderIds ?? config.healthCheckExcludedFolderIds;
    const excludedSet = new Set(excluded);
    const tree = await chrome.bookmarks.getTree();
    targets = collectAllUrls(tree, excludedSet).slice(0, 80);
  }

  const metadata = await getMetadata();
  const issues: HealthCheckIssue[] = [];
  const now = new Date().toISOString();

  // 5並列で順次チェック
  const batchSize = 5;
  for (let i = 0; i < targets.length; i += batchSize) {
    const batch = targets.slice(i, i + batchSize);
    const results = await Promise.all(batch.map(checkSingleUrl));

    for (const r of results) {
      const key = normalizeUrl(r.target.url);
      const existing = metadata.bookmarks[key] ?? {
        summary: '',
        tags: [],
        lastVisitedAt: '',
        healthStatus: 'unknown' as const,
        redirectUrl: null,
        checkedAt: '',
        updatedAt: now,
      };

      metadata.bookmarks[key] = {
        ...existing,
        healthStatus: r.healthStatus,
        redirectUrl: r.redirectUrl,
        checkedAt: now,
        updatedAt: now,
      };

      if (r.healthStatus === 'broken' || r.healthStatus === 'redirect') {
        issues.push({
          bookmarkId: r.target.id,
          title: r.target.title,
          url: r.target.url,
          healthStatus: r.healthStatus,
          redirectUrl: r.redirectUrl,
          statusCode: r.statusCode,
        });
      }
    }
  }

  await saveMetadata(metadata);
  return issues;
}
