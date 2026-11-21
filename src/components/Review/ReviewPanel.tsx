import { Check, FileText, FolderOpen, Globe, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import SeqBadge from '@/components/ThreadView/SeqBadge';
import { FollowUpTag } from '@/components/ThreadView/SourceBadge';
import { isFollowUpSource } from '@/lib/blocks/sourceIcon';
import { plainText } from '@/lib/blocks/contentRuns';
import { IMAGE_LINE_RE, imageLinesAsText } from '@/lib/blocks/imageLines';
import type { SupersedeChoice, SupersedeReviewItem } from '@/lib/blocks/supersedeReview';
import type { Block } from '@/lib/db/blocks';
import { useT } from '@/lib/i18n';
import type { FileAccessRequest } from '@/lib/db/fileAccess';
import {
  draftFromProposal,
  groupBlockCounts,
  separatedPairs,
  type SplitDraft,
  type SplitReviewItem,
} from '@/lib/split/projectSplit';
import type { FileProposal } from '@/lib/db/fileProposals';
import type { FolderProposal } from '@/lib/db/folderProposals';
import { folderError, inspectFolder, type FolderInspect } from '@/lib/folders/api';
import { ConnectDialog } from '@/components/RightRail/FolderDialogs';
import { toast } from '@/stores/toastStore';
import { passageSource, type ProposalBatch } from '@/lib/db/proposals';
import type { FollowUpProposal } from '@/lib/db/followUpItems';
import { useProposalsStore } from '@/stores/proposalsStore';
import { useThreadsStore } from '@/stores/threadsStore';

// DESIGN_MCP_WRITE_ROLE §4.3 — the review screen.
//
// One screen, and the two big buttons are the default: approve the batch or throw it out.
// Per-item checkboxes exist and are deliberately secondary. The reasoning is §4.3's: what
// the user is judging is "was this passage split up correctly", and a split that is wrong
// is usually wrong as a whole — picking three of eight costs more than telling the AI to
// try again. Building the per-item path as the primary one would also rebuild the exact
// thing §3.3 rejected: a per-block approval habit, which stops being a decision around the
// fiftieth click.
//
// No modal popped this open. §4.2 has the AI queueing a batch while the user may be
// asleep, and `capture-note-first`'s rule is that the main window never jumps to the
// front — so the way in is a quiet badge in the sidebar, and this appears only when the
// user asks for it.

const dayCount = (fromMs: number, toMs: number): number =>
  Math.max(0, Math.ceil((toMs - fromMs) / 86_400_000));

export default function ReviewPanel() {
  const t = useT();
  const open = useProposalsStore((s) => s.panelOpen);
  const batches = useProposalsStore((s) => s.batches);
  const fileRequests = useProposalsStore((s) => s.fileRequests);
  const followUpProposals = useProposalsStore((s) => s.followUpProposals);
  const fileProposals = useProposalsStore((s) => s.fileProposals);
  const supersedeProposals = useProposalsStore((s) => s.supersedeProposals);
  const splitProposals = useProposalsStore((s) => s.splitProposals);
  const folderProposals = useProposalsStore((s) => s.folderProposals);
  const expiredBatches = useProposalsStore((s) => s.expiredBatches);
  const busy = useProposalsStore((s) => s.busy);
  const close = useProposalsStore((s) => s.close);
  const approve = useProposalsStore((s) => s.approve);
  const reject = useProposalsStore((s) => s.reject);
  const approveFiles = useProposalsStore((s) => s.approveFiles);
  const rejectFiles = useProposalsStore((s) => s.rejectFiles);
  const approveFollowUp = useProposalsStore((s) => s.approveFollowUp);
  const dismissFollowUp = useProposalsStore((s) => s.dismissFollowUp);
  const approveFileProposal = useProposalsStore((s) => s.approveFileProposal);
  const rejectFileProposal = useProposalsStore((s) => s.rejectFileProposal);
  const decideSupersede = useProposalsStore((s) => s.decideSupersede);
  const approveSplit = useProposalsStore((s) => s.approveSplit);
  const rejectSplit = useProposalsStore((s) => s.rejectSplit);
  const folderLinked = useProposalsStore((s) => s.folderLinked);
  const approveFolderStateFiles = useProposalsStore((s) => s.approveFolderStateFiles);
  const rejectFolderProposal = useProposalsStore((s) => s.rejectFolderProposal);
  const clearExpired = useProposalsStore((s) => s.clearExpired);
  // Subscribe to the stored map, then flatten here. NOT useThreadsStore(selectAllThreadsFlat):
  // that selector builds a fresh array on every call, so zustand's useSyncExternalStore sees
  // a new snapshot each render and re-renders forever — React #185, which took the whole
  // window down on 2026-08-05 because this component is mounted at the app root and its hooks
  // run even while the screen is closed.
  const threadsByWs = useThreadsStore((s) => s.threadsByWorkspace);
  const threads = useMemo(() => Object.values(threadsByWs).flat(), [threadsByWs]);

  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, close]);

  if (!open) return null;

  // Titles, never ids — the naming rule the MCP surfaces follow holds inside the app too.
  const titleOf = (threadId: string): string =>
    threads.find((th) => th.id === threadId)?.title || t('（无标题）');

  const now = Date.now();

  return (
    <div
      className="fixed inset-0 z-50 flex justify-center bg-ink/30 px-8 pt-[10vh]"
      onClick={close}
    >
      <div
        className="flex max-h-[78vh] w-[560px] flex-col overflow-hidden rounded-lg border border-line-strong bg-paper"
        style={{ boxShadow: 'var(--shadow-toast)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-none items-center justify-between border-b border-line px-5 py-3">
          <div className="min-w-0">
            <h2 className="font-serif text-xl text-ink">{t('AI 提议的内容，等你确认')}</h2>
            <p className="mt-0.5 text-xs text-muted">
              {t('这些内容都还没进你的资料库。只有你点头同意才会存下来；点「不用了」就会直接丢弃，就像没发生过一样。')}
            </p>
          </div>
          <button
            onClick={close}
            className="flex-none rounded p-1 text-muted hover:bg-paper-2 hover:text-ink"
            aria-label={t('关闭')}
          >
            <X size={15} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
          {batches === null ? (
            <p className="py-8 text-center text-xs text-muted">{t('加载中…')}</p>
          ) : batches.length +
              (fileRequests?.length ?? 0) +
              (followUpProposals?.length ?? 0) +
              (fileProposals?.length ?? 0) +
              (supersedeProposals?.length ?? 0) +
              (splitProposals?.length ?? 0) +
              (folderProposals?.length ?? 0) ===
            0 ? (
            <p className="py-8 text-center text-xs text-muted">{t('目前没有待确认的内容。')}</p>
          ) : (
            <>
              {/* DESIGN_PROJECT_FILES §3.4 — first, because it is the only kind that grants a
                  standing permission rather than storing one thing once. */}
              {(fileRequests ?? []).map((r) => (
                <FileRequestCard
                  key={r.requestId}
                  request={r}
                  title={titleOf(r.threadId)}
                  daysLeft={dayCount(now, r.expiresAt)}
                  busy={busy}
                  onApprove={() => void approveFiles(r.requestId)}
                  onReject={() => void rejectFiles(r.requestId)}
                />
              ))}
              {/* P6-3 — next to the read requests: both are about a file, and approving one
                  also lets an AI read it. */}
              {(fileProposals ?? []).map((p) => (
                <FileProposalCard
                  key={p.id}
                  proposal={p}
                  title={titleOf(p.threadId)}
                  daysLeft={dayCount(now, p.expiresAt)}
                  busy={busy}
                  onApprove={() => void approveFileProposal(p.id)}
                  onReject={() => void rejectFileProposal(p.id)}
                />
              ))}
              {/* P15-2 — an AI's 「把工作区连到这个文件夹」, next to the files: it is the same kind of thing,
                  a place on the user's computer an AI wants Spool to look at. */}
              {(folderProposals ?? []).map((p) => (
                <FolderProposalCard
                  key={p.id}
                  proposal={p}
                  daysLeft={dayCount(now, p.expiresAt)}
                  busy={busy}
                  onLinked={() => folderLinked(p.id)}
                  onSwap={() => void approveFolderStateFiles(p.id)}
                  onReject={() => void rejectFolderProposal(p.id)}
                />
              ))}
              {/* P7-5 — an AI's 「更正 / 取代」 suggestion about two blocks already in the library. */}
              {(supersedeProposals ?? []).map((item) => (
                <SupersedeCard
                  key={item.proposal.id}
                  item={item}
                  titleOf={titleOf}
                  daysLeft={dayCount(now, item.proposal.expiresAt)}
                  busy={busy}
                  onDecide={(choice) => void decideSupersede(item.proposal.id, choice)}
                />
              ))}
              {/* P9G-3 — an AI's 「把这个项目拆成几个子项目」, regrouped here before anything moves. */}
              {(splitProposals ?? []).map((item) => (
                <SplitCard
                  key={item.proposal.id}
                  item={item}
                  daysLeft={dayCount(now, item.proposal.expiresAt)}
                  busy={busy}
                  onSplit={(draft) => void approveSplit(item.proposal.id, draft)}
                  onReject={() => void rejectSplit(item.proposal.id)}
                />
              ))}
              {(followUpProposals ?? []).map((p) => (
                <FollowUpLineCard
                  key={p.id}
                  proposal={p}
                  busy={busy}
                  onApprove={() => void approveFollowUp(p.id)}
                  onDismiss={() => void dismissFollowUp(p.id)}
                />
              ))}
              {batches.map((batch) => (
                <BatchCard
                  key={batch.id}
                  batch={batch}
                  titleOf={titleOf}
                  daysLeft={dayCount(now, batch.expiresAt)}
                  busy={busy}
                  onApprove={() => void approve(batch.id)}
                  onReject={() => void reject(batch.id)}
                  onApproveSome={(ids) => void approve(batch.id, ids)}
                />
              ))}
            </>
          )}

          {/* §4.2-3: an expired batch is void, not pending. It gets one line — enough to
              explain why the badge went down without the user doing anything, and no
              affordance that suggests it could still be approved. */}
          {expiredBatches > 0 && (
            <div className="mt-3 flex items-center justify-between gap-3 rounded-md border border-line bg-paper-2/40 px-3 py-2">
              <span className="text-xs text-muted">
                {t('有 {n} 批内容超过 7 天未确认，已自动失效。', { n: expiredBatches })}
              </span>
              <button
                type="button"
                onClick={() => void clearExpired()}
                className="flex-none rounded border border-line bg-paper px-2 py-0.5 text-[11px] text-muted transition-colors hover:border-accent hover:text-accent"
              >
                {t('清除')}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * DESIGN_PROJECT_FILES §3.4 — «Codex 想读 2 个文件，理由：核对 CMU 的课程表».
 *
 * Three things are on this card because the user cannot judge the request without them:
 * WHICH files (by name, never a path they have to decode), WHY, and — the part no design
 * doc asked for and a person absolutely needs — that the yes is STANDING. A grant that
 * silently outlives the conversation it was asked in is a permission the user did not
 * knowingly give, so the card says so and says where to take it back.
 *
 * No per-file checkboxes. The request is one question ("may you read these three to answer
 * that"), and splitting it would produce approvals nobody meant — the same reasoning §4.3
 * gives for keeping the batch, not the item, as the unit of a decision.
 */
function FileRequestCard({
  request,
  title,
  daysLeft,
  busy,
  onApprove,
  onReject,
}: {
  request: FileAccessRequest;
  title: string;
  daysLeft: number;
  busy: boolean;
  onApprove: () => void;
  onReject: () => void;
}) {
  const t = useT();
  return (
    <div className="mb-3 rounded-md border border-line-strong bg-paper-2/30 p-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-xs text-ink-2">
          {t('{client} 想要读取〈{title}〉中的 {n} 个文件', {
            client: request.client || 'AI',
            title,
            n: request.files.length,
          })}
        </span>
        <span className="flex-none font-mono text-[10px] text-muted">
          {t('{n} 天后失效', { n: daysLeft })}
        </span>
      </div>

      <ul className="mt-2 space-y-1">
        {request.files.map((f) => (
          <li key={f.attachmentId} className="flex items-center gap-1.5">
            <FileText size={11} className="flex-none text-muted" />
            <span className="min-w-0 flex-1 truncate text-xs text-ink" title={f.target}>
              {f.label.trim() || f.target}
            </span>
            {/* How much text it would actually be handing over. The one number that makes
                "是不是太多了" answerable. */}
            {f.extractedChars !== null && (
              <span className="flex-none font-mono text-[10px] text-muted">
                {t('{n} 个字符', { n: f.extractedChars })}
              </span>
            )}
          </li>
        ))}
      </ul>

      <div className="mt-2 rounded border border-line bg-paper px-2.5 py-2">
        <div className="text-[10px] uppercase tracking-wide text-muted">{t('它说要拿来做什么')}</div>
        <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-ink-2">
          {request.why}
        </p>
      </div>

      <p className="mt-2 text-[10px] leading-relaxed text-muted">
        {t('点同意即长期授权，之后它都能读取这些文件。如果想收回权限，到这个项目右侧的「项目文件」下取消勾选对应文件即可。')}
      </p>

      <div className="mt-2.5 flex items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onApprove}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-accent/60 px-3 py-1.5 text-xs font-medium text-accent transition-colors enabled:hover:border-accent enabled:hover:bg-accent/15 disabled:opacity-40"
        >
          <Check size={12} />
          {t('允许读取')}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onReject}
          title={t('直接丢掉，不留痕迹')}
          className="flex flex-none items-center gap-1.5 rounded-md border border-line bg-paper px-3 py-1.5 text-xs text-muted transition-colors enabled:hover:border-line-strong enabled:hover:text-ink disabled:opacity-40"
        >
          <Trash2 size={12} />
          {t('不允许')}
        </button>
      </div>
    </div>
  );
}

/** The first line of a block, without its markdown — what the card shows next to its number. */
/** A block's first line of TEXT. P9H-4（DISCOVERED-20261016-6）：a picture line used to be taken and
 *  stripped to nothing, so a block of only pictures had an empty row after its number — now it is
 *  「[图片]」 (with its caption), the way the undo card says it. `image` is that word in the UI language. */
const firstLine = (b: Block, image: string): string => {
  const lines = b.content.split('\n').filter((l) => l.trim() !== '');
  const text = lines.find((l) => !IMAGE_LINE_RE.test(l));
  if (text !== undefined) return plainText(text).trim();
  return lines[0] ? imageLinesAsText(lines[0], image).trim() : '';
};

/**
 * P7-5 (Ocean 2026-10-07, HANDOFF §9.2 第 40 条) — 「AI 给出操作建议后，用户在待审中检查，选择
 * 最后的更正，取代还是不动」.
 *
 * The card names both blocks by number and first line, the sentence in the old one that no
 * longer holds, and which of the two the AI suggested (the title says it, and that button is
 * marked) — but all three buttons are the user's, whatever the AI said.
 * 「更正」 is greyed out when the newer block already points at another block: a block corrects
 * one block, and the sentence under the buttons says so in the user's terms.
 */
function SupersedeCard({
  item,
  titleOf,
  daysLeft,
  busy,
  onDecide,
}: {
  item: SupersedeReviewItem;
  titleOf: (threadId: string) => string;
  daysLeft: number;
  busy: boolean;
  onDecide: (choice: SupersedeChoice) => void;
}) {
  const t = useT();
  const { proposal, older, newer, occupied } = item;
  const client = proposal.client || 'AI';
  const replaces = proposal.suggestedKind === 'supersedes';
  const n = newer.seq ?? '?';
  const m = older.seq ?? '?';
  const title = titleOf(older.threadId);
  const occupiedNote = !occupied
    ? null
    : occupied.kind === 'corrects' && occupied.seq !== null
      ? t('块 {n} 已经更正了块 {k}，而每个块只能更正一个块。想更正这一块，请让 AI 另写一个新块。', { n, k: occupied.seq })
      : occupied.seq !== null
        ? t('块 {n} 已经指向了块 {k}，而每个块只能指向一个块。想更正这一块，请让 AI 另写一个新块。', { n, k: occupied.seq })
        : t('块 {n} 已经指向了另一个块，而每个块只能指向一个块。想更正这一块，请让 AI 另写一个新块。', { n });
  const choice = (key: SupersedeChoice, label: string, suggested: boolean, disabled = false) => (
    <button
      type="button"
      disabled={busy || disabled}
      onClick={() => onDecide(key)}
      className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border px-3 py-1.5 text-xs transition-colors disabled:opacity-40 ${
        suggested
          ? 'border-accent/60 font-medium text-accent enabled:hover:border-accent enabled:hover:bg-accent/15'
          : 'border-line bg-paper text-ink-2 enabled:hover:border-line-strong enabled:hover:text-ink'
      }`}
    >
      {label}
      {suggested && <span className="text-[10px] font-normal opacity-80">{t('（建议）')}</span>}
    </button>
  );
  const blockRow = (label: string, b: Block) => (
    <div className="flex min-w-0 items-baseline gap-1.5">
      <span className="flex-none text-[10px] text-muted">{label}</span>
      {b.seq != null && <SeqBadge seq={b.seq} />}
      <span className="min-w-0 flex-1 truncate text-xs text-ink">{firstLine(b, t('图片'))}</span>
      {b.threadId !== older.threadId && (
        <span className="max-w-[40%] flex-none truncate text-[10px] text-muted">
          {t('在「{title}」中', { title: titleOf(b.threadId) })}
        </span>
      )}
    </div>
  );
  return (
    <div className="mb-3 rounded-md border border-line-strong bg-paper-2/30 p-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 break-words text-xs text-ink-2">
          {replaces
            ? t('{client} 建议：用「{title}」中的块 {n} 整条替换块 {m}', { client, n, m, title })
            : t('{client} 建议：用「{title}」中的块 {n} 更正块 {m} 中的一处', { client, n, m, title })}
        </span>
        <span className="flex-none font-mono text-[10px] text-muted">
          {t('{n} 天后失效', { n: daysLeft })}
        </span>
      </div>

      <div className="mt-2 space-y-1">
        {blockRow(t('旧'), older)}
        {proposal.quoteStale.trim() && (
          <p className="pl-6 text-[11px] leading-relaxed text-ink-2">
            {t('不作数了：「{q}」', { q: proposal.quoteStale })}
          </p>
        )}
        {blockRow(t('新'), newer)}
      </div>

      {proposal.why.trim() && (
        <div className="mt-2 rounded border border-line bg-paper px-2.5 py-2">
          <div className="text-[10px] uppercase tracking-wide text-muted">{t('它自己说的理由')}</div>
          <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-ink-2">
            {proposal.why}
          </p>
        </div>
      )}

      <div className="mt-2.5 flex items-center gap-2">
        {/* The same names the 过期检测 card gives these two actions — one name per thing on screen. */}
        {choice('correct', t('更正一处'), !replaces, occupied !== null)}
        {choice('replace', t('整条替换'), replaces)}
        {choice('keep', t('保持原样'), false)}
      </div>
      {occupiedNote && <p className="mt-1.5 text-[10px] leading-relaxed text-muted">{occupiedNote}</p>}
      <p className="mt-1.5 text-[10px] leading-relaxed text-muted">
        {t('更正一处：两个块都保留，新块会记下它更正了哪句话。整条替换：旧块不再进入打包结果，但仍留在资料库里，随时可以恢复。保持原样：这条建议直接作废。')}
      </p>
    </div>
  );
}

const humanSize = (bytes: number): string =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const fileNameOf = (path: string): string => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

/**
 * P6-3 (Ocean 2026-09-30 §9.2 第 7、10 条) — an AI proposing a file from the user's computer:
 * attach it to a project / a block, or put it in place of an older version.
 *
 * What is on the card is what the user needs to judge it (P6 原文): the FULL path — the one
 * thing that tells them where on their computer this is — the size, who proposed it, and why.
 * And one sentence on what 「同意」 does (Ocean 2026-10-06 #2): it attaches AND lets an AI read
 * the text, so the card says both, and where to take the second one back.
 *
 * Where it would hang is part of that sentence rather than a label of its own (10-05: no
 * 「挂在 #n / 挂在项目」 tags on screen).
 */
function FileProposalCard({
  proposal,
  title,
  daysLeft,
  busy,
  onApprove,
  onReject,
}: {
  proposal: FileProposal;
  title: string;
  daysLeft: number;
  busy: boolean;
  onApprove: () => void;
  onReject: () => void;
}) {
  const t = useT();
  const client = proposal.client || 'AI';
  const replacing = proposal.kind === 'supersede';
  const blockGone = proposal.anchorBlockId !== null && proposal.anchorSeq === null;
  // P9H-3: the block went to another project since (a split, 「移到…」) — the file goes with it.
  const blockMoved = !blockGone && proposal.anchorThreadId !== null && proposal.anchorThreadId !== proposal.threadId;
  const consent = replacing
    ? t('同意后，新版本会替换旧版本，AI 也能读取其中的文字（你随时可以在右侧面板中关闭）。旧版本仍会保留，折叠收在新版本下方。')
    : blockGone
      ? t('原定要添加到的块已删除。同意后，该文件会改为添加到当前项目，AI 也能读取其中的文字（你随时可以在右侧面板中关闭）。')
      : blockMoved
        ? t('该块已移至〈{title}〉。同意后，该文件会添加到〈{title}〉的第 {n} 块，AI 也能读取其中的文字（你随时可以在右侧面板中关闭）。', {
            title: proposal.anchorThreadTitle || t('（无标题）'),
            n: proposal.anchorSeq ?? '',
          })
        : proposal.anchorSeq !== null
        ? t('同意后，该文件会添加到第 {n} 块，AI 也能读取其中的文字（你随时可以在右侧面板中关闭）。', { n: proposal.anchorSeq })
        : t('同意后，该文件会添加到当前项目，AI 也能读取其中的文字（你随时可以在右侧面板中关闭）。');
  return (
    <div className="mb-3 rounded-md border border-line-strong bg-paper-2/30 p-3">
      <div className="flex items-baseline justify-between gap-3">
        {/* Wraps instead of truncating (unlike the read-request card): the old file's name is
            part of what the user is deciding on, and an ellipsis would cut exactly that. */}
        <span className="min-w-0 break-words text-xs text-ink-2">
          {replacing
            ? t('{client} 提议用新版本替换〈{title}〉中的「{old}」', {
                client,
                title,
                old: proposal.supersedesLabel ?? '',
              })
            : t('{client} 提议往〈{title}〉添加一个附件', { client, title })}
        </span>
        <span className="flex-none font-mono text-[10px] text-muted">
          {t('{n} 天后失效', { n: daysLeft })}
        </span>
      </div>

      <div className="mt-2 flex items-center gap-1.5">
        <FileText size={11} className="flex-none text-muted" />
        <span className="min-w-0 flex-1 truncate text-xs text-ink">{fileNameOf(proposal.path)}</span>
        <span className="flex-none font-mono text-[10px] text-muted">{humanSize(proposal.sizeBytes)}</span>
      </div>
      <p className="mt-1 select-text break-all font-mono text-[10px] leading-relaxed text-muted">
        {proposal.path}
      </p>

      <div className="mt-2 rounded border border-line bg-paper px-2.5 py-2">
        <div className="text-[10px] uppercase tracking-wide text-muted">{t('它自己说的理由')}</div>
        <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-ink-2">
          {proposal.why}
        </p>
      </div>

      <p className="mt-2 text-[10px] leading-relaxed text-muted">{consent}</p>

      <div className="mt-2.5 flex items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onApprove}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-accent/60 px-3 py-1.5 text-xs font-medium text-accent transition-colors enabled:hover:border-accent enabled:hover:bg-accent/15 disabled:opacity-40"
        >
          <Check size={12} />
          {t('同意')}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onReject}
          title={t('直接丢掉，不留痕迹')}
          className="flex flex-none items-center gap-1.5 rounded-md border border-line bg-paper px-3 py-1.5 text-xs text-muted transition-colors enabled:hover:border-line-strong enabled:hover:text-ink disabled:opacity-40"
        >
          <Trash2 size={12} />
          {t('不同意')}
        </button>
      </div>
    </div>
  );
}

/**
 * P15-2 (Ocean 2026-11-06 选甲) — an AI proposing to link a workspace to a folder, or to swap a linked
 * workspace's state files.
 *
 * ⛔ A link is never made from this card. 「去连接…」 opens the very dialog the workspace page uses,
 * with the AI's state files ticked: every write into the folder (SPOOL.md, the git line, the CLAUDE.md /
 * AGENTS.md lines) is on one of its steps, and the user can change any of it. The card goes once that
 * dialog has linked the folder. A swap is one click, because the folder is already linked and all it
 * changes is which files Spool reads — and Spool's own section of SPOOL.md, which the card says.
 */
function FolderProposalCard({
  proposal,
  daysLeft,
  busy,
  onLinked,
  onSwap,
  onReject,
}: {
  proposal: FolderProposal;
  daysLeft: number;
  busy: boolean;
  onLinked: () => Promise<void>;
  onSwap: () => void;
  onReject: () => void;
}) {
  const t = useT();
  const [inspect, setInspect] = useState<FolderInspect | null>(null);
  const [opening, setOpening] = useState(false);
  const client = proposal.client || 'AI';
  const swap = proposal.kind === 'state_files';
  const join = (xs: string[]): string => xs.join(t('、'));
  // The link changed after the AI asked: a link card for a workspace that got linked meanwhile, or a
  // swap for one that is no longer linked to this folder. Only 「不同意」 is left.
  const stale = swap ? proposal.linkedPath !== proposal.path : proposal.linkedPath !== null;
  const openConnect = async (): Promise<void> => {
    setOpening(true);
    try {
      setInspect(await inspectFolder(proposal.path));
    } catch (e) {
      toast.error(folderError(e));
    } finally {
      setOpening(false);
    }
  };
  return (
    <div className="mb-3 rounded-md border border-line-strong bg-paper-2/30 p-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 break-words text-xs text-ink-2">
          {swap
            ? t('{client} 提议为工作区「{ws}」设置新的现状文件', { client, ws: proposal.workspaceTitle })
            : t('{client} 提议把工作区「{ws}」关联到文件夹', { client, ws: proposal.workspaceTitle })}
        </span>
        <span className="flex-none font-mono text-[10px] text-muted">{t('{n} 天后失效', { n: daysLeft })}</span>
      </div>

      <div className="mt-2 flex items-center gap-1.5">
        <FolderOpen size={11} className="flex-none text-muted" />
        <span className="min-w-0 flex-1 truncate text-xs text-ink">{fileNameOf(proposal.path)}</span>
      </div>
      <p className="mt-1 select-text break-all font-mono text-[10px] leading-relaxed text-muted">{proposal.path}</p>

      <div className="mt-2 space-y-0.5 text-[11px] leading-relaxed text-ink-2">
        {swap && proposal.linkedStateFiles !== null && (
          <p>
            <span className="text-muted">{t('当前读取：')}</span>
            <span className="break-all font-mono">{join(proposal.linkedStateFiles) || t('（无）')}</span>
          </p>
        )}
        <p>
          <span className="text-muted">{swap ? t('改为：') : t('现状文件：')}</span>
          <span className="break-all font-mono">{join(proposal.stateFiles)}</span>
        </p>
        {proposal.primaryTitle !== null && (
          <p>
            <span className="text-muted">{t('主项目：')}</span>
            {t('〈{title}〉', { title: proposal.primaryTitle })}
          </p>
        )}
      </div>

      <div className="mt-2 rounded border border-line bg-paper px-2.5 py-2">
        <div className="text-[10px] uppercase tracking-wide text-muted">{t('它自己说的理由')}</div>
        <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-ink-2">{proposal.why}</p>
      </div>

      <p className="mt-2 text-[10px] leading-relaxed text-muted">
        {stale
          ? swap
            ? t('「{ws}」已不再关联这个文件夹，这条提议不再适用。', { ws: proposal.workspaceTitle })
            : t('「{ws}」现在已关联到 {path}，这条提议不再适用。', {
                ws: proposal.workspaceTitle,
                path: proposal.linkedPath ?? '',
              })
          : swap
            ? t('同意后，Spool 将改读这些文件，并同步更新该文件夹中 SPOOL.md 里的 Spool 专属部分。')
            : t('点击「关联…」会打开常规的文件夹关联步骤：Spool 会在该文件夹根目录创建 SPOOL.md；git 和 CLAUDE.md / AGENTS.md 的步骤可由你自选。现状文件会按提议默认勾选，你可以自行调整。直到最后一步完成前，都不会正式建立关联。')}
      </p>

      <div className="mt-2.5 flex items-center gap-2">
        {!stale && (
          <button
            type="button"
            disabled={busy || opening}
            onClick={swap ? onSwap : () => void openConnect()}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-accent/60 px-3 py-1.5 text-xs font-medium text-accent transition-colors enabled:hover:border-accent enabled:hover:bg-accent/15 disabled:opacity-40"
          >
            {swap ? <Check size={12} /> : <FolderOpen size={12} />}
            {swap ? t('采用这些文件') : t('关联…')}
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={onReject}
          title={t('直接丢掉，不留痕迹')}
          className={`flex items-center gap-1.5 rounded-md border border-line bg-paper px-3 py-1.5 text-xs text-muted transition-colors enabled:hover:border-line-strong enabled:hover:text-ink disabled:opacity-40 ${stale ? 'flex-1 justify-center' : 'flex-none'}`}
        >
          <Trash2 size={12} />
          {t('不同意')}
        </button>
      </div>

      {inspect && (
        <ConnectDialog
          workspaceId={proposal.workspaceId}
          title={proposal.workspaceTitle}
          inspect={inspect}
          initialPicks={proposal.stateFiles}
          onConnected={onLinked}
          onClose={() => setInspect(null)}
        />
      )}
    </div>
  );
}

/**
 * P9G-3 (Ocean 2026-10-16 第 127 – 131 条) — an AI proposing to split one long project into a
 * few sub-projects. Nothing has moved yet: what this card shows is what 「拆分」 will do, and
 * every part of it is the user's to change first (第 129 条) —
 *   - each group's name (the AI's one-line summary is shown under it, and becomes the
 *     sub-project's summary);
 *   - where each block goes: a group, or staying in the original project;
 *   - where each project file that hangs off no block, and each follow-up line, goes — staying,
 *     unless the AI placed it (第 130 条).
 * A correction and the block it corrects pulled apart get one plain sentence each: the mark on
 * the corrected sentence is drawn only when both are in one project. A group left with no blocks
 * is not created, and says so.
 */
function SplitCard({
  item,
  daysLeft,
  busy,
  onSplit,
  onReject,
}: {
  item: SplitReviewItem;
  daysLeft: number;
  busy: boolean;
  onSplit: (draft: SplitDraft) => void;
  onReject: () => void;
}) {
  const t = useT();
  const [draft, setDraft] = useState<SplitDraft>(() => draftFromProposal(item));
  const counts = groupBlockCounts(item.blocks, draft);
  const pairs = separatedPairs(item.blocks, draft);
  const made = counts.filter((c) => c > 0).length;
  const title = item.thread.title || t('（无标题）');
  // P9G follow-up (Ocean 2026-10-16): a finished project is reopened before it is split.
  const finished = item.thread.status === 'done';
  const groupName = (i: number): string =>
    draft.groups[i]?.title.trim() || item.proposal.plan.groups[i]?.title || t('（无标题）');
  const place = (map: Record<string, number | null>, id: string): number | null => map[id] ?? null;
  // A file or a line sent to a group that will not be created stays — say so by showing it there.
  const landed = (g: number | null): number | null => (g !== null && (counts[g] ?? 0) > 0 ? g : null);

  const set = (key: 'blocks' | 'files' | 'followUps', id: string, g: number | null) =>
    setDraft((d) => ({ ...d, [key]: { ...d[key], [id]: g } }));
  const rename = (i: number, name: string) =>
    setDraft((d) => ({ ...d, groups: d.groups.map((g, k) => (k === i ? { ...g, title: name } : g)) }));

  const where = (value: number | null, onChange: (g: number | null) => void, onlyMade: boolean) => (
    <select
      value={value === null ? '' : String(value)}
      onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
      aria-label={t('去向')}
      className="max-w-[45%] flex-none truncate rounded border border-line bg-paper px-1 py-0.5 text-[11px] text-ink-2"
    >
      {draft.groups.map((_, i) =>
        onlyMade && !((counts[i] ?? 0) > 0) ? null : (
          <option key={i} value={i}>
            {groupName(i)}
          </option>
        ),
      )}
      <option value="">{t('留在原项目')}</option>
    </select>
  );
  const blockRow = (b: Block) => (
    <li key={b.id} className="flex min-w-0 items-center gap-1.5">
      {b.seq != null && <SeqBadge seq={b.seq} />}
      <span className="min-w-0 flex-1 truncate text-xs text-ink">{firstLine(b, t('图片'))}</span>
      {where(place(draft.blocks, b.id), (g) => set('blocks', b.id, g), false)}
    </li>
  );
  const blocksIn = (g: number | null) => item.blocks.filter((b) => place(draft.blocks, b.id) === g);
  const staying = blocksIn(null);

  return (
    <div className="mb-3 rounded-md border border-line-strong bg-paper-2/30 p-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 break-words text-xs text-ink-2">
          {t('{client} 提议把〈{title}〉拆分为 {n} 个子项目', {
            client: item.proposal.client || 'AI',
            title,
            n: draft.groups.length,
          })}
        </span>
        <span className="flex-none font-mono text-[10px] text-muted">{t('{n} 天后失效', { n: daysLeft })}</span>
      </div>

      <div className="mt-2 rounded border border-line bg-paper px-2.5 py-2">
        <div className="text-[10px] uppercase tracking-wide text-muted">{t('它自己说的理由')}</div>
        <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-ink-2">{item.proposal.why}</p>
      </div>

      {draft.groups.map((g, i) => (
        <div key={i} className="mt-2 rounded border border-line bg-paper px-2.5 py-2">
          <div className="flex items-center gap-2">
            <span className="flex-none text-[10px] uppercase tracking-wide text-muted">
              {t('子项目 {n}', { n: i + 1 })}
            </span>
            <input
              value={g.title}
              onChange={(e) => rename(i, e.target.value)}
              aria-label={t('子项目名称')}
              className="min-w-0 flex-1 rounded border border-line bg-paper px-1.5 py-0.5 text-xs text-ink focus:border-accent focus:outline-none"
            />
            <span className="flex-none font-mono text-[10px] text-muted">{t('{n} 个块', { n: counts[i] ?? 0 })}</span>
          </div>
          {g.summary && (
            <p className="mt-1 break-words text-[11px] leading-snug text-muted">{t('AI 写的一句话摘要：{s}', { s: g.summary })}</p>
          )}
          {(counts[i] ?? 0) > 0 ? (
            <ul className="mt-1.5 space-y-1">{blocksIn(i).map(blockRow)}</ul>
          ) : (
            <p className="mt-1.5 text-[10px] leading-relaxed text-muted">
              {t('这一组里没有块——不会创建这个子项目。')}
            </p>
          )}
        </div>
      ))}

      <div className="mt-2 rounded border border-line bg-paper px-2.5 py-2">
        {/* Not uppercase like the other headers: it carries the project's own name. */}
        <div className="text-[10px] text-muted">{t('留在〈{title}〉的块（{n}）', { title, n: staying.length })}</div>
        {staying.length > 0 && <ul className="mt-1.5 space-y-1">{staying.map(blockRow)}</ul>}
      </div>

      {item.files.length > 0 && (
        <div className="mt-2 rounded border border-line bg-paper px-2.5 py-2">
          <div className="text-[10px] uppercase tracking-wide text-muted">{t('项目文件（未关联到具体块）')}</div>
          <ul className="mt-1.5 space-y-1">
            {item.files.map((f) => (
              <li key={f.id} className="flex min-w-0 items-center gap-1.5">
                <FileText size={11} className="flex-none text-muted" />
                <span className="min-w-0 flex-1 truncate text-xs text-ink" title={f.target}>
                  {f.label.trim() || fileNameOf(f.target)}
                </span>
                {where(landed(place(draft.files, f.id)), (g) => set('files', f.id, g), true)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {item.followUps.length > 0 && (
        <div className="mt-2 rounded border border-line bg-paper px-2.5 py-2">
          <div className="text-[10px] uppercase tracking-wide text-muted">{t('项目跟进的事项')}</div>
          <ul className="mt-1.5 space-y-1">
            {item.followUps.map((l) => (
              <li key={l.id} className="flex min-w-0 items-center gap-1.5">
                <Globe size={11} className="flex-none text-muted" />
                <span className="min-w-0 flex-1 truncate text-xs text-ink">{l.text}</span>
                {where(landed(place(draft.followUps, l.id)), (g) => set('followUps', l.id, g), true)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {pairs.length > 0 && (
        <div className="mt-2 space-y-1 border-l-2 border-[var(--notice-warm-edge)] pl-2">
          {pairs.map((p) => (
            <p key={`${p.block.id}>${p.pointsAt.id}`} className="text-[11px] leading-snug text-ink-2">
              {p.kind === 'corrects'
                ? t('一旦 #{a} 和 #{b} 分开，#{b} 里被标出的那句话会失去更正标记（两个块都会保留）。', {
                    a: p.block.seq ?? '?',
                    b: p.pointsAt.seq ?? '?',
                  })
                : t('分开后，#{a} 和 #{b} 会分在两个项目里；「已被整条替换」那一行仍能带你跳过去。', {
                    a: p.block.seq ?? '?',
                    b: p.pointsAt.seq ?? '?',
                  })}
            </p>
          ))}
        </div>
      )}

      {finished && (
        <p className="mt-2 border-l-2 border-[var(--notice-warm-edge)] pl-2 text-[11px] leading-snug text-ink-2">
          {t('〈{title}〉已完成。要拆分它，请先打开该项目，在项目顶部点击「重新打开」，然后再回来点击「拆分」。', { title })}
        </p>
      )}

      <p className="mt-2 text-[10px] leading-relaxed text-muted">
        {t('点击「拆分」后，每一组都会成为同一工作区下的子项目，组内的块会连同编号、文件和图片一并移过去。〈{title}〉会保留原名，并生成一个总览块，附上各子项目的链接。按 ⌘Z 可一次性撤销全部拆分操作。', { title })}
      </p>

      <div className="mt-2.5 flex items-center gap-2">
        <button
          type="button"
          disabled={busy || made === 0 || finished}
          onClick={() => onSplit(draft)}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-accent/60 px-3 py-1.5 text-xs font-medium text-accent transition-colors enabled:hover:border-accent enabled:hover:bg-accent/15 disabled:opacity-40"
        >
          <Check size={12} />
          {t('拆分（{n} 个子项目）', { n: made })}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onReject}
          title={t('直接丢掉，不留痕迹')}
          className="flex flex-none items-center gap-1.5 rounded-md border border-line bg-paper px-3 py-1.5 text-xs text-muted transition-colors enabled:hover:border-line-strong enabled:hover:text-ink disabled:opacity-40"
        >
          <Trash2 size={12} />
          {t('不拆分')}
        </button>
      </div>
    </div>
  );
}

/**
 * DESIGN_FOLLOW_UP §8.4 — one line an AI proposed for a project's follow-up list.
 *
 * ⚠️ This card IS the security control, not a nicety. A line here outlives the conversation
 * that produced it: the next conversation, with a different model, reads it as something the
 * user wants looked into and goes looking. A tool that filed one directly would let a page
 * an AI happened to read plant a standing search instruction in the user's library
 * (§2.5's injection risk with a privilege escalation on the end). Ocean 拍板 2026-08-16:
 * 要点一下.
 *
 * One line per card, rather than the whole-list rewrite this replaces: the user approves
 * what they read, and nothing they have not read can ride along with it.
 */
function FollowUpLineCard({
  proposal,
  busy,
  onApprove,
  onDismiss,
}: {
  proposal: FollowUpProposal;
  busy: boolean;
  onApprove: () => void;
  onDismiss: () => void;
}) {
  const t = useT();
  return (
    <div className="mb-3 rounded-md border border-line-strong bg-paper-2/30 p-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex min-w-0 items-center gap-1.5 truncate text-xs text-ink-2">
          <Globe size={12} className="flex-none text-muted" />
          {t('{client} 想为〈{title}〉添加一条跟进事项', {
            client: proposal.proposedBy || 'AI',
            title: proposal.threadTitle || t('（无标题）'),
          })}
        </span>
      </div>

      <div className="mt-2 rounded border border-line bg-paper px-2.5 py-2">
        <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-ink">
          {proposal.text}
        </p>
        {/* §3.4 第 3 条 — the one thing the user actually judges: not "is this true" but
            "what has this got to do with me". */}
        {proposal.why && (
          <p className="mt-1.5 whitespace-pre-wrap break-words text-[11px] leading-relaxed text-muted">
            {proposal.why}
          </p>
        )}
      </div>

      <p className="mt-2 text-[10px] leading-relaxed text-muted">
        {proposal.standing
          ? t('添加后就会一直盯着——答过一次也不会关掉。以后想修改，到项目里打开「这个项目需要盯着什么？」即可。')
          : t('添加后，AI 一旦找到答案就可以把它关掉——关掉的事项仍可查看，也能随时重新打开。')}
      </p>

      <div className="mt-2.5 flex items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onApprove}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-accent/60 px-3 py-1.5 text-xs font-medium text-accent transition-colors enabled:hover:border-accent enabled:hover:bg-accent/15 disabled:opacity-40"
        >
          <Check size={12} />
          {t('添加@review')}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onDismiss}
          title={t('直接丢掉，不留痕迹')}
          className="flex flex-none items-center gap-1.5 rounded-md border border-line bg-paper px-3 py-1.5 text-xs text-muted transition-colors enabled:hover:border-line-strong enabled:hover:text-ink disabled:opacity-40"
        >
          <Trash2 size={12} />
          {t('不用了')}
        </button>
      </div>
    </div>
  );
}
interface CardProps {
  batch: ProposalBatch;
  titleOf: (threadId: string) => string;
  daysLeft: number;
  busy: boolean;
  onApprove: () => void;
  onReject: () => void;
  onApproveSome: (ids: string[]) => void;
}

function BatchCard({
  batch,
  titleOf,
  daysLeft,
  busy,
  onApprove,
  onReject,
  onApproveSome,
}: CardProps) {
  const t = useT();
  // Everything starts checked: the primary path is "all of it", and the checkboxes are
  // there to take something out, not to build the batch up one click at a time.
  const [picked, setPicked] = useSelection(batch);
  const partial = picked.size > 0 && picked.size < batch.items.length;
  // The button counts BLOCKS, not rows on this screen. §4.4 A stores the passage as a
  // block of its own, in a project that may not be any of the ones listed below — so a
  // button reading "store all 2" while three blocks land in three projects would be the
  // screen telling the user something untrue about the click they are about to make.
  const passageBlock = batch.sourceText && batch.sourceThreadId ? 1 : 0;

  return (
    <div className="mb-3 rounded-md border border-line-strong bg-paper-2/30 p-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex min-w-0 items-baseline gap-1.5 text-xs text-ink-2">
          {/* P9S-6: what a follow-up search brought back says so first — the same mark the block keeps. */}
          {isFollowUpSource(batch.client) && <FollowUpTag />}
          <span className="min-w-0 truncate">
            {batch.note ?? t('{client} 提议了 {n} 项内容', { client: batch.client, n: batch.items.length })}
          </span>
        </span>
        <span className="flex-none font-mono text-[10px] text-muted">
          {t('{n} 天后失效', { n: daysLeft })}
        </span>
      </div>

      {/* §4.4 A. The passage is the longest thing that lands and the only one whose text
          the AI handed over verbatim, so it is shown whole and said plainly rather than
          folded away behind a "show original". §4.4-bis: the label it will carry is spelled
          out here — it is the answer to "whose words are these", which is the one question
          this block raises and the items below do not. */}
      {batch.sourceText && batch.sourceThreadId && (
        <div className="mt-2 rounded border border-line bg-paper px-2.5 py-2">
          <div className="flex items-baseline justify-between gap-2">
            <div className="min-w-0 text-[10px] uppercase tracking-wide text-muted">
              {t('原文段落——已存入〈{title}〉，标注为「{source}」', {
                title: titleOf(batch.sourceThreadId),
                source: passageSource(batch.client),
              })}
            </div>
            {/* DESIGN_CONTEXT_HYGIENE §9.5: the passage is the one thing here that can be
                document-sized, and a project's pack budget is finite — 「把整场对话分流进来」
                is precisely the case where this number goes from 300 to 6,000. It is shown
                rather than capped: refusing a long passage would also refuse the legitimate
                case (a long article the user handed over), and the person who should decide
                whether it is worth the room is the one reading it. */}
            <span className="flex-none font-mono text-[10px] text-muted">
              {t('{n} 个字符', { n: [...batch.sourceText].length })}
            </span>
          </div>
          <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-ink-2">
            {batch.sourceText}
          </p>
          <div className="mt-1 text-[10px] text-muted">
            {t('下面每一项都会引用这段原文，这段原文自己也算作一个块。')}
          </div>
        </div>
      )}

      <ul className="mt-2 space-y-1.5">
        {batch.items.map((item) => {
          const on = picked.has(item.id);
          return (
            <li key={item.id}>
              <label className="flex cursor-pointer items-start gap-2 rounded px-1 py-1 hover:bg-paper">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() =>
                    setPicked((prev) => {
                      const next = new Set(prev);
                      if (on) next.delete(item.id);
                      else next.add(item.id);
                      return next;
                    })
                  }
                  className="mt-0.5 flex-none accent-current"
                />
                <span className={`min-w-0 flex-1 ${on ? '' : 'opacity-40'}`}>
                  <span className="block text-[10px] text-accent">
                    {t('存入〈{title}〉', { title: titleOf(item.threadId) })}
                    {/* v14 (§9.3 拍板甲): a correction does more than land a block — it hangs
                        a line under an existing one. Approving it without being told that
                        would be approving a change to a block the user is not looking at. */}
                    {item.refKind === 'corrects' && (
                      <span className="ml-1.5 rounded border border-line px-1 text-muted">
                        {t('更正已有块')}
                      </span>
                    )}
                  </span>
                  {/* ⭐ S6（2026-08-24，Ocean 选乙）—— **引文和更正正文并排摆。**
                      他指的那一条（真库 seq 25 → seq 21）：引文划的是「NEU co-op、UCSD co-op
                      与 GT MS-HCI 暑期窗口都不是……；不要把任何学校称为真正保底。」四个主张，
                      而这条更正实际只更正 GT MS-HCI 那一段。他的原话：「但是 NEU co-op、
                      UCSD co-op 并不是被更正内容」——**他是对的**，而在这一屏上他**看不到引文**，
                      所以判不了。批准之后那四个主张会被一起划掉，其中三个没人更正过。

                      ⛔ **不做机器判「这句里有几个主张」** —— 判不了，而且判错的方向是把对的挡掉。
                      摆出来，让人一眼看出跨度对不对，判断权留在人手里。

                      ⚠️ 引文能摆出来，是因为它进得了库就一定对得上目标块
                      （`api_engine.rs::gate_proposals` 逐字闸）。⛔ 那道闸的输入一个字符都不许动。 */}
                  {item.refKind === 'corrects' && item.correctedQuote ? (
                    <span className="mt-1 grid grid-cols-2 gap-2 rounded border border-line/70 bg-paper/60 p-1.5">
                      <span className="block min-w-0">
                        <span className="block text-[10px] uppercase tracking-wide text-muted">
                          {t('将在旧块中标出这一段')}
                        </span>
                        <span className="mt-0.5 block whitespace-pre-wrap break-words border-l-2 border-[var(--notice-warm-edge)] pl-1.5 text-[11px] leading-snug text-ink-2">
                          {item.correctedQuote}
                        </span>
                      </span>
                      <span className="block min-w-0">
                        <span className="block text-[10px] uppercase tracking-wide text-muted">
                          {t('这条更正的内容')}
                        </span>
                        <span className="mt-0.5 block whitespace-pre-wrap break-words text-[11px] leading-snug text-ink">
                          {item.content}
                        </span>
                      </span>
                      <span className="col-span-2 text-[10px] leading-snug text-muted">
                        {t('把两边对照着看：左边标出的范围，是不是正好对应右边要更正的那一点？要是标得太宽，没被更正的句子也会跟着被标出来。')}
                      </span>
                    </span>
                  ) : (
                    <span className="mt-0.5 block whitespace-pre-wrap break-words text-xs leading-relaxed text-ink">
                      {item.content}
                    </span>
                  )}
                  {item.annotation && (
                    <span className="mt-0.5 block whitespace-pre-wrap break-words text-[11px] italic leading-snug text-muted">
                      {item.annotation}
                    </span>
                  )}
                  {/* ⭐ Q1（2026-08-25）—— **引用的理由也要摆出来。** §2.Q1 那十处没列这一条，
                      但它和上面那句批注是同一类东西：AI 写的一句话，批准之后落在块上、进 pack、
                      被下一个模型读。⛔ 不摆 = 用户点「通过」的时候批准了一句自己没看见的话。 */}
                  {item.refNote && (
                    <span className="mt-0.5 flex items-baseline gap-1 text-[11px] leading-snug text-muted">
                      <span aria-hidden="true" className="flex-none opacity-60">
                        ↩
                      </span>
                      <span className="min-w-0 whitespace-pre-wrap break-words">
                        {item.refNote}
                      </span>
                    </span>
                  )}
                </span>
              </label>
            </li>
          );
        })}
      </ul>

      <div className="mt-2.5 flex items-center gap-2">
        <button
          type="button"
          disabled={busy || picked.size === 0}
          onClick={() => (partial ? onApproveSome([...picked]) : onApprove())}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-accent/60 px-3 py-1.5 text-xs font-medium text-accent transition-colors enabled:hover:border-accent enabled:hover:bg-accent/15 disabled:opacity-40"
        >
          <Check size={12} />
          {partial
            ? t('存入这 {n} 个块', { n: picked.size + passageBlock })
            : t('全部存入（{n} 个块）', { n: batch.items.length + passageBlock })}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onReject}
          title={t('直接丢掉，不留痕迹')}
          className="flex flex-none items-center gap-1.5 rounded-md border border-line bg-paper px-3 py-1.5 text-xs text-muted transition-colors enabled:hover:border-line-strong enabled:hover:text-ink disabled:opacity-40"
        >
          <Trash2 size={12} />
          {t('不用了')}
        </button>
      </div>
    </div>
  );
}

// Selection resets whenever the batch's items change identity — approving part of a batch
// deletes the whole batch, so a stale set can never be applied to different rows.
function useSelection(
  batch: ProposalBatch,
): [Set<string>, (fn: (prev: Set<string>) => Set<string>) => void] {
  const key = batch.items.map((i) => i.id).join(',');
  const [state, setState] = useState<{ key: string; picked: Set<string> }>(() => ({
    key,
    picked: new Set(batch.items.map((i) => i.id)),
  }));
  const picked =
    state.key === key ? state.picked : new Set(batch.items.map((i) => i.id));
  return [
    picked,
    (fn) => setState({ key, picked: fn(picked) }),
  ];
}
