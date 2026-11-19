import { useState } from 'react';
import Toggle from '@/components/ui/Toggle';
import { WORK_MINUTE_OPTIONS, type WorkMinutes } from '@/lib/breakReminder';
import { loadDemoProject } from '@/lib/db/client';
import { THEMES, type Theme } from '@/lib/theme';
import { COLOR_SCHEMES, type ColorScheme } from '@/lib/colorScheme';
import { BLOCK_FONT_SIZES, type BlockFontSize } from '@/lib/blockFont';
import { useSettingsStore } from '@/stores/settingsStore';
import { useThreadsStore } from '@/stores/threadsStore';
import { useT } from '@/lib/i18n';

// 情人节限定版 (2026-08-19) — the switch's labels. Ocean asked for 「中英文都支持」, so these go
// through `t()` like everything else rather than being hard-coded display names.
// ⚠️ The 经典 label must keep saying 经典 / Classic and nothing more expressive. It is the
// default and the shipped look; a label that sold the other one ('普通' / 'Plain') would make
// returning to the released appearance feel like a downgrade.
const THEME_LABEL: Record<Theme, string> = {
  classic: '经典',
  valentine: '情人节',
};

// 深浅色 (P9B-1, 2026-10-14; Ocean 第 61 条：「跟随系统 / 浅色 / 深色」，默认跟随系统)。
const COLOR_SCHEME_LABEL: Record<ColorScheme, string> = {
  system: '跟随系统',
  light: '浅色',
  dark: '深色',
};

// 正文字号三档 (2026-08-27)。⚠️ 一个字的标签就够了 —— 它们并排放着，本来就是一把尺子的
// 三个刻度，写成「小号字体 / 中号字体」只会让这一行比它管的事还长。
const BLOCK_FONT_LABEL: Record<BlockFontSize, string> = {
  small: '小',
  medium: '中',
  large: '大',
};

