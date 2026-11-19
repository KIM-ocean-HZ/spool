import { EyeOff } from 'lucide-react';
import { useT } from '@/lib/i18n';

// P9E-4 (Ocean 2026-10-15 第 119 条) — 「设为私密 / 取消私密」 as a row of a project's right-click
// menu, acting on the whole selection like 「移到工作区」. Two steps: the first click opens a
// short explanation, the second makes it so.
// ⛔ 2026-10-16 (P9E 验收第一轮,「菜单窗口太长，导致用户无法看见底部信息」): while the explanation
// is open it is ALL the menu shows (ThreadListItem swaps the rest out), and the menu re-places
// itself as it grows (useMenuPosition) — its buttons were below the bottom of the window.
// ⚠️ The explanation says what it is honestly (task book §2.2): it keeps the project out of
// what Spool hands an AI — not out of reach of an AI that reads files on the disk itself.

/** Any project in the selection not yet private ⇒ the row makes them all private. */
export const privateMenuTurnsOn = (flags: boolean[]): boolean => flags.some((p) => !p);

export function PrivateConfirm({
  turnOn,
  linkedFolders = [],
  onConfirm,
  onCancel,
}: {
  turnOn: boolean;
  /** P9Y-3: folders these projects' workspaces are linked to (shortened). Going private takes them
   *  out of those folders' SPOOL.md. */
  linkedFolders?: string[];
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const t = useT();
  return (
    <div className="w-[260px] space-y-1.5 px-3 py-2 text-[11px] leading-relaxed text-ink-2">
      {turnOn ? (
        <>
          <p>{t('通过 Spool 连接的 AI（Claude、Codex…）读不到私密项目，也不知道它存在——但依然可以往里写入。')}</p>
          <p>{t('Spool 自带的 AI 功能（周回顾、压缩、过期检测、跟进）也不会动它。对你来说，一切照常。')}</p>
          <p className="text-muted">
            {t('有一点防不住：能直接读你电脑文件的 AI，依然可以绕过 Spool 读到它。')}
          </p>
          {linkedFolders.length > 0 && (
            <p style={{ color: 'var(--status-parked)' }}>
              {t('它所属的工作区已关联到 {path}。设为私密后，它会从那里的 SPOOL.md 中移除。', {
                path: linkedFolders.join(t('、')),
              })}
            </p>
          )}
        </>
      ) : (
        <p>{t('取消私密后，通过 Spool 连接的 AI 就能重新读取它，Spool 自带的 AI 功能也会重新对它生效。')}</p>
      )}
      <div className="flex items-center gap-3 pt-0.5">
        <button type="button" role="menuitem" onClick={onConfirm} className="text-xs font-medium text-accent">
          {turnOn ? t('设为私密') : t('取消私密')}
        </button>
        <button type="button" onClick={onCancel} className="text-xs text-muted hover:text-ink">
          {turnOn ? t('取消') : t('保持私密')}
        </button>
      </div>
    </div>
  );
}

/** The menu row itself; `onAsk` swaps the menu for PrivateConfirm. */
export default function MenuPrivateItem({ turnOn, onAsk }: { turnOn: boolean; onAsk: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onAsk}
      className="flex w-full items-center gap-1.5 px-3 py-1 text-left text-xs text-ink hover:bg-paper-2"
    >
      <EyeOff size={11} className="flex-none text-muted" />
      {turnOn ? t('设为私密…') : t('取消私密…')}
    </button>
  );
}
