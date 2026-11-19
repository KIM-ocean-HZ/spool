import { Loader2, ScanSearch } from 'lucide-react';
import { useQuote, useT } from '@/lib/i18n';
import { repoKeys, type RepoAction } from '@/lib/stale/repoCheck';
import RoadPicker from '@/components/AiSetup/RoadPicker';
import { useCompressStore } from '@/stores/compressStore';
import { useFolderStore } from '@/stores/folderStore';
import { Choice } from './StaleParts';
import { repoSourceName } from './WsRepoSection';

// P16-4 → P16-7（Ocean 11-10 #9「过期检测好像可以直接设计成有仓库就和仓库一起核对，没有仓库的就项目内部核对」；第 286 条）：
// 不再是过期检测页签顶上单独一块。项目连着文件夹时，「只查这个项目」就是这一页 —— 同一个请求既拿仓库比、也拿项目里
// 后来的块比（提示词在 mcp.rs `repo_check_system`）；没连照旧是 ProjectStale。整个工作区那一边见 WorkspaceStale。
// 页面骨架和这个页签其它两页一样：顶上一句说明 · 中间结果 · 右下角一个动作按钮。⛔ 按钮上不许出现「作废」两个字
// （08-23 / S1：「更正一处 / 整条取代 / 不动」）。每一条都是「点了才生效」，做的事在 lib/stale/repoCheck.ts。
// ⚠️ 闸挡掉的那几条整条摆出来（工程护栏「闸挡住的那几条必须整条带回来」）。

