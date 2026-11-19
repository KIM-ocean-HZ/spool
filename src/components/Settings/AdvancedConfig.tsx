import { useState } from 'react';
import { clearAllData } from '@/lib/db/client';
import { clearDraftsFile } from '@/lib/db/drafts';
import { clearStaleFile } from '@/lib/db/staleFile';
import { useT } from '@/lib/i18n';
import { clearKnitFile } from '@/lib/knit/redemptions';
import { IS_MAC } from '@/lib/platform';
import BrowserAutomation from './BrowserAutomation';
import LibraryTransfer from './LibraryTransfer';

// 高级 tab (任务三 #2, 2026-07-12): the low-frequency machinery — the five-browser
// automation permission rows and the destructive clear-all-data action — moves out of
// the main scroll so 通用/MCP stay short.
export default function AdvancedConfig() {
  const t = useT();
  const [confirming, setConfirming] = useState(false);
  const [clearing, setClearing] = useState(false);

  const handleClear = async (): Promise<void> => {
    setClearing(true);
    try {
      await clearAllData();
      // P9D: unsaved text lives in drafts.json, not the library — it goes too.
      await clearDraftsFile();
      // P9V-3: 过期检测 results and the monthly switches live in stale.json.
      await clearStaleFile();
      // 织布: what was knitted lives in knit.json — with the library empty there is no cloth to show for it.
      await clearKnitFile();
      // Every store is now stale; a reload re-hydrates them from the empty DB.
      window.location.reload();
    } catch (e) {
      console.error('[settings] clear all data failed', e);
      setClearing(false);
      setConfirming(false);
    }
  };

  return (
    <div>
      {/* macOS only, and hidden rather than disabled off it. These five rows grant
          AppleScript Automation so capture can read a browser's active TAB TITLE; on
          Windows the source label comes from the foreground window's caption instead
          (win32.rs), which needs no grant and has no toggle. Rendering them anyway would
          offer five permissions that do not exist, and `probe_browser_automation` answers
          "macOS only" — a settings page whose every button reports an error. */}
      {IS_MAC && (
        <>
          <h3 className="pt-2.5 text-xs font-medium tracking-wide text-muted">
            {t('浏览器自动化访问')}
          </h3>
          <BrowserAutomation />

          <div className="mt-2 border-t border-line" />
        </>
      )}

      <h3 className="pt-2.5 text-xs font-medium tracking-wide text-muted">{t('迁移到另一台电脑')}</h3>
      <LibraryTransfer />

      <div className="mt-2 border-t border-line" />

      <div className="flex items-center justify-between gap-4 py-2.5">
        <div className="min-w-0">
          <div className="text-sm text-ink">{t('清空所有数据')}</div>
          <div className="mt-0.5 text-xs text-muted">{t('删除所有工作区、项目和块。此操作不可撤销。')}</div>
        </div>
        {confirming ? (
          <div className="flex flex-none items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleClear()}
              disabled={clearing}
              className="rounded-md border px-2.5 py-1.5 text-xs transition-colors disabled:opacity-50"
              style={{ borderColor: 'var(--urgent)', color: 'var(--urgent)' }}
            >
              {clearing ? t('正在清空…') : t('确认清空')}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={clearing}
              className="rounded-md border border-line bg-paper px-2.5 py-1.5 text-xs text-muted transition-colors hover:border-line-strong disabled:opacity-50"
            >
              {t('取消')}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="flex-none rounded-md border px-3 py-1.5 text-xs transition-colors"
            style={{ borderColor: 'var(--urgent)', color: 'var(--urgent)' }}
          >
            {t('清空')}
          </button>
        )}
      </div>
    </div>
  );
}
