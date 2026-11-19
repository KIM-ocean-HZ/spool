import RepoCheckPanel from './RepoCheckPanel';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Loader2, ScanSearch } from 'lucide-react';
import { splitPackEntries } from '@/lib/ai/compressBlocks';
import { estimateCost, formatYuan, FAILURE_SENTENCE, type StaleDropped } from '@/lib/ai/compress';
import { alreadyCorrects } from '@/lib/blocks/staleGuards';
import { useLanguage, useQuote, useT } from '@/lib/i18n';
import { retirementLineChars } from '@/lib/pack/assemble';
import { useBlocksStore } from '@/stores/blocksStore';
import { useCompressStore } from '@/stores/compressStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { routeFor, useRoads } from '@/lib/engine/roads';
import RoadPicker from '@/components/AiSetup/RoadPicker';
import type { StaleSession } from '@/stores/compressStore';
import { Choice, Stat } from './StaleParts';
import WorkspaceStale from './WorkspaceStale';
import { useStaleScope } from './useStaleScope';
import { useFolderStore } from '@/stores/folderStore';

// E3 · 「过期检测」（COMPRESS-UX-R2-2026-08-22 §7 / WORKPLAN §2.E3）。
//
// ⭐ **2026-08-23：它自己一个页签了**（Ocean「把两个功能拆出来」）。
// 原来它挤在「整理」页签的最上面，和压缩核对面抢高度 —— 而两件事本来就没关系：
// 一件是把话说短，一件是找出被后面的块取代的旧块。
//
// ⭐⭐ **同一天第二轮，他又指了三件，全在这个文件里**：
//   ① 「点击查旧块会把运行信息写在压缩里面，显示『压缩（在跑）』」
//      → 两件事共用一把「在跑」的锁，而界面只问了「在不在跑」。修在 store 的 `runningKind`。
//   ② 「如果查出来没问题也不会显示，只有一片空白」
//      → 查完什么都没找到**是一个结果，不是没有结果**。⛔ 一片空白等于让用户自己猜跑没跑。
//   ③ 「压缩和查旧块的 UI 排列应该是一致的」
//      → 这一页改成和 `CompressBoard` 同一个骨架：**顶上一句说明 · 中间一格结果 ·
//        右下角一个动作按钮**。⛔ 别再把动作按钮塞回顶部那一行。
//
// ⛔⛔ **这个面上不许出现「作废」两个字。** 这不是措辞洁癖，是实测结论：
// 60 次里 39 条提议，**35 条是「同一件事、旧块还剩很多」** —— 问「要不要作废」，
// 用户点头就会让一个**内容仍然有效**的块退出以后每一份 pack，而他不会发现。
//
// ⭐ 三个动作：**更正一处 / 整条取代 / 不动**。
// ⛔ 别改回「只退旧的」——「退」在这个界面上从来没有被解释过（U9，2026-08-23）。
// ⭐ S1（2026-08-24，Ocean 拍板）：「新的取代旧的」→「整条取代」，「什么都不动」→「不动」
// （他的话：字太多）。**屏幕上这件事只许有一个名字** —— 更正关系那个解绑按钮、
// 引用行上 `supersedes` 的动词，这次一起对齐到「整条取代」。
// ⚠️ 检测那句说明**本来**就写着「已经被后面的块整条取代了」—— 是按钮来对齐它，不是反过来。
//
// ⭐⭐ 2026-08-30（Ocean 拍板）：第一个按钮 **「合并」→「更正一处」**，就是上面那条
// 「只许有一个名字」的规矩自己没守住的那一处 —— `合并` 当时同时是**内容页多选**那个动作的名字，
// 而那一个走 `mergeBlocks`：**正文拼进最早那块、其余块删掉**（真的合成一块）。
// 这里点一下**两块都留着、正文一个字不动**，只写一条 `corrects` 关系。
// ⇒ 同一个词指两件相反的事，改掉。⛔ 内容页那个仍然叫「合并」，那才是名副其实的合并。
// ⚠️ 内部的 action 仍然叫 `'merge'`（`StaleAction`）—— ⛔ 没跟着改：那是库和 store 的词，
// 改它要动 store、决定表和一批测试，而 Ocean 拍的是**屏幕上的名字**。
//
// ⛔ **不做 confidence 过滤**（§2.E3 写死的）：实测最离谱那条自标 `high`。
export default function StaleReview({ threadId }: { threadId: string }) {
  const t = useT();
  const { scope, available, workspaceId, plan } = useStaleScope(threadId);
  const setScope = useCompressStore((s) => s.setStaleScope);
  // P16-7（第 286 条）：连着文件夹就和仓库一起查 —— 只查这个项目时是对照仓库那一页，整个工作区时 WorkspaceStale
  // 自己带上仓库；没连照旧。⛔ 顶上不再有单独一块「对照仓库」（11-10 它把下面挤没了，也让人做两遍）。
  const linked = useFolderStore((s) => s.views[threadId] != null);
  const loadFolder = useFolderStore((s) => s.load);
  useEffect(() => {
    void loadFolder(threadId);
  }, [threadId, loadFolder]);
  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* P9V-2（第 200 条）：同一个页签，两种范围 —— 默认整个工作区，「只查这个项目」照旧在。
          能查的项目不到两个（比如只有一个项目的子工作区）就不出这一行。 */}
      {available && (
        <div className="flex flex-none items-center gap-1 border-b border-line px-5 py-1.5 text-[11px]">
          <ScopeButton active={scope === 'workspace'} onClick={() => setScope(threadId, 'workspace')}>
            {t('整个「{ws}」（{n} 个项目）', { ws: plan?.workspace.title ?? '', n: plan?.threads.length ?? 0 })}
          </ScopeButton>
          <ScopeButton active={scope === 'project'} onClick={() => setScope(threadId, 'project')}>
            {t('仅当前项目')}
          </ScopeButton>
        </div>
      )}
      <div className="min-h-0 flex-1">
        {scope === 'workspace' && workspaceId ? (
          <WorkspaceStale workspaceId={workspaceId} plan={plan} fromThreadId={threadId} />
        ) : linked ? (
          <RepoCheckPanel threadId={threadId} />
        ) : (
          <ProjectStale threadId={threadId} />
        )}
      </div>
    </div>
  );
}

function ScopeButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded px-2 py-0.5 transition-colors ${
        active ? 'bg-paper-2 text-ink' : 'text-muted hover:text-ink'
      }`}
    >
      {children}
    </button>
  );
}

/** 只查这个项目 —— P9V 之前这个页签的全部。 */
function ProjectStale({ threadId }: { threadId: string }) {
  const t = useT();
  const q = useQuote();
  const lang = useLanguage();
  const session = useCompressStore((s) => s.stale[threadId] ?? null);
  // ⚠️ **要同时问「哪个项目」和「哪一件事」。** 只问前者，压缩一跑这一页就跟着转圈；
  // 只问后者，别的项目在跑的时候这一页也会转。
  // P9V-2：再加一问「哪一种范围」—— 查整个工作区的那一次不该让这一页也转圈。
  const running = useCompressStore(
    (s) => s.running && s.runningKind === 'stale' && s.runningKey === `p:${threadId}`,
  );
  const busy = useCompressStore((s) => s.running || s.batchRunning);
  const error = useCompressStore((s) => s.staleErrors[threadId] ?? null);
  const scan = useCompressStore((s) => s.runStaleScan);
  const cancel = useCompressStore((s) => s.cancel);
  const decide = useCompressStore((s) => s.decideStale);
  // P2 · B3：这个项目此刻的块，按 #n 找 —— 卡片要问「这一对是不是已经记着更正了」。
  const liveBlocks = useBlocksStore((s) => s.byThread[threadId]);
  const blockBySeq = useMemo(
    () => new Map((liveBlocks ?? []).flatMap((b) => (b.seq === null ? [] : [[b.seq, b] as const]))),
    [liveBlocks],
  );
  // P9U-1: either road; the time limit shown is the one of the road this run takes.
  const roads = useRoads();
  const enabled = roads.cli || roads.api;
  const staleRoute = useSettingsStore((s) => s.staleRoute);
  const timeoutSecs = useSettingsStore((s) =>
    routeFor(staleRoute, roads) === 'cli' ? s.aiEngineTimeoutSecs : s.apiTimeoutSecs,
  );

  // 和压缩那一页一样的秒表 —— 「它还在干活」需要一个看得见的证据。
  const [elapsed, setElapsed] = useState(0);
  const startedAt = useRef(0);
  useEffect(() => {
    if (!running) return;
    startedAt.current = Date.now();
    setElapsed(0);
    const id = setInterval(() => setElapsed(Math.round((Date.now() - startedAt.current) / 1000)), 500);
    return () => clearInterval(id);
  }, [running]);

  // 引擎没开：查一遍要花钱，这一页只剩之前扫出来、还没点完的那几条（开着的时候扫的）。
  // ⛔ P7-5：AI 提的不在这里了（在待审里，Ocean 2026-10-07「过期检测只适用于用户自主检测」）。
  if (!enabled && (session?.proposals.length ?? 0) === 0) return null;

  const left = session
    ? session.proposals.filter((_, i) => session.decided[i] === undefined).length
    : 0;
  const cost = session?.outcome?.ok ? estimateCost(session.outcome) : null;
  // 「跑完了，什么都没找到」—— ⚠️ 这是一个结果，要占中间那一格，⛔ 不是一片空白。
  // ⛔ 判据是 `outcome`，**不是「有没有 session」** —— 停下的那一次不落 outcome，
  // 照旧写法会对着一个没查完的项目说「查完了，没有旧块被取代」。
  const scanned = !!session?.outcome;
  const cleanRun =
    scanned && session!.proposals.length === 0 && session!.dropped.length === 0;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* ① 顶上一句说明 —— 和压缩那一页同一个位置、同一个字号。 */}
      <header className="flex flex-none items-center justify-between gap-3 border-b border-line px-5 py-2">
        <div className="min-w-0 text-[11px] text-muted">
          {t('检查这里有没有哪个旧块已经被后面的新块整条替换了。在你点下面三个按钮里的任意一个之前，资料库里的内容不会有任何改动。')}
        </div>
      </header>

      {/* ② 跑完之后那一行数 —— 和压缩那一页的四个格子同一个样式、同一个位置。
          ⛔ D0 仍然管着这里：token、缓存命中一个都不许回来；「花费」是接口回报的**真实**
          用量算的，不是估算（估算那一条被红线禁掉的是「跑之前预测多少钱」）。 */}
      {session?.outcome?.ok && (
        <div className="flex flex-none flex-wrap items-center gap-x-5 gap-y-1 border-b border-line px-5 py-2 text-[11px]">
          <Stat label={t('已找到')} value={t('{n} 条', { n: session.proposals.length })} />
          {session.proposals.length > 0 && (
            <Stat label={t('待决定')} value={t('{n} 条', { n: left })} />
          )}
          <Stat label={t('耗时')} value={`${Math.round(session.outcome.ms / 1000)}s`} />
          {/* DISCOVERED-20261112-5：本机 CLI 不按次计费，那一格不写。 */}
          {!session.outcome.viaCli && (
            <Stat
              label={t('费用')}
              value={cost ? `${cost.cacheUnknown ? '≤ ' : ''}${formatYuan(cost.yuan, lang)}` : '—'}
            />
          )}
        </div>
      )}

      {/* 失败：⛔ 和压缩那一页一样，每一类各说各的话，绝不塌成「失败了」。
          ⚠️ 这一段以前根本不存在 —— 查一遍失败之后屏幕上什么都不会变，
          而错误被写进了**压缩那一页**的错误位。 */}
      {(error || (session?.outcome && !session.outcome.ok)) && (
        <div className="flex-none border-b border-line px-5 py-3 text-xs" style={{ color: 'var(--urgent)' }}>
          <div>
            {error ??
              t(FAILURE_SENTENCE[session?.outcome?.kind ?? 'http'] ?? FAILURE_SENTENCE.http)}
          </div>
          {session?.outcome?.message && (
            <pre className="mt-1.5 max-h-24 overflow-auto whitespace-pre-wrap break-words rounded bg-paper-2 px-2 py-1.5 font-mono text-[10.5px] leading-relaxed text-ink-2">
              {session.outcome.message}
            </pre>
          )}
        </div>
      )}

      {/* ③ 中间那一格。⚠️ 三种状态都得**说话**：还没查 / 正在查 / 查完了没找到。 */}
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
        {session && session.proposals.length > 0 ? (
          <>
            {/* ⭐ T2：库里已经有这条关系、于是没拿出来问的，也要说出来。 */}
            {session.already > 0 && (
              <div className="mb-2 text-[11px] text-muted">
                {t('还有 {n} 处已经处理过了——你的资料库里已经有记录，所以这里不再重复询问。', { n: session.already })}
              </div>
            )}
            <ul className="space-y-2">
              {session.proposals.map((p, i) => {
                const done = session.decided[i];
                // ⭐ P2 · B3（DISCOVERED-20260829-14）：库里已经是 `corrects` 的这一对，「更正一处」
                // 几乎是空操作 —— 说出来，⛔ 不藏按钮（原文：这是措辞问题，不是要不要显示的问题）。
                const correctedNote = alreadyCorrects(blockBySeq.get(p.staleSeq), blockBySeq.get(p.bySeq))
                  ? t('资料库里已经记录了 #{n} 更正 #{m}。再点一次「更正一处」只会重写引文；如果想在打包时排除 #{m}，请点「整条替换」。', {
                      n: p.bySeq,
                      m: p.staleSeq,
                    })
                  : null;
                return (
                  <li
                    key={`${p.staleSeq}-${p.bySeq}-${i}`}
                    className={`rounded-md border border-line bg-paper px-3 py-2 text-[11px] ${
                      done ? 'opacity-50' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <span className="font-mono text-muted">
                        #{p.staleSeq} → #{p.bySeq}
                      </span>
                      <span className="min-w-0 flex-1 text-ink-2">{p.why}</span>
                      {/* ⚠️ 重打了标点要说出来：它确实破了「逐字」，只是没改内容。 */}
                      {p.retyped && (
                        <span className="flex-none text-muted/70">{t('（引文里的标点符号重新输入过）')}</span>
                      )}
                    </div>

                    {/* ⭐ 指到句子上，不报编号 —— 和压缩那一面同一条规矩。
                        ⚠️ 这两句都过了逐字闸，所以它们**确实**出现在那两块里。 */}
                    <div className="mt-1.5 space-y-1 text-ink-2">
                      <div>
                        <span className="text-muted">{t('在较旧的 #{n} 中：', { n: p.staleSeq })}</span>
                        {q(p.quoteStale)}
                      </div>
                      <div>
                        <span className="text-muted">{t('在较新的 #{n} 中：', { n: p.bySeq })}</span>
                        {q(p.quoteNew)}
                      </div>
                    </div>
                    {!done && correctedNote && <div className="mt-1.5 text-muted">{correctedNote}</div>}

                    {done ? (
                      <div className="mt-1.5 text-muted">
                        {done === 'merge'
                          ? t('已更正一处：两个块都保留，#{n} 现在多了一行说明：它更正了 #{m}。', {
                              n: p.bySeq,
                              m: p.staleSeq,
                            })
                          : done === 'retire'
                            ? t('已整条替换：现在打包结果里只保留 #{n}，不再带上 #{m}。', {
                                n: p.bySeq,
                                m: p.staleSeq,
                              })
                            : t('已保持原样。')}
                      </div>
                    ) : (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <Choice
                          label={t('更正一处')}
                          hint={
                            correctedNote ??
                            t('两个块都会保留。#{n} 只会多一行说明：它更正了 #{m}。打包结果里依然同时带着这两块，所以内容不会变短。', {
                              n: p.bySeq,
                              m: p.staleSeq,
                            })
                          }
                          onClick={() => void decide(threadId, i, 'merge')}
                        />
                        <Choice
                          label={t('整条替换')}
                          hint={
                            // ⭐ T6（2026-08-23 实测）：退掉一个**短**块，给 AI 看的内容反而更多 ——
                            // 「这一块不再有效」那两行是固定开销（实测净 +92 字符）。
                            // ⛔ 不写成建议（「不建议换」是替用户决定），写成事实。
                            retireGrowsPack(session, p.staleSeq)
                              ? t(
                                  '从今往后，打包结果里只保留 #{n}，不再带上 #{m}（并没有删除——它还留在项目里，照样能搜到）。⚠️ #{m} 本身很短：把它排除掉反而会让打包结果变长一点，因为用来占位的那行「已替换」说明比这个块本身还要长。',
                                  { n: p.bySeq, m: p.staleSeq },
                                )
                              : t('从今往后，打包结果里只保留 #{n}，不再带上 #{m}（并没有删除——它还留在项目里，照样能搜到）。', {
                                  n: p.bySeq,
                                  m: p.staleSeq,
                                })
                          }
                          onClick={() => void decide(threadId, i, 'retire')}
                        />
                        <Choice
                          label={t('保持原样')}
                          hint={t('两个块都保持原样，资料库里不会有任何改动，这一行会划掉。')}
                          onClick={() => void decide(threadId, i, 'keep')}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            {/* ⭐⭐ 没过闸的那几条也要给他看（Ocean:「不允许」Spool 知道而不告诉他）。 */}
            <DroppedNote session={session} />
          </>
        ) : (
          <div className="flex min-h-full items-center justify-center px-6 py-4 text-center text-[12px] leading-relaxed text-muted">
            {running ? (
              <div className="space-y-1">
                <div className="text-ink-2">{t('正在检查…')}</div>
                <div>{t('已等待 {n} 秒（超过 {max} 秒会放弃）', { n: elapsed, max: timeoutSecs })}</div>
              </div>
            ) : cleanRun ? (
              // ⭐ Ocean 第 2 条：**查完没找到是一个结果**，它得占住这一格，⛔ 不是一片空白。
              <div className="space-y-1">
                <div className="text-ink-2">{t('检查完成——这里没有哪个块被后面的新块整条替换。')}</div>
                {session!.already > 0 && (
                  <div>
                    {t('还有 {n} 处已经处理过了——你的资料库里已经有记录，所以这里不再重复询问。', {
                      n: session!.already,
                    })}
                  </div>
                )}
                <div>{t('资料库里的内容没有任何改动。')}</div>
              </div>
            ) : scanned ? (
              // 提议全被闸挡下了：一条都没剩，但**确实有东西可说**。
              <div className="space-y-2">
                <div className="text-ink-2">{t('检查完成——没有返回任何可以展示的结果。')}</div>
                <DroppedNote session={session!} />
              </div>
            ) : (
              <div className="space-y-1">
                <div>{t('点右下角的按钮开始。')}</div>
                <div>{t('它会把这个项目的上下文发给 AI 一次，让 AI 判断有没有哪个块已经被后面的新块整条替换了。这一步会产生费用。')}</div>
                <div>{t('AI 给出的每一条判断都必须和你的块一字不差地对上；对不上的，Spool 绝不会动你的资料库。')}</div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ④ 右下角一个动作按钮 —— 和压缩那一页同一个位置。 */}
      <footer className="flex flex-none flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-line bg-paper-2/40 px-5 py-3 text-xs">
        {/* DISCOVERED-20261112-15: no control breaks inside itself; when the note and the controls do not fit side by side, the controls take their own row on the right (CompressBoard footer, same rule). */}
        <span className="min-w-[16rem] flex-1 basis-[20rem] text-muted">
          {t('这个页面只会把块关联起来——绝不会改动任何一个块的正文。')}
        </span>
        {/* ⛔ 2026-08-23（Ocean:「过期检测跑起来无法取消」）：这一页原来**没有停下**。
            ⚠️ 它和压缩共用同一条 sidecar 的路，`cancel()` 本来就管得住它 ——
            少的只是这个按钮。⭐ 一个按钮两种身份，和压缩那一页逐字一样的写法。
            ⚠️ 引擎没开就不出这个按钮 —— 它要花钱。 */}
        {enabled && (
        <span className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-3 whitespace-nowrap">
        {/* P9U-2（第 187 条）：这一次用哪条路。两条都连上才是开关。 */}
        <RoadPicker setting="staleRoute" disabled={running || busy} />
        <button
          type="button"
          disabled={busy && !running}
          onClick={() => (running ? void cancel() : void scan(threadId))}
          className="flex items-center gap-1.5 rounded-md border border-line-strong bg-paper px-3 py-1.5 text-ink transition-colors enabled:hover:border-accent enabled:hover:text-accent disabled:opacity-50"
        >
          {running ? <Loader2 size={12} className="animate-spin" /> : <ScanSearch size={12} />}
          <span>
            {running ? t('停止（{n} 秒）', { n: elapsed }) : scanned ? t('重新检查') : t('检查')}
          </span>
        </button>
        </span>
        )}
      </footer>
    </div>
  );
}

/** ⭐⭐ 2026-08-23（Ocean）：**没过闸的那几条也要摆出来。**
 *
 *  他的原话：「这个回复看不懂，且提示不给我看，意思是我的项目有问题，但是 spool
 *  不告诉我，**不允许这样的情况发生**。」
 *
 *  ⚠️ 两件事必须同时说清，⛔ 少一件都会被读成上面那句：
 *    ① **不是他的项目有问题**，是 AI 自己说错了；
 *    ② 这几条**没有按钮**，因为 Spool 核不实的东西不能拿去改他的库。 */
function DroppedNote({ session }: { session: StaleSession }) {
  const t = useT();
  if (session.dropped.length === 0) return null;
  return (
    <div className="mt-3 rounded-md border border-line bg-paper-2/40 px-3 py-2 text-left text-[11px]">
      <div className="flex items-start gap-1.5 text-ink-2">
        <AlertTriangle size={12} className="mt-0.5 flex-none" />
        <div>
          {t('AI 还提到了另外 {n} 处，但引用的原文和你的块对不上，所以 Spool 没有采纳。这是 AI 记串了——你的项目本身没有任何问题。下面是它的原话，你可以自己判断：', {
            n: session.dropped.length,
          })}
        </div>
      </div>
      <ul className="mt-1.5 space-y-1.5 pl-5 text-muted">
        {session.dropped.map((d, i) => (
          <li key={i}>
            <div>{droppedSentence(t, d)}</div>
            {d.why && <div className="text-muted/70">{t('它的理由：{s}', { s: d.why })}</div>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 这一条为什么没过闸，用大白话说一遍。⚠️ 按 Rust 那侧给的 `reason` 挑话，
 *  ⛔ 不在这儿另判一遍 —— 界面上放行的和闸放行的必须是同一批。 */
function droppedSentence(
  t: (key: string, vars?: Record<string, string | number>) => string,
  d: StaleDropped,
): string {
  switch (d.reason) {
    case 'no_seq':
      return t('它没说具体指的是哪两个块。');
    case 'no_block':
      return t('它提到了 #{m} 和 #{n} 这两个块，但这个项目里根本没有这个编号。', {
        m: d.staleSeq ?? '?',
        n: d.bySeq ?? '?',
      });
    case 'same_block':
      return t('它说 #{n} 这个块替换了它自己。', { n: d.bySeq ?? '?' });
    case 'quote_stale':
      return t('它说 #{n} 这个块里有这句话：「{s}」——但那个块里并没有这句话。', {
        n: d.staleSeq ?? '?',
        s: d.quoteStale,
      });
    case 'quote_new':
      return t('它说 #{n} 这个块里有这句话：「{s}」——但那个块里并没有这句话。', {
        n: d.bySeq ?? '?',
        s: d.quoteNew,
      });
  }
}

// ⭐ T6（2026-08-23 实测）：换掉这一块，给 AI 看的内容其实会**变多**吗。
//
// 拿掉一块，打包出来少了它那一整条，多了一行「这一块已经被取代」—— 而那一行是固定开销。
// 块比那一行还短的时候，「换掉」实际上让打包出来的内容变长（实测〈申请帮助〉`#6` 净 +92 字符）。
// ⛔ 不给建议（「不建议换」是替用户决定），只把这件事说出来。
//
// ⚠️ 「这一块现在有多长」按**当前这份 pack** 量（`session.source` 就是发出去的那一份），
// ⛔ 不拿 `content.length` 代替 —— 批注、出处行、关系行都跟着一起消失，它们也算数。
function retireGrowsPack(session: StaleSession, staleSeq: number): boolean {
  // P9V-3：从 stale.json 读回来的那一份没有 pack，用存盘那一刻量好的。
  if (!session.source) return session.grows?.includes(staleSeq) ?? false;
  const block = session.blocks.find((b) => b.seq === staleSeq);
  if (!block) return false;
  const entry = splitPackEntries(session.source).find((e) => e.seq === staleSeq);
  if (!entry) return false;
  return entry.raw.length <= retirementLineChars(block);
}