export default function RepoCheckPanel({ threadId }: { threadId: string }) {
  const t = useT();
  const q = useQuote();
  const folder = useFolderStore((s) => s.views[threadId] ?? null);
  const session = useCompressStore((s) => s.repoCheck[threadId] ?? null);
  const error = useCompressStore((s) => s.repoCheckErrors[threadId] ?? null);
  const running = useCompressStore((s) => s.running && s.runningKind === 'repo' && s.runningThreadId === threadId);
  const busy = useCompressStore((s) => s.running || s.batchRunning);
  const run = useCompressStore((s) => s.runRepoCheck);
  const cancel = useCompressStore((s) => s.cancel);
  const decide = useCompressStore((s) => s.decideRepoCheck);
  const reason: Record<string, string> = {
    no_block: t('它提到的那个块已经不在了'),
    quote_stale: t('它引用的内容不在旧块里'),
    no_source: t('仓库里没有这个文件'),
    quote_new: t('它引用的内容不在那个仓库文件里'),
    no_item: t('那一条不在跟进列表里'),
    user_summary: t('摘要是你自己写的，所以保持原样'),
    empty: t('未说明原因'),
  };
  // 新的一方是项目里另一块（`#15`）时照写块号，是仓库里的一份时写「仓库（那一份）」。
  const newSide = (from: string) => (/^#\s*\d+$/.test(from.trim()) ? from.trim() : t('仓库（{from}）', { from: repoSourceName(t, from) }));

  const scan = session?.scan ?? null;
  const decided = session?.decided ?? {};
  const pending = scan ? repoKeys(scan).filter((k) => !(k in decided)).length : 0;
  const done = (key: string, label: Record<string, string>) =>
    decided[key] ? <span className="text-[12px] text-muted">{label[decided[key]] ?? ''}</span> : null;
  const act = (key: string, action: RepoAction) => () => void decide(threadId, key, action);
  const item = 'rounded-md border border-line bg-paper px-3 py-2 text-[11px]';

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex-none border-b border-line px-5 py-2 text-[11px] text-muted">
        {t('把这个项目和它关联的文件夹（{folder}）放在一起检查：哪些旧块被后来的块或仓库内容推翻了、哪些跟进的前提已经失效，以及摘要还对不对得上。在你点击确认前，资料库里的任何东西都不会被改动。', {
          folder: folder?.name ?? '',
        })}
      </header>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 py-3 text-[13px]">
        {running && <p className="text-[12px] text-muted">{t('正在检查…')}</p>}
        {error && <p className="text-[12px]" style={{ color: 'var(--status-parked)' }}>{error}</p>}
        {scan && !scan.outcome.ok && !running && (
          <p className="text-[12px]" style={{ color: 'var(--status-parked)' }}>
            {t('未能运行：{msg}', { msg: scan.outcome.message ?? scan.outcome.kind ?? '' })}
          </p>
        )}
        {!scan && !running && !error && (
          <p className="text-[12px] text-muted">{t('点右下角的按钮开始。这一步会产生费用。')}</p>
        )}
        {scan?.outcome.ok && repoKeys(scan).length === 0 && (
          <p className="text-[12px] text-muted">{t('仓库与 Spool 内容一致——已记录为同步。')}</p>
        )}

        {scan?.blocks.map((b, i) => (
          <div key={`b${i}`} className={item}>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="font-mono text-muted">#{b.staleSeq}</span>
              <span className="min-w-0 flex-1 text-ink-2">{b.why}</span>
            </div>
            <div className="mt-1.5 space-y-1 text-ink-2">
              <div>
                <span className="text-muted">{t('在较旧的 {b} 中：', { b: `#${b.staleSeq}` })}</span>{q(b.quoteStale)}
              </div>
              <div>
                <span className="text-muted">{t('在 {b} 中：', { b: newSide(b.from) })}</span>{q(b.quoteNew)}
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {done(`b${i}`, { merge: t('已更正一处'), retire: t('已整条替换'), keep: t('已保持原样') }) ?? (
                <>
                  <Choice label={t('更正一处')} hint={t('新旧两块都会保留，只记录一条「新块更正了旧块」的说明。仓库里的这句话会先存成这个项目的一个块。')} onClick={act(`b${i}`, 'merge')} />
                  <Choice label={t('整条替换')} hint={t('之后打包时只带入新块，旧块不再纳入（不会被删掉，依然可以搜索到）。仓库里的这句话会先存成这个项目的一个块。')} onClick={act(`b${i}`, 'retire')} />
                  <Choice label={t('保持原样')} hint={t('这个块保持原样，资料库不做任何改动，此项会从列表中移除。')} onClick={act(`b${i}`, 'keep')} />
                </>
              )}
            </div>
          </div>
        ))}

        {scan?.followUps.map((f, i) => (
          <div key={`f${i}`} className={item}>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="font-medium text-ink">{t('这条跟进的前提已经失效：{line}', { line: f.line })}</span>
              <span className="min-w-0 flex-1 text-ink-2">{f.why}</span>
            </div>
            <div className="mt-1.5 text-ink-2">
              <span className="text-muted">{t('在 {b} 中：', { b: newSide(f.from) })}</span>{q(f.quoteNew)}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {done(`f${i}`, { close: t('已关掉'), keep: t('已保留') }) ?? (
                <>
                  <Choice label={t('关掉@followup')} hint={t('不再跟进这一条；关掉的条目会留在跟进编辑器里，点一下就能重新打开。')} onClick={act(`f${i}`, 'close')} />
                  <Choice label={t('保留')} hint={t('继续跟进这一条；此项会从列表中移除。')} onClick={act(`f${i}`, 'keep')} />
                </>
              )}
            </div>
          </div>
        ))}

        {scan?.summary && (
          <div className={item}>
            <div className="font-medium text-ink">{t('摘要可改为：{text}', { text: scan.summary.text })}</div>
            {scan.summary.why && <div className="mt-0.5 text-ink-2">{scan.summary.why}</div>}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {done('s', { apply: t('已替换'), keep: t('未替换') }) ?? (
                <>
                  <Choice label={t('用这一版')} hint={t('它依然算作 AI 写的摘要，之后 AI 还可以再改；你自己写的摘要，Spool 绝不会提议替换。')} onClick={act('s', 'apply')} />
                  <Choice label={t('不用了')} hint={t('摘要保持原样。')} onClick={act('s', 'keep')} />
                </>
              )}
            </div>
          </div>
        )}

        {scan && scan.dropped.length > 0 && (
          <details className="text-[12px] text-muted">
            <summary className="cursor-pointer">{t('另有 {n} 条因引用内容不匹配未显示', { n: scan.dropped.length })}</summary>
            <ul className="mt-1 space-y-1">
              {scan.dropped.map((d, i) => (
                <li key={i}>
                  {d.label ? `${d.label} · ` : ''}
                  {d.why}
                  {d.quote ? t('（{q}）', { q: q(d.quote) }) : ''} — {reason[d.reason] ?? d.reason}
                </li>
              ))}
            </ul>
          </details>
        )}
        {session?.synced && pending === 0 && repoKeys(session.scan).length > 0 && (
          <p className="text-[12px] text-muted">{t('已全部处理——已记录为同步。')}</p>
        )}
      </div>

      <footer className="flex flex-none items-center justify-end gap-3 border-t border-line bg-paper-2/40 px-5 py-3 text-xs">
        <RoadPicker setting="staleRoute" disabled={busy} />
        <button
          type="button"
          disabled={busy && !running}
          onClick={() => (running ? void cancel() : void run(threadId))}
          className="flex items-center gap-1.5 rounded-md border border-line-strong bg-paper px-3 py-1.5 text-ink transition-colors enabled:hover:border-accent enabled:hover:text-accent disabled:opacity-50"
        >
          {running ? <Loader2 size={12} className="animate-spin" /> : <ScanSearch size={12} />}
          <span>{running ? t('停止') : session ? t('重新检查') : t('检查')}</span>
        </button>
      </footer>
    </div>
  );
}
