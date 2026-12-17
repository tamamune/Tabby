import {
  getConfig,
  getDailyHistory,
  getMetadata,
  saveDailyHistory,
  updateBookmarkMeta,
} from '@/services/storage';
import type { DailyHistoryEntry } from '@/types';
import { isDomainWhitelisted, isTrackableUrl, normalizeUrl } from '@/utils/url';

/**
 * ローカルタイム基準で YYYY-MM-DD を返す。
 */
export function getTodayDateString(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * ページ閲覧を当日履歴へ記録し、既存ブックマークの lastVisitedAt も更新する。
 */
export async function recordPageVisit(url?: string, title?: string): Promise<void> {
  if (!url || !isTrackableUrl(url)) return;

  const config = await getConfig();
  if (isDomainWhitelisted(url, config.tabAutoClose.whitelistDomains)) {
    return;
  }

  const today = getTodayDateString();
  const norm = normalizeUrl(url);
  if (!norm) return;

  const store = await getDailyHistory();
  const entries = store?.date === today ? { ...store.entries } : {};
  const nowIso = new Date().toISOString();
  const prev = entries[norm];

  entries[norm] = {
    url,
    title: title?.trim() || prev?.title || url,
    visitCount: (prev?.visitCount ?? 0) + 1,
    lastVisitedAt: nowIso,
    totalStaySec: prev?.totalStaySec ?? 0,
  };

  await saveDailyHistory({ date: today, entries });

  const metadata = await getMetadata();
  if (metadata.bookmarks[norm]) {
    await updateBookmarkMeta(norm, { lastVisitedAt: nowIso });
  }
}

/**
 * 当日の閲覧履歴を chrome.history とマージして降順で返す。
 */
export async function getTodayHistoryEntries(): Promise<DailyHistoryEntry[]> {
  const today = getTodayDateString();
  const [config, store] = await Promise.all([getConfig(), getDailyHistory()]);
  const map = new Map<string, DailyHistoryEntry>();

  if (store?.date === today) {
    for (const [k, v] of Object.entries(store.entries)) {
      map.set(k, v);
    }
  }

  if (chrome.history?.search) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const historyItems = await chrome.history.search({
      text: '',
      startTime: startOfDay.getTime(),
      maxResults: 200,
    });

    for (const item of historyItems) {
      if (!item.url || !isTrackableUrl(item.url)) continue;
      if (isDomainWhitelisted(item.url, config.tabAutoClose.whitelistDomains)) continue;
      const norm = normalizeUrl(item.url);
      if (!norm) continue;

      const existing = map.get(norm);
      const visitIso = item.lastVisitTime
        ? new Date(item.lastVisitTime).toISOString()
        : new Date().toISOString();

      if (!existing) {
        map.set(norm, {
          url: item.url,
          title: item.title?.trim() || item.url,
          visitCount: item.visitCount ?? 1,
          lastVisitedAt: visitIso,
          totalStaySec: 0,
        });
      }
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => Date.parse(b.lastVisitedAt) - Date.parse(a.lastVisitedAt),
  );
}
