import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => undefined) }));

import { usePermissionStore } from '@/stores/permissionStore';
import { useSettingsStore } from '@/stores/settingsStore';
import McpIntroCard, { mcpIntroVisible } from './McpIntroCard';

// 2026-11-21 (Ocean): MCP stays off by default; one card after the capture permissions asks to
// turn it on and says why. It never sits on top of the permission banner, and either button
// answers it for good.
const settings0 = { ...useSettingsStore.getInitialState() };
const perms0 = { ...usePermissionStore.getInitialState() };

const ready = {
  loaded: true,
  mcpEnabled: false,
  mcpIntroDismissed: false,
  panelOpen: false,
  inputMonitoring: true,
  accessibility: true,
  everDenied: false,
};

// zustand v5 hands the server render `getInitialState()`, not `getState()`.
const render = (s: Partial<typeof ready> & { language?: 'zh' | 'en' }): string => {
  const { inputMonitoring, accessibility, everDenied, ...rest } = { ...ready, ...s };
  Object.assign(useSettingsStore.getInitialState(), settings0, rest);
  Object.assign(usePermissionStore.getInitialState(), perms0, { inputMonitoring, accessibility, everDenied });
  return renderToStaticMarkup(<McpIntroCard />);
};

afterEach(() => {
  Object.assign(useSettingsStore.getInitialState(), settings0);
  Object.assign(usePermissionStore.getInitialState(), perms0);
  useSettingsStore.setState({ panelOpen: false, panelTab: null });
});

describe('MCP 介绍卡', () => {
  it('MCP 没开、没回答过、两个权限都在：出现，说为什么，两个按钮', () => {
    const html = render({ language: 'en' });
    expect(html).toContain('Let your AI read your projects');
    expect(html).toContain('This is what connects Spool to your AI.');
    expect(html).toContain('Spool itself stays offline');
    expect(html).toContain('>Turn on MCP<');
    expect(html).toContain('>Not now<');
  });

  it('中文界面说中文', () => {
    const html = render({ language: 'zh' });
    expect(html).toContain('让你的 AI 直接读你的项目');
    expect(html).toContain('>打开 MCP<');
    expect(html).toContain('>以后再说<');
  });

  it('不出现：MCP 已经开着、回答过、设置开着、设置还没读完', () => {
    expect(render({ mcpEnabled: true })).toBe('');
    expect(render({ mcpIntroDismissed: true })).toBe('');
    expect(render({ panelOpen: true })).toBe('');
    expect(render({ loaded: false })).toBe('');
  });

  it('不压在权限横幅上：权限没开、还没查、或者刚授权等重启时都不出现', () => {
    expect(mcpIntroVisible({ ...ready, inputMonitoring: false })).toBe(false);
    expect(mcpIntroVisible({ ...ready, accessibility: false })).toBe(false);
    expect(mcpIntroVisible({ ...ready, inputMonitoring: null })).toBe(false);
    expect(mcpIntroVisible({ ...ready, everDenied: true })).toBe(false);
    expect(mcpIntroVisible(ready)).toBe(true);
  });
});

describe('设置面板能直接开到某一页', () => {
  it('「打开 MCP」开到 MCP 页；侧栏把点击事件传进来时当没指定', () => {
    useSettingsStore.getState().openPanel('mcp');
    expect(useSettingsStore.getState()).toMatchObject({ panelOpen: true, panelTab: 'mcp' });
    useSettingsStore.getState().closePanel();
    (useSettingsStore.getState().openPanel as (x: unknown) => void)({ type: 'click' });
    expect(useSettingsStore.getState()).toMatchObject({ panelOpen: true, panelTab: null });
  });
});
