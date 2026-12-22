import { Search as SearchIcon } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { isImeComposing } from '@/lib/utils/ime';
import type { SearchHit } from '@/lib/search/query';
import { useSearchStore } from '@/stores/searchStore';
import { useThreadsStore } from '@/stores/threadsStore';
import SearchResultItem from './SearchResultItem';
import { useT } from '@/lib/i18n';

/** 鼠标停多久才算停在一条上（P32-8）。扫过去的那几条不选，不然一路都在展开、收起。 */
const REST_MS = 120;

// Global search overlay (PLAN_EN.md §9.10 / Phase 7). An in-window modal — clicking
// a result navigates the main window. 三个入口：窗口里的 ⌘F（开着项目时是第二下，带着查找条里
// 的词进来，P32-7；没开项目时一下就到）、系统级的 ⌘⇧F（窗口没在前面时用的那个，设置里可改）、
// 侧边栏那个放大镜。
export default function SearchOverlay() {
  const t = useT();
  const open = useSearchStore((s) => s.open);
  const query = useSearchStore((s) => s.query);
  const results = useSearchStore((s) => s.results);
  const loading = useSearchStore((s) => s.loading);
  const error = useSearchStore((s) => s.error);
  const setQuery = useSearchStore((s) => s.setQuery);
  const closeSearch = useSearchStore((s) => s.closeSearch);
  const highlight = useSearchStore((s) => s.highlight);
  const select = useThreadsStore((s) => s.select);

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // `pointer`：是鼠标停上去选中的 —— 那时鼠标多高，这一条的上边多高。键盘选的是 null。
  const [selected, setSelected] = useState<{
    index: number;
    pointer: { y: number; top: number } | null;
  }>({ index: 0, pointer: null });
  const rest = useRef(0);
  // 鼠标上一次在哪；刚打开时还不知道，是 null。
  const mouse = useRef<{ x: number; y: number } | null>(null);

  // ⭐ 2026-08-27：`select()` 不只是选中 —— ⌘F 是划了词之后按的，搜索框里已经有那个词了，
  // 不全选的话下一个字会**接在它后面**，用户得先删一遍。选中之后，接着打字就是换一个词，
  // 直接按 ↵ 就是查划中的这个。
  // 关掉的时候光标回到原来的地方（P32-7：按两下 ⌘F 到了这里，Esc 退回项目里的查找条，接着打字就行）。
  useEffect(() => {
    if (!open) return;
    mouse.current = null;
    const before = document.activeElement;
    inputRef.current?.focus();
    inputRef.current?.select();
    return () => {
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, [open]);

  // A fresh result set resets the selection to the top.
  useEffect(() => {
    setSelected({ index: 0, pointer: null });
  }, [results]);

  // 选中的那条展开了，原来那条收回去：滚到看得见它。鼠标选的，它还不能从鼠标底下跑掉（不然接着一点，
  // 点开的是别的一条）：先滚回原来的高度；列表已经在最顶上、滚不了，就让它往下撑到鼠标那儿。
  useLayoutEffect(() => {
    const row = listRef.current?.children[selected.index];
    if (!(row instanceof HTMLElement)) return;
    const { pointer } = selected;
    if (pointer) listRef.current!.parentElement!.scrollTop += row.getBoundingClientRect().top - pointer.top;
    row.scrollIntoView({ block: 'nearest' });
    const short = pointer ? pointer.y - row.getBoundingClientRect().bottom : -1;
    if (short < 0) return;
    row.style.minHeight = `${row.offsetHeight + short + 8}px`;
    return () => {
      row.style.minHeight = '';
    };
  }, [selected]);

  if (!open) return null;

  // 鼠标（滚轮也算）停下来，指着哪条就选中哪条。
  // ⚠️ 只认真的动了的：一条展开，底下的就往下挪，浏览器会替没动的鼠标补发「进来」，WebKit 在列表滚过之后
  // 连「移动」也补（位置没变）。认了它们，选中的会自己接着往下跑，↑↓ 也会被没动的鼠标抢走。
  const pointAt = (e: MouseEvent<HTMLDivElement>): void => {
    const { clientX: x, clientY: y } = e;
    const was = mouse.current;
    mouse.current = { x, y };
    if (e.type === 'mousemove' && (!was || (was.x === x && was.y === y))) return;
    clearTimeout(rest.current);
    rest.current = window.setTimeout(() => {
      const under = document.elementFromPoint(x, y);
      const rows = [...(listRef.current?.children ?? [])];
      const index = rows.findIndex((row) => row.contains(under));
      if (index < 0) return;
      setSelected({ index, pointer: { y, top: rows[index]!.getBoundingClientRect().top } });
    }, REST_MS);
  };
  const step = (by: 1 | -1): void => {
    clearTimeout(rest.current);
    setSelected((s) => ({
      index: Math.max(0, Math.min(s.index + by, results.length - 1)),
      pointer: null,
    }));
  };

  // Navigate to the result's thread, mark its block for scroll + flash, then close.
  const navigate = (hit: SearchHit) => {
    select(hit.threadId);
    highlight(hit.blockId);
    closeSearch();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // IME composition (e.g. typing English via pinyin) needs Enter / arrows
    // to commit or move through candidates. Hijacking those keystrokes as
    // navigation would jump to the first result before the user even saw the
    // candidate list.
    if (isImeComposing(e.nativeEvent)) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeSearch();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      step(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      step(-1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const hit = results[selected.index];
      if (hit) navigate(hit);
    }
  };

  const trimmed = query.trim();

  return (
    <div
      className="fixed inset-0 z-50 flex justify-center bg-ink/30 px-8 pt-[12vh]"
      onClick={closeSearch}
      onMouseMove={pointAt}
      onWheel={pointAt}
    >
      <div
        className="flex max-h-[72vh] w-[620px] flex-col overflow-hidden rounded-lg border border-line-strong bg-paper"
        style={{ boxShadow: 'var(--shadow-toast)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-none items-center gap-2 border-b border-line px-4 py-3">
          <SearchIcon size={15} className="flex-none text-muted" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={t('搜索所有工作区和项目…')}
            className="flex-1 bg-transparent font-ui text-[14px] text-ink outline-none placeholder:text-muted"
            spellCheck={false}
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
          {error ? (
            <p className="px-3 py-8 text-center text-xs" style={{ color: 'var(--urgent)' }}>
              {t('搜索失败：{msg}', { msg: error })}
            </p>
          ) : !trimmed ? (
            <p className="px-3 py-8 text-center text-xs italic text-muted">
              {t('输入关键词，搜索任意项目中的内容和批注')}
            </p>
          ) : results.length === 0 && !loading ? (
            <p className="px-3 py-8 text-center text-xs italic text-muted">
              {t('没找到相关内容——换个关键词试试？')}
            </p>
          ) : (
            <div ref={listRef} className="space-y-1">
              {results.map((hit, i) => (
                <SearchResultItem
                  key={hit.blockId}
                  hit={hit}
                  selected={i === selected.index}
                  onActivate={() => navigate(hit)}
                />
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-none items-center justify-between border-t border-line bg-paper-2/40 px-4 py-2 text-[10px] text-muted">
          <span>{trimmed && results.length > 0 ? t('{n} 条结果', { n: results.length }) : t('全文搜索 · 完全本地运行')}</span>
          <span>{t('↑↓ 选择 · ↵ 跳转 · esc 关闭')}</span>
        </div>
      </div>
    </div>
  );
}
