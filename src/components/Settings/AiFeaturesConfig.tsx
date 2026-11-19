import Toggle from '@/components/ui/Toggle';
import { useT } from '@/lib/i18n';
import { useSettingsStore } from '@/stores/settingsStore';

// P9C (Ocean HANDOFF §9.2 第 98 条) — 「显示 AI 功能」, at the top of the 「AI 引擎」 page on both
// platforms, whatever was detected. It used to be 「显示 AI 维护动作」 inside the local-engine half,
// drawn only once a CLI was found and governing only that road. Now it governs every place that
// uses an AI: off = no AI entry and no lock anywhere (lib/engine/gate.ts `aiEntryState`), and
// nothing automatic runs either (useAutoMaintain, NightlyRunner) — what cannot be seen must not
// spend. Results stay: written reviews, blocks an AI wrote, the 待审 queue.
//
// The key is still `aiEngineActionsEnabled` — renamed on screen only, no migration.
export default function AiFeaturesConfig() {
  const t = useT();
  const on = useSettingsStore((s) => s.aiEngineActionsEnabled);
  const update = useSettingsStore((s) => s.update);
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <div className="min-w-0">
        <div className="text-sm text-ink">{t('显示 AI 功能')}</div>
        <div className="mt-0.5 text-xs text-muted">
          {t('关闭后，所有调用 AI 的按钮——以及所有锁定图标——都会隐藏，每周自动回顾和每晚自动压缩也会停止运行。已生成的周回顾和 AI 写下的块都会原样保留。')}
        </div>
      </div>
      <Toggle checked={on} onChange={(v) => void update({ aiEngineActionsEnabled: v })} />
    </div>
  );
}
