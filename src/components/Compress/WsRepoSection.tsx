import type { RepoDropped } from '@/lib/ai/compress';
import { useQuote, useT } from '@/lib/i18n';
import type { WsBlockRef, WsRepoItems } from '@/lib/stale/wsItems';
import type { WsAction } from '@/stores/compressStore';
import { Choice } from './StaleParts';

// P16-7（Ocean 11-10 #9 → 第 286 条）：工作区带着仓库查的那一次多出来的三样 —— 对照仓库（P16-4）那三样搬到这一页，
// 和上面「被取代的旧块」「可能已经结束的项目」排在同一张单子上。按钮和这一页的规矩一样（⛔ 不许出现「作废」两个字，
// 08-23 / S1）：「更正一处 / 整条取代 / 不动」「关掉 / 留着」「换成这句 / 不用」。点了才生效，做的事在 compressStore
// `decideStaleWs`（`r` / `f` / `s`）。

type T = ReturnType<typeof useT>;

export const repoSourceName = (t: T, from: string): string =>
  from === 'commits' ? t('提交记录') : from === 'changes' ? t('改动过的文件') : from;

const DROP_REASON = (t: T): Record<string, string> => ({
  no_block: t('它提到的那个块已经不在了'),
  quote_stale: t('它引用的内容不在旧块里'),
  no_source: t('仓库里没有这个文件'),
  quote_new: t('它引用的内容不在那个仓库文件里'),
  no_item: t('那一条不在跟进列表里'),
  user_summary: t('摘要是你自己写的，所以保持原样'),
  empty: t('未说明原因'),
});

