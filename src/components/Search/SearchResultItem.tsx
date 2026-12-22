import type { ReactNode } from 'react';
import type { PassageLine, SearchHit } from '@/lib/search/query';
import { useSearchStore } from '@/stores/searchStore';
import { formatBlockTime } from '@/lib/utils/time';
import { useT } from '@/lib/i18n';

interface Props {
  hit: SearchHit;
  selected: boolean;
  onActivate: () => void;
}

// The words of one line, every match in it wrapped in <mark>.
const renderLine = ({ text, marks }: PassageLine): ReactNode => {
  const parts: ReactNode[] = [];
  let from = 0;
  for (const m of marks) {
    parts.push(
      text.slice(from, m.start),
      <mark
        key={m.start}
        className="rounded-sm px-0.5 text-ink"
        style={{ backgroundColor: 'var(--search-hit)' }}
      >
        {text.slice(m.start, m.end)}
      </mark>,
    );
    from = m.end;
  }
  return parts.length > 0 ? [...parts, text.slice(from)] : text || ' ';
};

export default function SearchResultItem({ hit, selected, onActivate }: Props) {
  const t = useT();
  // P32-8: the selected one opens up — the whole paragraph the words are in, 12 lines at most.
  // The others stay as they were: the hit line and its neighbours, the first match marked.
  const lines = selected
    ? hit.passage
    : hit.snippet.map((l) => ({ ...l, marks: l.match ? [l.match] : [] }));

  // v2.9 §9.10 / §19.17: kick off in-block navigation BEFORE the overlay's
  // existing navigate(thread switch + scroll). BlockItem reads activeHits the
  // moment it mounts in the destination thread and renders the auto-expand +
  // highlights + the find bar in one paint. Always called — even with zero
  // literal offsets (e.g. the FTS5 trigram path matched without a substring),
  // because the auto-expand and active-block tint still need to fire.
  const activate = () => {
    const { query } = useSearchStore.getState();
    useSearchStore
      .getState()
      .startNavigation(hit.blockId, hit.hitOffsets, query.trim(), hit.threadId);
    onActivate();
  };

  return (
    <div
      onClick={activate}
      className={`cursor-pointer rounded-md border px-3 py-2 transition-colors ${
        selected ? 'border-accent bg-paper-2' : 'border-transparent hover:bg-paper-2/50'
      }`}
    >
      <div className="space-y-0.5 font-ui text-[12.5px] leading-[1.5]">
        {lines.map((line, i) => (
          <div
            key={i}
            className={`break-words border-l-2 pl-2 ${
              line.isHit ? 'border-accent text-ink-2' : 'border-transparent text-muted'
            } ${selected && line.isHit ? 'line-clamp-[12] whitespace-pre-line' : ''}`}
          >
            {renderLine(line)}
          </div>
        ))}
      </div>
      {hit.missingTerms.length > 0 && (
        <div className="mt-1 font-ui text-[11px] leading-snug text-muted">
          {t('没有找到：{terms}', { terms: hit.missingTerms.join(t('、')) })}
        </div>
      )}
      {/* ⭐ S8（2026-08-24）：**这一块整体是什么。**
          片段说的是「字在哪儿对上的」，这一行说的是「它们是什么的一部分」——
          一个 2,000 字的长块，只看片段是认不出来的。
          ⚠️ 没有人写过就整行不出现，⛔ 不占位、不写「（暂无）」。 */}
      {hit.gist?.trim() && (
        <div className="mt-1 truncate font-ui text-[11px] leading-snug text-muted/90">
          {hit.gist}
        </div>
      )}
      <div className="mt-1.5 flex items-center gap-1.5 text-[10px] text-muted">
        {hit.field === 'annotation' && (
          <span className="flex-none rounded-sm border border-line px-1 text-accent">{t('批注')}</span>
        )}
        <span className="truncate">
          {hit.workspaceTitle || t('收件箱')} / {hit.threadTitle || t('无标题')}
        </span>
        <span className="flex-none">· {formatBlockTime(hit.createdAt)}</span>
      </div>
    </div>
  );
}
