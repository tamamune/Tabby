import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Edit3,
  ExternalLink,
  FileText,
  Folder,
  FolderInput,
  FolderPlus,
  Tag,
  Trash2,
} from 'lucide-react';
import type { FlatBookmarkItem } from '@/hooks/useBookmarks';
import type { BookmarkMetadata, BookmarkNodeDTO, TabbyMetadata } from '@/types';
import { getFaviconUrl, normalizeUrl } from '@/utils/url';

type SubView = 'tree' | 'tags' | 'unread';

interface BookmarksViewProps {
  tree: BookmarkNodeDTO[];
  metadata: TabbyMetadata;
  flatBookmarks: FlatBookmarkItem[];
  tagCounts: { tag: string; count: number }[];
  unreadBookmarks: FlatBookmarkItem[];
  unreadReminderDays: number;
  searchQuery: string;
  isLoading: boolean;
  error: string | null;
  onCreateFolder: (parentId: string, title: string) => Promise<void>;
  onRename: (id: string, title: string) => Promise<void>;
  onMove: (id: string, parentId: string) => Promise<void>;
  onRemove: (id: string, isFolder: boolean) => Promise<void>;
  onSaveFolderRule: (folderPath: string, rule: string) => Promise<void>;
  onUpdateUrl?: (id: string, url: string) => Promise<void>;
  onBookmarkOpen?: () => void;
}

type ModalState =
  | { kind: 'createFolder'; parentId: string; parentTitle: string }
  | { kind: 'rename'; id: string; currentTitle: string }
  | { kind: 'rule'; folderPath: string; folderTitle: string; currentRule: string }
  | { kind: 'move'; id: string; title: string; currentParentId?: string }
  | { kind: 'delete'; id: string; title: string; isFolder: boolean };

function collectAllFolders(
  nodes: BookmarkNodeDTO[],
  acc: { id: string; label: string }[] = [],
): { id: string; label: string }[] {
  for (const node of nodes) {
    if (!node.url) {
      acc.push({ id: node.id, label: node.folderPath || node.title || 'フォルダ' });
      if (node.children) collectAllFolders(node.children, acc);
    }
  }
  return acc;
}

function matchesSearch(
  node: BookmarkNodeDTO,
  meta: BookmarkMetadata | undefined,
  query: string,
): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  if (node.title.toLowerCase().includes(q)) return true;
  if (node.url?.toLowerCase().includes(q)) return true;
  if (meta?.summary?.toLowerCase().includes(q)) return true;
  if (meta?.tags?.some((t) => t.toLowerCase().includes(q))) return true;
  return false;
}