export default function WsRepoSection({
  repo,
  decided,
  name,
  label,
  onDecide,
}: {
  repo: WsRepoItems;
  decided: Record<string, WsAction>;
  name: (threadId: string) => string;
  label: (r: WsBlockRef) => string;
  onDecide: (key: string, action: WsAction) => void;
}) {
  const t = useT();
  const q = useQuote();
  const item = 'rounded-md border border-line bg-paper px-3 py-2 text-[11px]';
  return (
    <>
      {repo.blocks.length > 0 && (
        <section className="mb-4">
          <h3 className="mb-1.5 text-[11px] font-medium text-ink-2">{t('被仓库内容推翻的旧块（{n}）', { n: repo.blocks.length })}</h3>
          <ul className="space-y-2">
            {repo.blocks.map((p, i) => {
              const done = decided[`r${i}`];
              const oldL = label(p.stale);
              return (
                <li key={`r${i}`} className={`${item} ${done ? 'opacity-50' : ''}`}>
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span className="font-mono text-muted">{oldL}</span>
                    <span className="min-w-0 flex-1 text-ink-2">{p.why}</span>
                    {p.retyped && <span className="flex-none text-muted/70">{t('（引文里的标点符号重新输入过）')}</span>}
                  </div>
                  <div className="mt-1.5 space-y-1 text-ink-2">
                    <div>
                      <span className="text-muted">{t('在较旧的 {b} 中：', { b: oldL })}</span>{q(p.quoteStale)}
                    </div>
                    <div>
                      <span className="text-muted">{t('仓库（{from}）：', { from: repoSourceName(t, p.from) })}</span>{q(p.quoteNew)}
                    </div>
                  </div>
                  {done ? (
                    <div className="mt-1.5 text-muted">
                      {done === 'merge'
                        ? t('已更正一处：仓库里的这句话已存成一个块，用来更正 {old}。', { old: oldL })
                        : done === 'retire'
                          ? t('已替换：仓库里的这句话已存成一个块；之后打包会带入它，不再包含 {old}。', { old: oldL })
                          : t('已保持原样。')}
                    </div>
                  ) : (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <Choice
                        label={t('更正一处')}
                        hint={t('把仓库里的这句话存成这个项目的一个块，用来更正 {old}。{old} 会保留下来，打包时也会继续带入。', { old: oldL })}
                        onClick={() => onDecide(`r${i}`, 'merge')}
                      />
                      <Choice
                        label={t('整条替换')}
                        hint={t('把仓库里的这句话存成这个项目的一个块；之后打包会带入它，不再包含 {old}（不会被删掉，依然可以搜索到）。', { old: oldL })}
                        onClick={() => onDecide(`r${i}`, 'retire')}
                      />
                      <Choice
                        label={t('保持原样')}
                        hint={t('这个块保持原样，资料库不做任何改动，此项会从列表中移除。')}
                        onClick={() => onDecide(`r${i}`, 'keep')}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {repo.followUps.length > 0 && (
        <section className="mb-4">
          <h3 className="mb-1.5 text-[11px] font-medium text-ink-2">{t('前提已失效的跟进（{n}）', { n: repo.followUps.length })}</h3>
          <ul className="space-y-2">
            {repo.followUps.map((f, i) => {
              const done = decided[`f${i}`];
              const where = f.by ? label(f.by) : t('仓库（{from}）', { from: repoSourceName(t, f.from ?? '') });
              return (
                <li key={`f${i}`} className={`${item} ${done ? 'opacity-50' : ''}`}>
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span className="font-medium text-ink">{t('〈{name}〉的跟进：{line}', { name: name(f.threadId), line: f.line })}</span>
                    <span className="min-w-0 flex-1 text-ink-2">{f.why}</span>
                  </div>
                  <div className="mt-1.5 text-ink-2">
                    <span className="text-muted">{t('在 {b} 中：', { b: where })}</span>{q(f.quoteNew)}
                  </div>
                  {done ? (
                    <div className="mt-1.5 text-muted">{done === 'close' ? t('已关掉（按 ⌘Z 可撤销）。') : t('已保留。')}</div>
                  ) : (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <Choice label={t('关掉@followup')} hint={t('不再跟进这一条；关掉的条目会留在跟进编辑器里，点一下就能重新打开。')} onClick={() => onDecide(`f${i}`, 'close')} />
                      <Choice label={t('保留')} hint={t('继续跟进这一条；此项会从列表中移除。')} onClick={() => onDecide(`f${i}`, 'keep')} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {repo.summaries.length > 0 && (
        <section className="mb-4">
          <h3 className="mb-1.5 text-[11px] font-medium text-ink-2">{t('可能需要调整的摘要（{n}）', { n: repo.summaries.length })}</h3>
          <ul className="space-y-2">
            {repo.summaries.map((x, i) => {
              const done = decided[`s${i}`];
              return (
                <li key={`s${i}`} className={`${item} ${done ? 'opacity-50' : ''}`}>
                  <div className="font-medium text-ink">{t('〈{name}〉的摘要可改为：{text}', { name: name(x.threadId), text: x.text })}</div>
                  {x.why && <div className="mt-0.5 text-ink-2">{x.why}</div>}
                  {done ? (
                    <div className="mt-1.5 text-muted">{done === 'apply' ? t('已替换。') : t('未替换。')}</div>
                  ) : (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <Choice label={t('用这一版')} hint={t('它依然算作 AI 写的摘要，之后 AI 还可以再改；你自己写的摘要，Spool 绝不会提议替换。')} onClick={() => onDecide(`s${i}`, 'apply')} />
                      <Choice label={t('不用了')} hint={t('摘要保持原样。')} onClick={() => onDecide(`s${i}`, 'keep')} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <RepoDroppedNote t={t} dropped={repo.dropped} />
      {repo.synced && <p className="mt-2 text-[11px] text-muted">{t('已全部处理——已记录为对照仓库检查完毕。')}</p>}
    </>
  );
}

/** 闸挡掉的那几条，整条摆出来（工程护栏「闸挡住的那几条必须整条带回来」）。 */
function RepoDroppedNote({ t, dropped }: { t: T; dropped: RepoDropped[] }) {
  const q = useQuote();
  if (dropped.length === 0) return null;
  const reason = DROP_REASON(t);
  return (
    <details className="mt-2 text-[11px] text-muted">
      <summary className="cursor-pointer">{t('另有 {n} 条因引用内容不匹配未显示', { n: dropped.length })}</summary>
      <ul className="mt-1 space-y-1">
        {dropped.map((d, i) => (
          <li key={i}>
            {d.label ? `${d.label} · ` : ''}
            {d.why}
            {d.quote ? t('（{q}）', { q: q(d.quote) }) : ''} — {reason[d.reason] ?? d.reason}
          </li>
        ))}
      </ul>
    </details>
  );
}
