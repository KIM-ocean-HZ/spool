import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// Which platform this render pretends to be on — flipped per test.
const platform = vi.hoisted(() => ({ mac: true }));
vi.mock('@/lib/platform', async (orig) => ({
  ...(await orig<typeof import('@/lib/platform')>()),
  get IS_MAC() {
    return platform.mac;
  },
}));

import { useSettingsStore } from '@/stores/settingsStore';
import ShortcutConfig from './ShortcutConfig';

const render = (language: 'zh' | 'en'): string => {
  // ⚠️ zustand v5 renders on the server from `getInitialState()` (memory isolated-verify-workflow §45).
  Object.assign(useSettingsStore.getInitialState(), { language });
  return renderToStaticMarkup(<ShortcutConfig />);
};

// P32 任务 14c — 开关叫「暂停捕捉手势」：打开才是暂停，按键才会还给别的软件。说明原来写的是「关掉这个开关」。
describe('设置「快捷键」页：暂停捕捉手势', () => {
  it('说明叫人打开这个开关（Mac / Windows，中英）', () => {
    for (const [mac, zh, en] of [
      [true, '菜单栏的 Spool 图标', 'the Spool icon in the menu bar'],
      [false, '通知区域的 Spool 图标', 'the Spool icon in the notification area'],
    ] as const) {
      platform.mac = mac;
      expect(render('zh')).toContain(`时，打开这个开关，按键就会还给它。${zh}`);
      expect(render('en')).toMatch(new RegExp(`too, turn this on and the key goes back to it\\. The same switch is in ${en}`));
    }
  });
});
