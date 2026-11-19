import { ContentRuns } from '@/lib/blocks/contentRuns';
import { MarkdownContent } from '@/lib/blocks/MarkdownContent';
import type { Block } from '@/lib/db/blocks';
import { useQuote, useT } from '@/lib/i18n';
import { formatBlockTime } from '@/lib/utils/time';
import SeqBadge from './SeqBadge';

interface Props {
  /** The correcting block — the one carrying refKind 'corrects' and the quote. */
  correction: Block;
  /** ⭐ S5：它划的是哪一句。**卡片指回去的那一头** —— 之前只有「句子 → 更正」这一个方向。 */
  quote?: string | null;
  /** Undo entry point. Absent on read-only surfaces. */
  onRemove?: () => void;
}

// 2026-08-19 (Ocean) — the correction, shown where it belongs: next to the sentence it
// corrects, opened by clicking the marked sentence itself.
// ⛔ 2026-10-16 (Ocean 甲 + 预览): it is no longer drawn UNDER that sentence — the correcting
// block has its own card in the timeline, and this note is what the CorrectionPopover shows
// when the marked sentence is clicked (a look at it without leaving the sentence).
//
// What this replaces: two lines of pointer («↩ 更正了其中一处：#N» on the newer block,
// «⚠️ 其中一处已被更正：#N» on the older one), both of which navigated somewhere else.
// Ocean:「点击跳转这种混乱的展示」— a correction is a statement ABOUT the sentence above it,
// and the way to show subordination is to put it under that sentence, not to send the reader
// to another block and let them work out the relation from a number.
//
// ⚠️ The correcting block is still a block: same row, same seq, same place in the pack, still
// append-only, and its own card in the timeline. Nothing here deletes or rewrites the original.
//
// ⚠️ AI and user corrections are told apart on purpose (Ocean:「AI和人工做区分」). An AI's
// carries its client label and its number, because it is content someone else wrote into the
// user's library and the pack will read it back under that label. The user's own carries
// neither: it is simply theirs, and the warm rule says so without a badge.
export default function CorrectionNote({ correction, quote, onRemove }: Props) {
  const t = useT();
  const q = useQuote();
  // The one distinction that matters here. `source` is the client label MCP stamps
  // ('Codex · MCP'); a block written in this window has none.
  const byAi = !!correction.source?.trim();

  return (
    <div
      className={`border-l border-dashed pl-2.5 ${
        byAi ? 'border-[var(--notice-warm-edge)]' : 'border-accent/45'
      }`}
    >
      <div className="mb-0.5 flex items-baseline gap-1.5 font-ui text-[11px] text-muted">
        <span className="shrink-0">{t('更正')}</span>
        {byAi ? (
          <>
            {correction.seq != null && <SeqBadge seq={correction.seq} />}
            <span className="min-w-0 truncate text-ink-2">{correction.source}</span>
          </>
        ) : (
          <span className="shrink-0 text-accent">{t('你写的')}</span>
        )}
        <time className="shrink-0 font-mono tabular-nums opacity-70">
          {formatBlockTime(correction.createdAt)}
        </time>
        {onRemove && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
            // ⭐ S1（2026-08-24）：原来写的是「解除」——「解除」在这个界面上从来没被解释过，
            // 和 U9 判掉「只退旧的」里那个「退」是同一条理由。
            // ⚠️ 2026-08-25（Ocean）：它现在**把这条更正整块删掉**，不再只是解开关系 ——
            // 解开之后剩下的那一块（内容就是「这句话应该是……」）脱离了它划的那一句就没人
            // 读得懂，Ocean 的原话是「直接消失」。⛔ 所以这句提示必须说清删的是什么、怎么回来。
            title={t('取消这条更正——对应的更正块也会一并删除（按 ⌘Z 可恢复）')}
            className="ml-auto shrink-0 transition-colors hover:text-accent"
          >
            {t('取消更正')}
          </button>
        )}
      </div>
      {/* ⭐ S5（2026-08-24，Ocean 选丙）：卡片指回它划的那一句。
          ⚠️ 同一段里挂着两条更正的时候，「跟在那一段底下」这个位置分不出谁是谁 ——
          真库 seq 21 上就挂着两条。⛔ 所以位置和这一句都要有，少一样就又回到
          「点一次、记住、再点一次、再比对」。 */}
      {quote?.trim() && (
        <div className="mb-1 font-ui text-[11px] leading-snug text-muted">
          <span className="opacity-70">{t('针对：')}</span>
          <span className="text-ink-2">{q(quote)}</span>
        </div>
      )}
      <div className="font-ui text-[13px] leading-[1.55] text-ink-2">
        {/* 2026-10-16: the preview of a whole block (#20 was a 2700-character plan) — drawn the
            way its card draws it, paragraphs and all, not run together into one line. */}
        <MarkdownContent content={correction.content} />
      </div>
      {correction.annotation?.trim() && (
        <div className="mt-1 font-ui text-[12px] leading-[1.5] text-muted">
          <ContentRuns content={correction.annotation} />
        </div>
      )}
    </div>
  );
}
