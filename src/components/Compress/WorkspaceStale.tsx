import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Loader2, ScanSearch } from 'lucide-react';
import { estimateCost, formatYuan, FAILURE_SENTENCE } from '@/lib/ai/compress';
import { alreadyCorrects } from '@/lib/blocks/staleGuards';
import { dateLocale, useLanguage, useQuote, useT } from '@/lib/i18n';
import { wsRepoKeys, type WsBlockRef, type WsDroppedItem } from '@/lib/stale/wsItems';
import { staleAutoNextAt, tenThousands, type WsStalePlan } from '@/lib/stale/workspace';
import { resolveVendor, vendorName } from '@/lib/ai/vendors';
import Toggle from '@/components/ui/Toggle';
import { ENGINE_LABEL, useEngineStore } from '@/stores/engineStore';
import { useCompressStore, wsStaleLeft } from '@/stores/compressStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { useThreadsStore } from '@/stores/threadsStore';
import { routeFor, useRoads } from '@/lib/engine/roads';
import RoadPicker from '@/components/AiSetup/RoadPicker';
import { Choice, Stat } from './StaleParts';
import WsRepoSection from './WsRepoSection';
import { useFolderStore } from '@/stores/folderStore';

type T = (key: string, vars?: Record<string, string | number>) => string;