// General settings (PLAN_EN.md §9.12): language, launch at login, attachment
// auto-extraction. 任务三 #2 (2026-07-12): the MCP block moved to its own tab and
// clear-all-data to 高级 — this tab is the short everyday page.
export default function GeneralConfig() {
  const t = useT();
  // WORKPLAN-2026-08-20 §2.3. A fresh install seeds this project automatically; the button
  // is for the libraries that already existed when it landed, and for anyone who deleted
  // the sample and wants it back. It only ever INSERTS — see demoSeed.ts on why that
  // distinction matters for a populated database.
  const [demoState, setDemoState] = useState<'idle' | 'loading' | 'done'>('idle');
  const launchAtLogin = useSettingsStore((s) => s.launchAtLogin);
  const setLaunchAtLogin = useSettingsStore((s) => s.setLaunchAtLogin);
  const autoExtractAttachments = useSettingsStore((s) => s.autoExtractAttachments);
  const language = useSettingsStore((s) => s.language);
  const theme = useSettingsStore((s) => s.theme);
  const colorScheme = useSettingsStore((s) => s.colorScheme);
  const blockFontSize = useSettingsStore((s) => s.blockFontSize);
  const breakReminderEnabled = useSettingsStore((s) => s.breakReminderEnabled);
  const breakWorkMinutes = useSettingsStore((s) => s.breakWorkMinutes);
  const update = useSettingsStore((s) => s.update);
  // 二级 disclosure, same shape EngineConfig uses: the evidence is read once and then never
  // again, so it must not sit in the resting page beside a switch that is touched often.
  const [studyOpen, setStudyOpen] = useState(false);

  return (
    <div>
      {/* Language switch (2026-07-07): zh is the product default; en flips every surface
          via lib/i18n. Rendered bilingually on purpose so it's findable in either. */}
      <div className="flex items-center justify-between gap-4 py-2.5">
        <div className="min-w-0">
          <div className="text-sm text-ink">语言 / Language</div>
          <div className="mt-0.5 text-xs text-muted">{t('界面语言，更改后立即生效。')}</div>
        </div>
        <div className="flex flex-none items-center gap-1">
          {(['zh', 'en'] as const).map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => void update({ language: lang })}
              className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                language === lang
                  ? 'border-accent text-accent'
                  : 'border-line bg-paper text-muted hover:border-line-strong hover:text-ink'
              }`}
            >
              {lang === 'zh' ? '中文' : 'English'}
            </button>
          ))}
        </div>
      </div>

      <div className="border-t border-line" />

      {/* 情人节限定版 (2026-08-19, Ocean: 「版本需要可以随便调整」). Directly under the language
          switch because it is the same kind of control — the one thing on this page that changes
          how everything looks rather than what it does — and because both take effect instantly
          with no restart.
          ⚠️ Same markup as the language switch above, deliberately. Two adjacent pickers that
          are the same thing should not be two different widgets. */}
      <div className="flex items-center justify-between gap-4 py-2.5">
        <div className="min-w-0">
          <div className="text-sm text-ink">{t('外观')}</div>
          <div className="mt-0.5 text-xs text-muted">
            {t('配色、标题字体和背景样式，立即生效，不会影响你保存的任何内容。')}
          </div>
        </div>
        <div className="flex flex-none items-center gap-1">
          {THEMES.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => void update({ theme: name })}
              className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                theme === name
                  ? 'border-accent text-accent'
                  : 'border-line bg-paper text-muted hover:border-line-strong hover:text-ink'
              }`}
            >
              {t(THEME_LABEL[name])}
            </button>
          ))}
        </div>
      </div>

      <div className="border-t border-line" />

      {/* 深浅色 (P9B-1, 2026-10-14; Ocean 第 61 条). Right under 外观: it is the same kind of
          control and the two combine. ⚠️ Same markup as the two pickers above, deliberately (one
          kind of control, one widget). P9S-7 (2026-10-23): 情人节 has a dark palette too now, so the
          row is live under both themes (it used to go grey there, 第 60 条). */}
      <div className="flex items-center justify-between gap-4 py-2.5">
        <div className="min-w-0">
          <div className="text-sm text-ink">{t('浅色或深色')}</div>
          <div className="mt-0.5 text-xs text-muted">
            {t('跟随系统设置，或手动选一种，立即生效。')}
          </div>
        </div>
        <div className="flex flex-none items-center gap-1">
          {COLOR_SCHEMES.map((scheme) => (
            <button
              key={scheme}
              type="button"
              onClick={() => void update({ colorScheme: scheme })}
              className={`rounded-md border px-2.5 py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                colorScheme === scheme
                  ? 'border-accent text-accent'
                  : 'border-line bg-paper text-muted enabled:hover:border-line-strong enabled:hover:text-ink'
              }`}
            >
              {t(COLOR_SCHEME_LABEL[scheme])}
            </button>
          ))}
        </div>
      </div>

      <div className="border-t border-line" />

      {/* 正文字号 (2026-08-27, Ocean:「给 block 的字体做一个大中小三个档位可选，其他文本渲染不做」)。
          紧跟着外观，因为它也是「只改看起来怎么样」的那一类，而且同样立即生效。
          ⚠️ 说明里那句「只有块里的字」是写给用户的承诺，也是写给以后改这块代码的人的：
          侧边栏、刻度、菜单都不跟着变 —— 要全窗放大，那是另一件事（webview 缩放）。 */}
      <div className="flex items-center justify-between gap-4 py-2.5">
        <div className="min-w-0">
          <div className="text-sm text-ink">{t('块内文字大小')}</div>
          <div className="mt-0.5 text-xs text-muted">
            {t('仅调整块内正文和批注的字号，侧边栏和菜单保持不变，立即生效。')}
          </div>
        </div>
        <div className="flex flex-none items-center gap-1">
          {BLOCK_FONT_SIZES.map((size) => (
            <button
              key={size}
              type="button"
              onClick={() => void update({ blockFontSize: size })}
              className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                blockFontSize === size
                  ? 'border-accent text-accent'
                  : 'border-line bg-paper text-muted hover:border-line-strong hover:text-ink'
              }`}
            >
              {t(BLOCK_FONT_LABEL[size])}
            </button>
          ))}
        </div>
      </div>

      <div className="border-t border-line" />

      {/* 休息提醒 (2026-08-19 second pass, Ocean: 「设置里面可以关闭休息提醒,做成两个 appearance 都有
          的功能」). ⚠️ This is the ONE control on this page that changes what the app DOES rather
          than how it looks, which is why it sits below the two appearance rows rather than
          between them. It is also the only part of 情人节限定版 that reaches 经典 users — the
          earlier 「只在情人节版」 ruling covered it and he reversed that half by name. */}
      <div className="flex items-center justify-between gap-4 py-2.5">
        <div className="min-w-0">
          <div className="text-sm text-ink">{t('休息提醒')}</div>
          <div className="mt-0.5 text-xs text-muted">
            {t('连续工作一段时间后，窗口会锁定 5 分钟，提醒你起来活动一下。两种外观下均可用。')}
          </div>
        </div>
        <Toggle
          checked={breakReminderEnabled}
          onChange={(v) => void update({ breakReminderEnabled: v })}
        />
      </div>

      {breakReminderEnabled && (
        <div className="flex items-center justify-between gap-4 pb-2.5">
          <div className="min-w-0">
            <div className="text-xs text-ink-2">{t('连续工作多久后提醒')}</div>
            <div className="mt-0.5 text-xs text-muted">
              {t('每次休息固定为 5 分钟——研究里的三种节奏都是休息 5 分钟，变的只是工作间隔。')}
            </div>
          </div>
          <select
            value={breakWorkMinutes}
            onChange={(e) =>
              void update({ breakWorkMinutes: Number(e.target.value) as WorkMinutes })
            }
            className="flex-none rounded border border-line bg-paper px-2 py-0.5 text-xs text-ink outline-none focus:border-accent"
          >
            {WORK_MINUTE_OPTIONS.map((m) => (
              <option key={m} value={m}>
                {t('{n} 分钟', { n: m })}
                {m === 60 ? t('（推荐）') : ''}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* The evidence, behind one disclosure. Ocean asked for it by name (「设置里面给出论文证明」)
          and it is what makes 30 / 60 / 120 the three numbers on offer rather than a guess.
          ⚠️ The citation itself is NOT run through t() — a bibliographic reference is the same
          string in every language, and translating a journal's name would make it unfindable. */}
      <div className="pb-2.5">
        <button
          type="button"
          onClick={() => setStudyOpen((v) => !v)}
          className="text-xs text-muted transition-colors hover:text-accent"
        >
          {studyOpen ? '▾ ' : '▸ '}
          {t('为什么是 60 分钟：一项近 2 万人的研究发现')}
        </button>
        {studyOpen && (
          <div className="mt-1.5 rounded-md border border-line bg-paper-2/40 px-3 py-2">
            <p className="text-xs leading-relaxed text-ink-2">
              {t('《英国运动医学杂志》2026 年最新一期发表了一项研究，让近 2 万名成年人在真实工作环境中尝试了三种节奏：每隔 30、60 或 120 分钟起身活动 5 分钟。')}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-2">
              {t('研究发现：每 30 分钟休息一次缓解疲劳的效果最明显，但在实际工作中太频繁，很难常年坚持。综合考量「心情更好、疲劳更少」和「效率不降」，每 60 分钟活动 5 分钟是「黄金频率」——大多数人既能接受，也能长期坚持。')}
            </p>
            <p className="mt-2 text-[11px] leading-relaxed text-muted">
              Diaz, K. M., et al. (2026). Evaluating movement breaks as a public health strategy
              to mitigate the harms of prolonged sitting: a large-scale pragmatic intervention.{' '}
              <span className="italic">British Journal of Sports Medicine</span>.
            </p>
          </div>
        )}
      </div>

      <div className="border-t border-line" />

      <div className="flex items-center justify-between gap-4 py-2.5">
        <div className="min-w-0">
          <div className="text-sm text-ink">{t('登录时启动')}</div>
          <div className="mt-0.5 text-xs text-muted">{t('登录系统时自动运行，确保捕捉快捷键随时可用')}</div>
        </div>
        <Toggle checked={launchAtLogin} onChange={(v) => void setLaunchAtLogin(v)} />
      </div>

      <div className="border-t border-line" />

      <div className="border-t border-line" />

      <div className="flex items-center justify-between gap-4 py-2.5">
        <div className="min-w-0">
          <div className="text-sm text-ink">{t('加载示例项目')}</div>
          <div className="mt-0.5 text-xs text-muted">
            {t('一个已经积累了几周内容的项目，方便你看看打包结果长什么样。看完后整个删掉就行。')}
          </div>
        </div>
        <button
          type="button"
          disabled={demoState !== 'idle'}
          onClick={() => {
            setDemoState('loading');
            void (async () => {
              try {
                const id = await loadDemoProject(language === 'en' ? 'en' : 'zh');
                await useThreadsStore.getState().loadAll();
                if (id) useThreadsStore.getState().select(id);
                setDemoState('done');
              } catch (e) {
                console.error('[demo] load failed', e);
                setDemoState('idle');
              }
            })();
          }}
          className="flex-none rounded-md border border-line bg-paper px-2.5 py-1 text-xs text-muted transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
        >
          {demoState === 'done' ? t('已加载') : t('加载')}
        </button>
      </div>

      <div className="border-t border-line" />

      <div className="flex items-center justify-between gap-4 py-2.5">
        <div className="min-w-0">
          <div className="text-sm text-ink">{t('自动提取附件文字')}</div>
          <div className="mt-0.5 text-xs text-muted">
            {t('读取 PDF / Word / 纯文本附件中的文字，用于打包输出。全程本地处理，不会上传。')}
          </div>
        </div>
        <Toggle
          checked={autoExtractAttachments}
          onChange={(v) => void update({ autoExtractAttachments: v })}
        />
      </div>
    </div>
  );
}