export const BookmarksView: React.FC<BookmarksViewProps> = ({
  tree,
  metadata,
  flatBookmarks,
  tagCounts,
  unreadBookmarks,
  unreadReminderDays,
  searchQuery,
  isLoading,
  error,
  onCreateFolder,
  onRename,
  onMove,
  onRemove,
  onSaveFolderRule,
  onUpdateUrl,
  onBookmarkOpen,
}) => {
  const [subView, setSubView] = useState<SubView>('tree');
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({
    '1': true,
    '2': true,
  });
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState | null>(null);
  const [inputValue, setInputValue] = useState('');
  const [moveTargetId, setMoveTargetId] = useState('');

  const allFolders = useMemo(() => collectAllFolders(tree), [tree]);

  const toggleFolder = (id: string) => {
    setExpandedFolders((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleItemExpand = (id: string) => {
    setExpandedItems((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const openModal = (next: ModalState) => {
    setModal(next);
    if (next.kind === 'createFolder') setInputValue('');
    if (next.kind === 'rename') setInputValue(next.currentTitle);
    if (next.kind === 'rule') setInputValue(next.currentRule);
    if (next.kind === 'move') {
      const firstOther = allFolders.find((f) => f.id !== next.currentParentId);
      setMoveTargetId(firstOther?.id ?? allFolders[0]?.id ?? '');
    }
  };

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal) return;

    if (modal.kind === 'createFolder' && inputValue.trim()) {
      await onCreateFolder(modal.parentId, inputValue.trim());
    } else if (modal.kind === 'rename' && inputValue.trim()) {
      await onRename(modal.id, inputValue.trim());
    } else if (modal.kind === 'rule') {
      await onSaveFolderRule(modal.folderPath, inputValue);
    } else if (modal.kind === 'move' && moveTargetId) {
      await onMove(modal.id, moveTargetId);
    } else if (modal.kind === 'delete') {
      await onRemove(modal.id, modal.isFolder);
    }
    setModal(null);
  };

  const filteredFlat = useMemo(() => {
    return flatBookmarks.filter((item) => matchesSearch(item.node, item.meta, searchQuery));
  }, [flatBookmarks, searchQuery]);

  const renderBookmarkRow = (item: FlatBookmarkItem, depth = 0) => {
    const { node, meta } = item;
    const isExpanded = Boolean(expandedItems[node.id]);
    const favicon = getFaviconUrl(node.url);

    return (
      <div key={node.id} className="border-b border-slate-100 last:border-b-0 dark:border-slate-900">
        <div
          style={{ paddingLeft: `${depth * 14 + 8}px` }}
          className="group flex items-center gap-1.5 py-1.5 pr-2 hover:bg-white/70 dark:hover:bg-slate-900/70"
        >
          <button
            type="button"
            onClick={() => toggleItemExpand(node.id)}
            aria-label="詳細を展開"
            className="flex h-4 w-4 shrink-0 items-center justify-center rounded text-slate-400 hover:text-[#2D4A48] dark:hover:text-slate-200"
          >
            {isExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          </button>

          {favicon ? (
            <img src={favicon} alt="" className="h-3.5 w-3.5 shrink-0 rounded-sm" />
          ) : (
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          )}

          <a
            href={node.url}
            target="_blank"
            rel="noreferrer"
            title={node.url}
            onClick={() => onBookmarkOpen?.()}
            className="min-w-0 flex-1 truncate text-xs text-[#18302E] hover:text-[#008F88] dark:text-[#D5F5F3] dark:hover:text-[#63E6E2]"
          >
            {node.title || node.url}
          </a>

          {meta?.healthStatus === 'broken' && (
            <span className="shrink-0 rounded bg-rose-100 px-1 py-0.5 text-[9px] font-semibold text-rose-700 dark:bg-rose-950/70 dark:text-rose-300">
              404
            </span>
          )}
          {meta?.healthStatus === 'redirect' && (
            <span className="shrink-0 rounded bg-amber-100 px-1 py-0.5 text-[9px] font-semibold text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
              301
            </span>
          )}

          <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex">
            <button
              type="button"
              onClick={() =>
                openModal({
                  kind: 'move',
                  id: node.id,
                  title: node.title || node.url || '',
                  currentParentId: node.parentId,
                })
              }
              title="移動"
              className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-[#18302E] dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <FolderInput className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() =>
                openModal({ kind: 'rename', id: node.id, currentTitle: node.title || '' })
              }
              title="リネーム"
              className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-[#18302E] dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <Edit3 className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() =>
                openModal({
                  kind: 'delete',
                  id: node.id,
                  title: node.title || node.url || '',
                  isFolder: false,
                })
              }
              title="削除"
              className="rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-950 dark:hover:text-rose-400"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        </div>

        {isExpanded && (
          <div
            style={{ paddingLeft: `${depth * 14 + 28}px` }}
            className="space-y-1 bg-white/70/70 pb-2 pr-3 pt-1 text-[11px] text-[#2D4A48] dark:bg-black/20 dark:text-slate-400"
          >
            <div className="truncate text-[10px] text-slate-400">{node.url}</div>
            {meta?.tags && meta.tags.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {meta.tags.map((t) => (
                  <span
                    key={t}
                    className="rounded bg-[#00C7BE]/12 px-1.5 py-0.5 text-[10px] font-medium text-[#008F88] dark:bg-[#63E6E2]/15 dark:text-[#63E6E2]"
                  >
                    #{t}
                  </span>
                ))}
              </div>
            ) : (
              <div className="text-[10px] text-slate-400">タグ: 未設定</div>
            )}
            <div className="whitespace-pre-line text-[11px]">
              {meta?.summary ? meta.summary : '3行解説: 未生成（Phase 4 の AI 解析で自動付与）'}
            </div>
            <div className="text-[10px] text-slate-400">
              最終閲覧:{' '}
              {meta?.lastVisitedAt
                ? new Date(meta.lastVisitedAt).toLocaleDateString('ja-JP')
                : '未記録'}
            </div>
            {(meta?.healthStatus === 'broken' || meta?.healthStatus === 'redirect') && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {meta.healthStatus === 'broken' && node.url && (
                  <a
                    href={`https://web.archive.org/web/*/${node.url}`}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded bg-sky-50 px-2 py-0.5 text-[10px] font-medium text-sky-700 hover:bg-sky-100 dark:bg-sky-950/60 dark:text-sky-300"
                  >
                    Wayback Machineで開く
                  </a>
                )}
                {meta.healthStatus === 'redirect' && meta.redirectUrl && onUpdateUrl && (
                  <button
                    type="button"
                    onClick={() => void onUpdateUrl(node.id, meta.redirectUrl!)}
                    className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-medium text-white hover:bg-emerald-700"
                  >
                    移動先URLへ更新
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderTreeNode = (node: BookmarkNodeDTO, depth = 0): React.ReactNode => {
    if (node.url) {
      const meta = metadata.bookmarks[normalizeUrl(node.url)];
      return renderBookmarkRow({ node, meta, folderPath: node.folderPath ?? '' }, depth);
    }

    const isExpanded = Boolean(expandedFolders[node.id]);
    const folderPath = node.folderPath ?? node.title;
    const rule = metadata.folderRules[folderPath];
    const isRootSystemFolder = node.id === '1' || node.id === '2';

    return (
      <div key={node.id}>
        <div
          style={{ paddingLeft: `${depth * 14 + 8}px` }}
          className="group flex items-center gap-1.5 py-1.5 pr-2 hover:bg-white/70 dark:hover:bg-slate-900/70"
        >
          <button
            type="button"
            onClick={() => toggleFolder(node.id)}
            className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
          >
            {isExpanded ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            )}
            <Folder className="h-3.5 w-3.5 shrink-0 text-amber-500" />
            <span className="truncate text-xs font-medium text-[#0C1A19] dark:text-[#F0FDFC]">
              {node.title || 'フォルダ'}
            </span>
            {rule && (
              <span
                title={`分類ルール: ${rule}`}
                className="shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
              >
                ルール有
              </span>
            )}
          </button>

          <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex">
            <button
              type="button"
              onClick={() =>
                openModal({
                  kind: 'createFolder',
                  parentId: node.id,
                  parentTitle: node.title || 'フォルダ',
                })
              }
              title="サブフォルダ作成"
              className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-[#18302E] dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <FolderPlus className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() =>
                openModal({
                  kind: 'rule',
                  folderPath,
                  folderTitle: node.title || 'フォルダ',
                  currentRule: rule ?? '',
                })
              }
              title="分類ルールメモを編集"
              className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-[#18302E] dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <FileText className="h-3 w-3" />
            </button>
            {!isRootSystemFolder && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    openModal({ kind: 'rename', id: node.id, currentTitle: node.title || '' })
                  }
                  title="リネーム"
                  className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-[#18302E] dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <Edit3 className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openModal({
                      kind: 'delete',
                      id: node.id,
                      title: node.title || 'フォルダ',
                      isFolder: true,
                    })
                  }
                  title="削除"
                  className="rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-950 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </>
            )}
          </div>
        </div>

        {isExpanded && node.children?.map((child) => renderTreeNode(child, depth + 1))}
      </div>
    );
  };

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-slate-400">
        ブックマークを読み込み中...
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 text-xs text-rose-600 dark:text-rose-400">
        エラー: {error}
      </div>
    );
  }

  return (
    <div className="relative flex h-full flex-col">
      {/* サブビュー切替 */}
      <div className="flex shrink-0 items-center gap-1 border-b border-[#00C7BE]/18 bg-white/40 px-2.5 py-1.5 dark:border-[#63E6E2]/18 dark:bg-black/20">
        {(
          [
            { id: 'tree', label: 'ツリー' },
            { id: 'tags', label: `タグ (${tagCounts.length})` },
            { id: 'unread', label: `📚 未読 (${unreadBookmarks.length})` },
          ] as const
        ).map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => setSubView(v.id)}
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
              subView === v.id
                ? 'bg-white text-[#008F88] shadow-sm dark:bg-[#162626] dark:text-[#63E6E2]'
                : 'text-[#2D4A48] hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-slate-800/60'
            }`}
          >
            {v.label}
          </button>
        ))}
      </div>

      {/* メイン領域 */}
      <div className="tabby-scroll flex-1 overflow-y-auto">
        {searchQuery.trim() ? (
          <div>
            <div className="border-b border-slate-100 bg-white/70 px-3 py-1.5 text-[11px] text-slate-500 dark:border-[#63E6E2]/18 dark:bg-[#101C1C] dark:text-slate-400">
              検索結果: {filteredFlat.length} 件
            </div>
            {filteredFlat.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                一致するブックマークはありません。
              </div>
            ) : (
              filteredFlat.map((item) => renderBookmarkRow(item, 0))
            )}
          </div>
        ) : subView === 'tree' ? (
          <div className="py-1">{tree.map((node) => renderTreeNode(node, 0))}</div>
        ) : subView === 'tags' ? (
          <div className="p-3">
            {tagCounts.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center text-xs text-slate-400">
                <Tag className="mb-2 h-6 w-6 text-slate-300 dark:text-[#2D4A48]" />
                <p>登録されているタグはまだありません。</p>
                <p className="mt-1 text-[11px]">Phase 4 の AI 分類で自動付与されます。</p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {tagCounts.map(({ tag, count }) => {
                    const active = selectedTag === tag;
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setSelectedTag(active ? null : tag)}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                          active
                            ? 'border-[#00C7BE] bg-[#00C7BE]/12 text-[#008F88] dark:border-[#63E6E2] dark:bg-[#63E6E2]/15 dark:text-[#63E6E2]'
                            : 'border-[#00C7BE]/18 bg-white text-[#18302E] hover:bg-white/70 dark:border-[#63E6E2]/25 dark:bg-[#101C1C] dark:text-[#B0D6D3]'
                        }`}
                      >
                        #{tag} ({count})
                      </button>
                    );
                  })}
                </div>
                {selectedTag && (
                  <div className="border-t border-[#00C7BE]/18 pt-2 dark:border-[#63E6E2]/18">
                    {flatBookmarks
                      .filter((item) => item.meta?.tags?.includes(selectedTag))
                      .map((item) => renderBookmarkRow(item, 0))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div>
            <div className="border-b border-slate-100 bg-white/70 px-3 py-1.5 text-[11px] text-slate-500 dark:border-[#63E6E2]/18 dark:bg-[#101C1C] dark:text-slate-400">
              {unreadReminderDays}日以上未閲覧の項目: {unreadBookmarks.length} 件
            </div>
            {unreadBookmarks.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center text-xs text-slate-400">
                <BookOpen className="mb-2 h-6 w-6 text-slate-300 dark:text-[#2D4A48]" />
                <p>未読（積読）のブックマークはありません。</p>
              </div>
            ) : (
              unreadBookmarks.map((item) => renderBookmarkRow(item, 0))
            )}
          </div>
        )}
      </div>

      {/* 軽量インラインモーダル */}
      {modal && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={handleModalSubmit}
            className="w-full max-w-xs space-y-3 rounded-xl border border-[#00C7BE]/18 bg-white p-4 shadow-xl dark:border-[#63E6E2]/25 dark:bg-[#101C1C]"
          >
            <h3 className="text-xs font-semibold text-[#0C1A19] dark:text-[#F0FDFC]">
              {modal.kind === 'createFolder' && `「${modal.parentTitle}」にフォルダ作成`}
              {modal.kind === 'rename' && '名前の変更'}
              {modal.kind === 'rule' && `分類ルールメモ: ${modal.folderTitle}`}
              {modal.kind === 'move' && `移動: ${modal.title}`}
              {modal.kind === 'delete' && `削除の確認`}
            </h3>

            {(modal.kind === 'createFolder' || modal.kind === 'rename') && (
              <input
                type="text"
                autoFocus
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="名前を入力..."
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0C1A19] outline-none focus:border-[#00C7BE] dark:border-[#63E6E2]/25 dark:bg-[#162626] dark:text-[#F0FDFC]"
              />
            )}

            {modal.kind === 'rule' && (
              <textarea
                rows={3}
                autoFocus
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="例: Ollama、ローカルLLM、プロンプト関連のURLを入れる"
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0C1A19] outline-none focus:border-[#00C7BE] dark:border-[#63E6E2]/25 dark:bg-[#162626] dark:text-[#F0FDFC]"
              />
            )}

            {modal.kind === 'move' && (
              <select
                value={moveTargetId}
                onChange={(e) => setMoveTargetId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0C1A19] outline-none focus:border-[#00C7BE] dark:border-[#63E6E2]/25 dark:bg-[#162626] dark:text-[#F0FDFC]"
              >
                {allFolders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            )}

            {modal.kind === 'delete' && (
              <p className="text-xs text-[#2D4A48] dark:text-[#B0D6D3]">
                「{modal.title}」を削除しますか？{modal.isFolder ? '（配下の項目も削除されます）' : ''}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded-lg border border-[#00C7BE]/18 px-3 py-1 text-xs text-[#2D4A48] hover:bg-slate-100 dark:border-[#63E6E2]/25 dark:text-[#B0D6D3] dark:hover:bg-slate-800"
              >
                キャンセル
              </button>
              <button
                type="submit"
                className={`rounded-lg px-3 py-1 text-xs font-medium text-white ${
                  modal.kind === 'delete'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#00C7BE] dark:bg-[#63E6E2] dark:text-black hover:bg-[#009992] dark:hover:bg-[#4fd9d4]'
                }`}
              >
                {modal.kind === 'delete' ? '削除する' : '保存'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
