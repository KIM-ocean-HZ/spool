import { AlertTriangle } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  actionState,
  applyWeeklyAction,
  dayOf,
  loadActionContext,
  type ActionContext,
} from '@/lib/ai/weeklyActions';
import type { WeeklyAction, WeeklyDropped, WeeklyReview } from '@/lib/ai/weeklyStructured';
import { useQuote, useT } from '@/lib/i18n';
import { IS_MAC } from '@/lib/platform';
import type { Thread } from '@/lib/db/threads';
import { useProposalsStore } from '@/stores/proposalsStore';
import { useThreadsStore } from '@/stores/threadsStore';
import { toast } from '@/stores/toastStore';

/** P10 (Ocean 2026-10-26) — a weekly review that came back as data: one card per project, in the
 *  P9S-5 layout (labels in a column of their own so the rows line up down the page).
 *
 *  ⛔ Nothing is shortened and nothing gets an ellipsis: every field is on screen whole, however
 *  long the model made it (任务书 §1). Quotes are plain text, never Markdown — they are the user's
 *  words exactly as the gate matched them, and rendering would change how they read. */
export default function StructuredReview({ review, client }: { review: WeeklyReview; client: string }) {
  const t = useT();
  const byWs = useThreadsStore((s) => s.threadsByWorkspace);
  const select = useThreadsStore((s) => s.select);
  // P10-3: what each button shows is read off the library — re-read when a project changes (a
  // click, an undo, a hand edit elsewhere) or 待审 moves (the user decided a pair there).
  const pendingSupersede = useProposalsStore((s) => s.supersedeProposals);
  const [ctx, setCtx] = useState<ActionContext | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    void loadActionContext(review, Date.now())
      .then((c) => live && setCtx(c))
      .catch((e) => console.warn('[review] reading what the buttons stand on failed', e));
    return () => {
      live = false;
    };
  }, [review, byWs, pendingSupersede, version]);
  // Clicked on this page in this session — those get the 「⌘Z 可以撤销」 line.
  const [clicked, setClicked] = useState<ReadonlySet<string>>(new Set());
  const threads = useMemo(() => {
    const byId = new Map<string, Thread>();
    const byTitle = new Map<string, Thread>();
    for (const th of Object.values(byWs).flat()) {
      byId.set(th.id, th);
      byTitle.set(th.title.trim(), th);
    }
    return { byId, byTitle };
  }, [byWs]);
  // A review read before its projects were matched (P10-2 does that) still links by title; the
  // digest names a project 「workspace / project」, and the part after the last slash is the project.
  const threadOf = (threadId: string | null, title: string): Thread | undefined =>
    (threadId ? threads.byId.get(threadId) : undefined) ??
    threads.byTitle.get(title) ??
    threads.byTitle.get(title.split(' / ').pop()!.trim());

  return (
    <div className="mt-2 space-y-2.5">
      {review.projects.map((p, i) => {
        const thread = threadOf(p.threadId, p.title);
        return (
          <section key={i} className="rounded-lg border border-line bg-paper px-4 py-3">
            <header className="flex flex-wrap items-baseline gap-x-2">
              {thread ? (
                <button
                  type="button"
                  onClick={() => select(thread.id)}
                  title={t('打开这个项目')}
                  className="text-left font-serif text-[15px] text-ink transition-colors hover:text-accent"
                >
                  {p.title}
                </button>
              ) : (
                <h4 className="font-serif text-[15px] text-ink">{p.title}</h4>
              )}
              {/* The deadline is Spool's own fact, not something the model was asked to repeat. */}
              {thread?.deadline != null && (
                <span className="text-[11px] text-muted">{t('截止于 {date}', { date: dayOf(thread.deadline) })}</span>
              )}
            </header>
            <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[13px] leading-relaxed">
              {p.did && <Row label={t('新进展')}>{p.did}</Row>}
              {p.stuck && <Row label={t('卡点')}>{p.stuck}</Row>}
              {p.signals.length > 0 && (
                <Row label={t('信号')}>
                  <ul className="space-y-1">
                    {p.signals.map((s, j) => (
                      <li key={j}>
                        <Quote text={s.quote} />
                        {s.why && <span className="text-ink-2"> —— {s.why}</span>}
                        {s.retyped && <Retyped />}
                      </li>
                    ))}
                  </ul>
                </Row>
              )}
              {/* 任务书 §3 P10-3: a finished or private project gets no buttons. */}
              {p.actions.length > 0 && !thread?.isPrivate && (
                <Row label={t('建议')}>
                  {thread?.status === 'done' ? (
                    <span className="text-[12px] text-muted">
                      {t('这个项目已标为完成，因此不会生成建议操作。')}
                      {p.actions.some((a, j) => a.kind === 'mark_done' && clicked.has(`${i}:${j}`)) && <UndoHint />}
                    </span>
                  ) : (
                    <ul className="space-y-2">
                      {/* Gone since the review: what it suggested stays readable, with no button. */}
                      {!thread && <li className="text-[12px] text-muted">{t('那个项目已不存在。')}</li>}
                      {p.actions.map((a, j) => (
                        <li key={j}>
                          <ActionItem
                            action={a}
                            thread={thread}
                            ctx={ctx}
                            client={client}
                            mine={clicked.has(`${i}:${j}`)}
                            onDone={() => {
                              setClicked((prev) => new Set(prev).add(`${i}:${j}`));
                              setVersion((v) => v + 1);
                            }}
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </Row>
              )}
            </dl>
          </section>
        );
      })}
      {review.next && (
        <div className="whitespace-pre-wrap border-l-2 border-accent/40 pl-3 text-[13px] leading-relaxed text-ink-2">
          {review.next}
        </div>
      )}
      <DroppedNote dropped={review.dropped} />
    </div>
  );
}

/** P10-2 (任务书 §3: 「丢了几条在页面底下说一句」). ⚠️ With what each one said — 2026-08-23 Ocean on a
 *  bare count: 「不允许这样的情况发生」. And said plainly as the AI's slip, not the user's project
 *  (the same sentence the stale check's note uses). ⚠️ The reason comes from Rust; nothing is
 *  re-judged here. */
function DroppedNote({ dropped }: { dropped: WeeklyDropped[] }) {
  const t = useT();
  const q = useQuote();
  if (dropped.length === 0) return null;
  const why: Record<string, string> = {
    quote: t('它引用的这句话并不在发送给它的材料里。'),
    no_project: t('它写的项目名在 Spool 里找不到匹配项（或者匹配到了多个）。'),
    finished: t('这个项目已标为完成，周回顾不会动它。'),
    no_line: t('它提到的这条跟进在该项目中并未开启（或者已经关掉了）。'),
    standing: t('这是一条永久跟进，周回顾不会关掉它。'),
    no_block: t('这两处引用与该项目里的块对不上。'),
    same_block: t('这两处引用都在同一个块里。'),
    unknown_kind: t('Spool 没有这个操作。'),
    bad_date: t('这个日期不存在。'),
  };
  const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);
  return (
    <div className="rounded-md border border-line bg-paper-2/40 px-3 py-2 text-[11px]">
      <div className="flex items-start gap-1.5 text-ink-2">
        <AlertTriangle size={12} className="mt-0.5 flex-none" />
        <div>
          {t('AI 还多说了 {n} 条，上面没有显示。这是 AI 搞错了，不是你项目的问题。以下是它的原话：', { n: dropped.length })}
        </div>
      </div>
      <ul className="mt-1.5 space-y-1.5 pl-5 text-muted">
        {dropped.map((d, i) => {
          const it = d.item;
          const said = [it.line, it.quote, it.old_quote ?? it.oldQuote, it.new_quote ?? it.newQuote, it.text, it.did]
            .map(str)
            .filter((s): s is string => s !== null);
          return (
            <li key={i} className="whitespace-pre-wrap">
              <div>
                {d.project && <span className="text-ink-2">〈{d.project}〉</span>}
                {why[d.reason] ?? t('漏掉了它本该填写的内容。')}
              </div>
              {said.map((s, j) => (
                <div key={j}>{q(s)}</div>
              ))}
              {str(it.why) && <div className="text-muted/70">{t('它的理由：{s}', { s: str(it.why)! })}</div>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Retyped() {
  const t = useT();
  return <span className="text-[11px] text-muted/70"> {t('（引文里的标点符号重新输入过）')}</span>;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="whitespace-nowrap pt-[3px] text-[11px] text-muted">{label}</dt>
      <dd className="min-w-0 whitespace-pre-wrap text-ink-2">{children}</dd>
    </>
  );
}

function Quote({ text }: { text: string }) {
  const q = useQuote();
  return <span className="text-ink">{q(text)}</span>;
}

/** One suggested action: the button (or, once the library has it, what became of it), then why
 *  and the sentence it rests on. Same quiet look as the stale check's choices — the AI suggested it,
 *  the user decides, so it is not dressed up as the thing to press. */
function ActionItem({
  action: a,
  thread,
  ctx,
  client,
  mine,
  onDone,
}: {
  action: WeeklyAction;
  thread: Thread | undefined;
  ctx: ActionContext | null;
  client: string;
  mine: boolean;
  onDone: () => void;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const state = ctx && thread ? actionState(a, thread, ctx) : null;
  const what =
    a.kind === 'mark_done'
      ? t('标为完成')
      : a.kind === 'set_deadline'
        ? thread && thread.deadline !== null && dayOf(thread.deadline) !== a.date
          ? t('将截止日期从 {a} 改到 {b}', { a: dayOf(thread.deadline), b: a.date ?? '' })
          : t('将截止日期设为 {date}', { date: a.date ?? '' })
        : a.kind === 'add_follow_up'
          ? t('添加跟进：{text}', { text: a.text ?? '' })
          : a.kind === 'close_follow_up'
            ? t('关掉这条跟进：{line}', { line: a.line ?? '' })
            : a.kind === 'propose_supersede'
              ? t('提议替换旧块（将进入待确认）')
              : t('提议更正（将进入待确认）');
  // Clicked here just now reads as done; found that way in the library reads as already so.
  const after: Record<string, string> = {
    applied:
      a.kind === 'set_deadline'
        ? mine
          ? t('已完成。')
          : t('截止日期已经是这一天了。')
        : a.kind === 'add_follow_up'
          ? mine
            ? t('已添加到跟进。')
            : t('已经在跟进列表里了。')
          : a.kind === 'close_follow_up'
            ? mine
              ? t('已关掉。')
              : t('这条跟进已经关掉了。')
            : t('已标为完成。'),
    queued: t('已放入待确认，等你处理。'),
    settled: t('那两个块已经处理过了。'),
    gone: a.kind === 'close_follow_up' ? t('这条跟进已经不在了。') : t('那两个块已经不在了。'),
  };
  const click = async (): Promise<void> => {
    if (!thread) return;
    setBusy(true);
    try {
      await applyWeeklyAction(a, thread.id, client);
      onDone();
    } catch (e) {
      toast.error(t('这一步没成功'), e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        {state === 'ready' ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void click()}
            className="rounded border border-line bg-paper px-2 py-0.5 text-left text-[12px] text-ink-2 transition-colors enabled:hover:border-accent enabled:hover:text-accent disabled:opacity-50"
          >
            {what}
          </button>
        ) : (
          <span className="text-ink-2">{what}</span>
        )}
        {state !== null && state !== 'ready' && (
          <span className="text-[11px] text-muted">
            {after[state]}
            {mine && state === 'applied' && <UndoHint />}
          </span>
        )}
      </div>
      {a.why && <div className="text-[12px] text-ink-2">{a.why}</div>}
      {a.retyped && <Retyped />}
      {a.quote !== null && (
        <div className="text-[12px] text-muted">
          {t('依据：')}
          <Quote text={a.quote} />
        </div>
      )}
      {a.oldQuote !== null && (
        <div className="text-[12px] text-muted">
          {t('原内容：')}
          <Quote text={a.oldQuote} />
        </div>
      )}
      {a.newQuote !== null && (
        <div className="text-[12px] text-muted">
          {t('新内容：')}
          <Quote text={a.newQuote} />
        </div>
      )}
    </div>
  );
}

function UndoHint() {
  const t = useT();
  return <span> {t('按 {key} 可撤销。', { key: IS_MAC ? '⌘Z' : 'Ctrl+Z' })}</span>;
}
