import { useT } from '@/lib/i18n';
import { usePermissionStore } from '@/stores/permissionStore';
import { useSettingsStore } from '@/stores/settingsStore';

// 2026-11-21 (Ocean): MCP is how most work with Spool reaches an AI, so it should not sit
// behind a switch nobody finds. The server stays off by default (an AI client can read the
// library only once the user has said so); this card asks once and says why it matters.
//
// When: after the two capture permissions are in place — never on top of the permission
// banner — and only while the server is still off and the card has not been answered.
// Existing users whose server is off see it once too (Ocean chose that). Either button
// answers it for good; 「打开 MCP」 also lands on Settings → MCP, where the AI app is connected.
export const mcpIntroVisible = (s: {
  loaded: boolean;
  mcpEnabled: boolean;
  mcpIntroDismissed: boolean;
  panelOpen: boolean;
  inputMonitoring: boolean | null;
  accessibility: boolean | null;
  everDenied: boolean;
}): boolean =>
  s.loaded &&
  !s.mcpEnabled &&
  !s.mcpIntroDismissed &&
  !s.panelOpen &&
  // The same condition under which PermissionBanner shows nothing (off macOS both are true).
  s.inputMonitoring === true &&
  s.accessibility === true &&
  !s.everDenied;

export default function McpIntroCard() {
  const t = useT();
  const loaded = useSettingsStore((s) => s.loaded);
  const mcpEnabled = useSettingsStore((s) => s.mcpEnabled);
  const mcpIntroDismissed = useSettingsStore((s) => s.mcpIntroDismissed);
  const panelOpen = useSettingsStore((s) => s.panelOpen);
  const update = useSettingsStore((s) => s.update);
  const openPanel = useSettingsStore((s) => s.openPanel);
  const inputMonitoring = usePermissionStore((s) => s.inputMonitoring);
  const accessibility = usePermissionStore((s) => s.accessibility);
  const everDenied = usePermissionStore((s) => s.everDenied);

  const visible = mcpIntroVisible({
    loaded,
    mcpEnabled,
    mcpIntroDismissed,
    panelOpen,
    inputMonitoring,
    accessibility,
    everDenied,
  });
  if (!visible) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-ink/30 px-8 pt-[14vh]">
      <div
        role="dialog"
        aria-labelledby="mcp-intro-title"
        className="h-fit w-[440px] rounded-lg border border-line-strong bg-paper px-5 py-4"
        style={{ boxShadow: 'var(--shadow-toast)' }}
      >
        <h2 id="mcp-intro-title" className="font-serif text-lg text-ink">
          {t('让你的 AI 读取项目')}
        </h2>
        <p className="mt-3 text-xs leading-relaxed text-ink">{t('就是靠它，把 Spool 和你的 AI 连起来。')}</p>
        <p className="mt-1 text-xs leading-relaxed text-ink-2">
          {t('打开后，你平时在用的 AI 客户端——Claude、ChatGPT 里的 Codex、Cursor 等——就能直接读取你的项目，并把结论写回项目里，省得你来回复制粘贴。')}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-ink-2">
          {t('Spool 本身始终保持离线；AI 读到的内容会交由对应的 AI 客户端处理，和你手动复制粘贴进去一样。AI 写入的所有内容都会署上它自己的名字，而你写下的字，只有你能改。')}
        </p>
        <p className="mt-1.5 text-xs leading-relaxed text-muted">
          {t('点击「打开 MCP」会带你前往「设置 → MCP」，在那里连接你使用的 AI 客户端。之后你随时都能在那里把它关掉。')}
        </p>
        <div className="mt-3 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => void update({ mcpIntroDismissed: true })}
            className="rounded-md px-3 py-1 text-xs text-muted transition-colors hover:text-ink"
          >
            {t('以后再说')}
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => {
              void update({ mcpEnabled: true, mcpIntroDismissed: true });
              openPanel('mcp');
            }}
            className="rounded-md border border-line-strong bg-paper px-3 py-1 text-xs text-ink-2 transition-colors hover:border-accent hover:text-accent"
          >
            {t('打开 MCP')}
          </button>
        </div>
      </div>
    </div>
  );
}