// P9V-2 —— 「过期检测」页签查整个工作区的那一页（Ocean 10-24 第 192、196 – 202 条）。
//
// ⭐ 骨架和「只查这个项目」那一页一样（顶上一句说明 · 中间一格结果 · 右下角一个动作按钮），
// 中间多一段「可能已经结束的项目」。
// ⛔ 仍然不许出现「作废」两个字（§2.E3）；三个按钮的名字和那一页一个字不差。
// ⛔ 跑之前不说要花多少钱（D0 红线）；超上限的时候说的是字数，不是钱。
export default function WorkspaceStale({
  workspaceId,
  plan,
  fromThreadId,
}: {
  workspaceId: string;
  plan: WsStalePlan | null;
  /** P16-7：从哪个项目点进来的 —— 它所在的工作区连着文件夹，就把仓库一起带上。 */
  fromThreadId?: string;
}) {
  const t = useT();
  const q = useQuote();
  const lang = useLanguage();
  const folder = useFolderStore((s) => (fromThreadId ? (s.views[fromThreadId] ?? null) : null));
  const session = useCompressStore((s) => s.staleWs[workspaceId] ?? null);
  const running = useCompressStore(
    (s) => s.running && s.runningKind === 'stale' && s.runningKey === `w:${workspaceId}`,
  );
  const busy = useCompressStore((s) => s.running || s.batchRunning);
  const error = useCompressStore((s) => s.staleWsErrors[workspaceId] ?? null);
  const live = useCompressStore((s) => s.staleWsBlocks[workspaceId]);
  const scan = useCompressStore((s) => s.runStaleScanWorkspace);
  const cancel = useCompressStore((s) => s.cancel);
  const decide = useCompressStore((s) => s.decideStaleWs);
  const refresh = useCompressStore((s) => s.refreshStaleWsBlocks);
  const setCompleting = useThreadsStore((s) => s.setCompleting);
  const threadsByWorkspace = useThreadsStore((s) => s.threadsByWorkspace);
  const threads = useMemo(
    () => new Map(Object.values(threadsByWorkspace).flat().map((th) => [th.id, th] as const)),
    [threadsByWorkspace],
  );
  const roads = useRoads();
  const enabled = roads.cli || roads.api;
  const staleRoute = useSettingsStore((s) => s.staleRoute);
  const timeoutSecs = useSettingsStore((s) =>
    routeFor(staleRoute, roads) === 'cli' ? s.aiEngineTimeoutSecs : s.apiTimeoutSecs,
  );
  // P9V-4（第 198 条）：每月自动查一次，管的是整个工作区。
  const auto = useCompressStore((s) => s.staleAuto[workspaceId]);
  const setAuto = useCompressStore((s) => s.setStaleAuto);
  const road = routeFor(staleRoute, roads);
  const vendor = useSettingsStore((s) => resolveVendor(s.apiVendor, s.apiBaseUrl));
  const engineStatus = useEngineStore((s) => s.status);
  const engineName = engineStatus?.selected ? ENGINE_LABEL[engineStatus.selected] : 'Claude Code / Codex';
  const nextAt = auto ? staleAutoNextAt(auto) : null;

  // 结果是存盘的（第 202 条）—— 读回来的那一份没有块的样子，要的时候从库里现读。
  useEffect(() => {
    if (session && !live) void refresh(workspaceId);
  }, [session, live, refresh, workspaceId]);

  const [elapsed, setElapsed] = useState(0);
  const startedAt = useRef(0);
  useEffect(() => {
    if (!running) return;
    startedAt.current = Date.now();
    setElapsed(0);
    const id = setInterval(() => setElapsed(Math.round((Date.now() - startedAt.current) / 1000)), 500);
    return () => clearInterval(id);
  }, [running]);

  const wsTitle = plan?.workspace.title ?? '';
  const name = (threadId: string): string =>
    threads.get(threadId)?.title ??
    session?.projects.find((p) => p.threadId === threadId)?.title ??
    t('（已删除的项目）');
  const label = (r: WsBlockRef): string => t('〈{name}〉#{n}', { name: name(r.threadId), n: r.seq });
  const isDone = (threadId: string): boolean => threads.get(threadId)?.status === 'done';

  const found = session ? session.blocks.length + session.projectItems.length + wsRepoKeys(session.repo).length : 0;
  const left = wsStaleLeft(session, isDone);
  const cost = session?.outcome?.ok ? estimateCost(session.outcome) : null;
  const scanned = !!session?.outcome;
  const cleanRun = scanned && found === 0 && session!.dropped.length === 0 && (session!.repo?.dropped.length ?? 0) === 0;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex flex-none items-center justify-between gap-3 border-b border-line px-5 py-2">
        <div className="min-w-0 text-[11px] text-muted">
          {folder
            ? t('把整个〈{ws}〉和它关联的文件夹（{folder}）放在一起检查：哪些旧块被后来的块或仓库内容推翻了、哪些项目看起来已经完成、哪些跟进的前提已经失效，以及各项目的摘要还对不对得上。在你点击确认前，资料库里的任何东西都不会被改动。', {
                ws: wsTitle,
                folder: folder.name,
              })
            : t('检查整个「{ws}」：看看哪些旧块已经被别的块整条替换（跨项目也算），以及哪些项目看起来已经完成。只要你不点按钮，资料库里的任何东西都不会改动。', {
                ws: wsTitle,
              })}
        </div>
      </header>

      {session?.outcome?.ok && (
        <div className="flex flex-none flex-wrap items-center gap-x-5 gap-y-1 border-b border-line px-5 py-2 text-[11px]">
          <Stat label={t('已发送')} value={t('{n} 个项目', { n: session.projects.length })} />
          <Stat label={t('已找到')} value={t('{n} 条', { n: found })} />
          {found > 0 && <Stat label={t('待决定')} value={t('{n} 条', { n: left })} />}
          <Stat label={t('耗时')} value={`${Math.round(session.outcome.ms / 1000)}s`} />
          {/* DISCOVERED-20261112-5：本机 CLI 不按次计费，那一格不写。 */}
          {!session.outcome.viaCli && (
            <Stat
              label={t('费用')}
              value={cost ? `${cost.cacheUnknown ? '≤ ' : ''}${formatYuan(cost.yuan, lang)}` : '—'}
            />
          )}
          {session.auto && (
            <span className="text-muted">{t('每月自动检查（{d}）', { d: monthDay(session.startedAt) })}</span>
          )}
        </div>
      )}

      {(error || (session?.outcome && !session.outcome.ok)) && (
        <div className="flex-none border-b border-line px-5 py-3 text-xs" style={{ color: 'var(--urgent)' }}>
          <div>
            {error ?? t(FAILURE_SENTENCE[session?.outcome?.kind ?? 'http'] ?? FAILURE_SENTENCE.http)}
          </div>
          {session?.outcome?.message && (
            <pre className="mt-1.5 max-h-24 overflow-auto whitespace-pre-wrap break-words rounded bg-paper-2 px-2 py-1.5 font-mono text-[10.5px] leading-relaxed text-ink-2">
              {session.outcome.message}
            </pre>
          )}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
        {session && found > 0 ? (
          <>
            {session.already > 0 && (
              <div className="mb-2 text-[11px] text-muted">
                {t('还有 {n} 处已经处理过了——你的资料库里已经有记录，所以这里不再重复询问。', { n: session.already })}
              </div>
            )}
            {session.blocks.length > 0 && (
              <section className="mb-4">
                <h3 className="mb-1.5 text-[11px] font-medium text-ink-2">
                  {t('已替换的块（{n}）', { n: session.blocks.length })}
                </h3>
                <ul className="space-y-2">
                  {session.blocks.map((p, i) => {
                    const done = session.decided[`b${i}`];
                    const same = p.stale.threadId === p.by.threadId;
                    const oldL = label(p.stale);
                    const byL = label(p.by);
                    const correctedNote =
                      live && alreadyCorrects(live[p.stale.blockId], live[p.by.blockId])
                        ? t('资料库里已经记录了 {by} 更正 {old}。再次点击「更正一处」只会重写引文；如果想让打包时不再带上 {old}，请点击「整条替换」。', {
                            by: byL,
                            old: oldL,
                          })
                        : null;
                    return (
                      <li
                        key={`b${i}`}
                        className={`rounded-md border border-line bg-paper px-3 py-2 text-[11px] ${done ? 'opacity-50' : ''}`}
                      >
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                          <span className="font-mono text-muted">
                            {oldL} → {same ? `#${p.by.seq}` : byL}
                          </span>
                          <span className="min-w-0 flex-1 text-ink-2">{p.why}</span>
                          {p.retyped && <span className="flex-none text-muted/70">{t('（引文里的标点符号重新输入过）')}</span>}
                        </div>
                        <div className="mt-1.5 space-y-1 text-ink-2">
                          <div>
                            <span className="text-muted">{t('在较旧的 {b} 中：', { b: oldL })}</span>{q(p.quoteStale)}
                          </div>
                          <div>
                            <span className="text-muted">{t('在较新的 {b} 中：', { b: byL })}</span>{q(p.quoteNew)}
                          </div>
                        </div>
                        {!done && correctedNote && <div className="mt-1.5 text-muted">{correctedNote}</div>}
                        {done ? (
                          <div className="mt-1.5 text-muted">
                            {done === 'merge'
                              ? t('已更正一处：两个块都会保留，且 {by} 上会附带一条说明，注明它更正了 {old}。', { by: byL, old: oldL })
                              : done === 'retire'
                                ? t('已替换：之后打包只带 {by}，不再包含 {old}。', { by: byL, old: oldL })
                                : t('已保持原样。')}
                          </div>
                        ) : (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <Choice
                              label={t('更正一处')}
                              hint={
                                correctedNote ??
                                t('两个块都会保留，只是在 {by} 上加一条说明，注明它更正了 {old}。打包时依然两个都带，所以内容不会变短。', {
                                  by: byL,
                                  old: oldL,
                                })
                              }
                              onClick={() => void decide(workspaceId, `b${i}`, 'merge')}
                            />
                            <Choice
                              label={t('整条替换')}
                              hint={
                                p.grows
                                  ? t('从现在起，打包时只带 {by}，不再包含 {old}（它不会删掉——依然留在原项目中，也照样能搜到）。⚠️ {old} 本身很短：把它排除掉反而会让打包结果略微变长，因为用来占位的「已替换」说明行比这个块本身还要长。', {
                                      by: byL,
                                      old: oldL,
                                    })
                                  : t('从现在起，打包时只带 {by}，不再包含 {old}（它不会删掉——依然留在原项目中，也照样能搜到）。', {
                                      by: byL,
                                      old: oldL,
                                    })
                              }
                              onClick={() => void decide(workspaceId, `b${i}`, 'retire')}
                            />
                            <Choice
                              label={t('保持原样')}
                              hint={t('两个块都保持原样，资料库里不会有任何改动，这一行会划掉。')}
                              onClick={() => void decide(workspaceId, `b${i}`, 'keep')}
                            />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            {session.projectItems.length > 0 && (
              <section>
                <h3 className="mb-1.5 text-[11px] font-medium text-ink-2">
                  {t('可能已完成的项目（{n}）', { n: session.projectItems.length })}
                </h3>
                <ul className="space-y-2">
                  {session.projectItems.map((p, i) => {
                    const gone = !threads.has(p.threadId);
                    const finished = isDone(p.threadId);
                    const kept = session.decided[`p${i}`] === 'keep';
                    return (
                      <li
                        key={`p${i}`}
                        className={`rounded-md border border-line bg-paper px-3 py-2 text-[11px] ${finished || kept || gone ? 'opacity-50' : ''}`}
                      >
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                          <span className="font-medium text-ink">
                            {t('「{name}」看起来已经完成', { name: name(p.threadId) })}
                          </span>
                          <span className="min-w-0 flex-1 text-ink-2">{p.why}</span>
                          {p.retyped && <span className="flex-none text-muted/70">{t('（引文里的标点符号重新输入过）')}</span>}
                        </div>
                        <div className="mt-1.5 space-y-1 text-ink-2">
                          <div>
                            <span className="text-muted">{t('项目原文写道：')}</span>{q(p.quoteOld)}
                          </div>
                          <div>
                            <span className="text-muted">{t('在 {b} 中：', { b: label(p.by) })}</span>{q(p.quoteNew)}
                          </div>
                        </div>
                        {gone ? (
                          <div className="mt-1.5 text-muted">{t('那个项目已不存在。')}</div>
                        ) : finished ? (
                          <div className="mt-1.5 text-muted">{t('已标为完成。')}</div>
                        ) : kept ? (
                          <div className="mt-1.5 text-muted">{t('已保持原样。')}</div>
                        ) : (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <Choice
                              label={t('标为完成')}
                              hint={t('会打开与项目顶部「完成」按钮相同的面板，你可以在里面顺手写一句结论。以后想继续做，重新打开就行；当工作区里的所有项目都完成后，整个工作区会自动移入归档。')}
                              onClick={() => setCompleting(p.threadId)}
                            />
                            <Choice
                              label={t('保持原样')}
                              hint={t('项目保持原样，这一行会划掉。')}
                              onClick={() => void decide(workspaceId, `p${i}`, 'keep')}
                            />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            {session.repo && (
              <WsRepoSection
                repo={session.repo}
                decided={session.decided}
                name={name}
                label={label}
                onDecide={(key, action) => void decide(workspaceId, key, action)}
              />
            )}
            <WsDroppedNote t={t} dropped={session.dropped} />
          </>
        ) : (
          <div className="flex min-h-full items-center justify-center px-6 py-4 text-center text-[12px] leading-relaxed text-muted">
            {running ? (
              <div className="space-y-1">
                <div className="text-ink-2">{t('正在检查…')}</div>
                <div>{t('已等待 {n} 秒（超过 {max} 秒会放弃）', { n: elapsed, max: timeoutSecs })}</div>
              </div>
            ) : session?.tooBig ? (
              <div className="max-w-md space-y-1">
                <div className="text-ink-2">
                  {t('这个工作区大约有 {a} 万字——超过了单次检查 {b} 万字的上限——所以这次没有发送。', {
                    a: tenThousands(session.tooBig.chars),
                    b: tenThousands(session.tooBig.cap),
                    ac: session.tooBig.chars.toLocaleString('en'),
                    bc: session.tooBig.cap.toLocaleString('en'),
                  })}
                </div>
                <div>{t('你可以先只检查当前项目，或者把已经完成的项目先标为完成。')}</div>
                {session.auto && <div>{t('每月自动检查（{d}）', { d: monthDay(session.startedAt) })}</div>}
              </div>
            ) : cleanRun ? (
              <div className="space-y-1">
                <div className="text-ink-2">
                  {t('检查完成——这个工作区里没有被整条替换的块，也没有看起来已完成的项目。')}
                </div>
                {session!.already > 0 && (
                  <div>
                    {t('还有 {n} 处已经处理过了——你的资料库里已经有记录，所以这里不再重复询问。', { n: session!.already })}
                  </div>
                )}
                <div>{t('资料库里的内容没有任何改动。')}</div>
              </div>
            ) : scanned ? (
              <div className="space-y-2">
                <div className="text-ink-2">{t('检查完成——没有返回任何可以展示的结果。')}</div>
                <WsDroppedNote t={t} dropped={session!.dropped} />
              </div>
            ) : (
              <div className="max-w-md space-y-1">
                <div>{t('点右下角的按钮开始。')}</div>
                <div>
                  {t('这会把当前工作区里 {n} 个未完成的项目一起发给 AI，让它判断两件事：有没有哪个旧块已经被别的块整条替换（跨项目也算），以及有没有哪个项目看起来已经完成。这一步会产生费用。', {
                    n: plan?.threads.length ?? 0,
                  })}
                </div>
                {folder && (
                  <div>
                    {t('这个工作区关联了一个文件夹（{folder}）：仓库的当前状态（现状文件、提交记录，以及上次检查以来的改动）会一并送检，每个项目未关闭的跟进和摘要也都会一起检查。', {
                      folder: folder.name,
                    })}
                  </div>
                )}
                {(plan?.skippedPrivate ?? 0) > 0 && (
                  <div>{t('有 {n} 个私密项目未发送。', { n: plan!.skippedPrivate })}</div>
                )}
                <div>{t('AI 给出的每一条判断都必须和你的块一字不差地对上；对不上的，Spool 绝不会动你的资料库。')}</div>
              </div>
            )}
          </div>
        )}
      </div>

      {enabled && (
        <div className="flex flex-none items-start justify-between gap-3 border-t border-line px-5 py-2">
          <div className="min-w-0">
            <div className="text-[12px] text-ink-2">{t('每月检查一次整个「{ws}」', { ws: wsTitle })}</div>
            <p className="mt-0.5 text-[10px] leading-relaxed text-muted">
              {road === 'api'
                ? t('使用 {vendor} API（按长度计费）。仅在 Spool 打开时运行；检查结果会显示在这个页面，并在标签页上显示数量，不会进入「待确认」。', {
                    vendor: vendorName(vendor, t),
                  })
                : t('使用这台 Mac 上的 {engine}。仅在 Spool 打开时运行；检查结果会显示在这个页面，并在标签页上显示数量，不会进入「待确认」。', {
                    engine: engineName,
                  })}
              {auto?.on &&
                ` ${
                  nextAt !== null && nextAt > Date.now()
                    ? t('下次大约在 {d}。', { d: monthDay(nextAt) })
                    : t('下次检查在 10 分钟内开始。')
                }`}
            </p>
          </div>
          <Toggle checked={auto?.on === true} onChange={(on) => setAuto(workspaceId, on)} />
        </div>
      )}

      <footer className="flex flex-none flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-line bg-paper-2/40 px-5 py-3 text-xs">
        {/* DISCOVERED-20261112-15: no control breaks inside itself; when the note and the controls do not fit side by side, the controls take their own row on the right (CompressBoard footer, same rule). */}
        <span className="min-w-[16rem] flex-1 basis-[20rem] text-muted">{t('这个页面只会建立块之间的关联或把项目标为完成，绝不会改动任何块的正文。')}</span>
        {enabled && (
          <span className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-3 whitespace-nowrap">
            <RoadPicker setting="staleRoute" disabled={running || busy} />
            <button
              type="button"
              disabled={busy && !running}
              onClick={() => (running ? void cancel() : void scan(workspaceId, { repoFrom: fromThreadId }))}
              className="flex items-center gap-1.5 rounded-md border border-line-strong bg-paper px-3 py-1.5 text-ink transition-colors enabled:hover:border-accent enabled:hover:text-accent disabled:opacity-50"
            >
              {running ? <Loader2 size={12} className="animate-spin" /> : <ScanSearch size={12} />}
              <span>
                {running ? t('停止（{n} 秒）', { n: elapsed }) : scanned || session?.tooBig ? t('重新检查') : t('检查')}
              </span>
            </button>
          </span>
        )}
      </footer>
    </div>
  );
}

/** 「10月24日」/「Oct 24」—— 和右栏「上次查」「下次大约」同一种写法。 */
const monthDay = (ms: number): string =>
  new Date(ms).toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric' });

/** 没过闸的那几条 —— 和「只查这个项目」那一页同一个理由（Ocean 08-23「不允许」Spool 知道而不告诉他）。 */
function WsDroppedNote({ t, dropped }: { t: T; dropped: WsDroppedItem[] }) {
  if (dropped.length === 0) return null;
  return (
    <div className="mt-3 rounded-md border border-line bg-paper-2/40 px-3 py-2 text-left text-[11px]">
      <div className="flex items-start gap-1.5 text-ink-2">
        <AlertTriangle size={12} className="mt-0.5 flex-none" />
        <div>
          {t('AI 还提到了另外 {n} 处，但引用的原文和你的块对不上，所以 Spool 没有采纳。这是 AI 记串了——你的项目本身没有任何问题。下面是它的原话，你可以自己判断：', {
            n: dropped.length,
          })}
        </div>
      </div>
      <ul className="mt-1.5 space-y-1.5 pl-5 text-muted">
        {dropped.map((d, i) => (
          <li key={i}>
            <div>{wsDroppedSentence(t, d)}</div>
            {d.why && <div className="text-muted/70">{t('它的理由：{s}', { s: d.why })}</div>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** ⚠️ 按 Rust 给的 `reason` 挑话，⛔ 不在这儿另判一遍。 */
export function wsDroppedSentence(t: T, d: WsDroppedItem): string {
  const old = d.old
    ? d.old.seq === null
      ? t('〈{name}〉', { name: d.old.title })
      : t('〈{name}〉#{n}', { name: d.old.title, n: d.old.seq })
    : d.oldLabel || '?';
  const by = d.by ? t('〈{name}〉#{n}', { name: d.by.title, n: d.by.seq }) : d.byLabel || '?';
  switch (d.reason) {
    case 'no_ref':
      return t('它写了「{a}」和「{b}」，但这不是 Spool 发送时用的编号格式，没法判断它指的是哪几个块。', {
        a: d.oldLabel || '?',
        b: d.byLabel || '?',
      });
    case 'no_project':
      return t('「{a}」或「{b}」里有一个项目这次并没有发送。', { a: d.oldLabel || '?', b: d.byLabel || '?' });
    case 'no_block':
      return t('它提到了 {old} 和 {by}，但那个项目里并没有这个编号。', { old, by });
    case 'same_block':
      return t('它说 {by} 替换了它自己。', { by });
    case 'quote_old':
      return d.kind === 'project'
        ? t('它说 {old} 里包含「{s}」——但那个项目里根本没有这句话。', { old, s: d.quoteOld })
        : t('它说 {old} 里包含「{s}」——但那个块里根本没有这句话。', { old, s: d.quoteOld });
    case 'quote_new':
      return t('它说 {old} 里包含「{s}」——但那个块里根本没有这句话。', { old: by, s: d.quoteNew });
  }
}

