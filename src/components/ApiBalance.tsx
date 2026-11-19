import { RefreshCw } from 'lucide-react';
import { resolveVendor } from '@/lib/ai/vendors';
import { useLanguage, useT } from '@/lib/i18n';
import { useBalanceStore } from '@/stores/balanceStore';
import { useSettingsStore } from '@/stores/settingsStore';

/**
 * 「还剩多少钱」的那一行 —— `X 批`。两处用它（设置里的 API 那一段、周回顾那根引擎条），
 * 所以它只写一遍：两处各写一遍就会变成两种说法，而这一行说的是钱。
 *
 * ⚠️ 四种状态各有各的话，⛔ 一种都不许塌成「—」：
 *   * 查到了      → `¥25.50`
 *   * 这家不报    → 「这家不报余额」（⛔ **不是 0**）
 *   * 查失败了    → 「查不到余额」+ 厂商原话挂在 title 上
 *   * 还没查过    → 只有一个「查一下」
 */
export default function ApiBalance({ className = '' }: { className?: string }) {
  const t = useT();
  const lang = useLanguage();
  const state = useBalanceStore((s) => s.state);
  const refresh = useBalanceStore((s) => s.refresh);
  // P9U-3：只有 DeepSeek（和不知道是谁的自定义地址）答余额 —— 别家不画这一行，⛔ 也不画「这家不报余额」：
  // 一个永远回答「不报」的按钮只是噪音。
  const reports = useSettingsStore((s) => resolveVendor(s.apiVendor, s.apiBaseUrl).balance);
  if (!reports) return null;

  return (
    <span className={`flex items-center gap-1.5 text-[11px] text-muted ${className}`}>
      {state.at === 'known' && (
        <span
          className="font-mono text-ink-2"
          title={t('接口返回的余额，查询于 {time}。', {
            time: new Date(state.checkedAt).toLocaleTimeString(),
          })}
        >
          {/* DISCOVERED-20261112-17：英文界面写 CN¥，光一个 ¥ 分不出人民币还是日元。 */}
          {state.currency === 'CNY' ? (lang === 'en' ? 'CN¥' : '¥') : state.currency === 'USD' ? '$' : `${state.currency} `}
          {state.total}
        </span>
      )}
      {/* ⛔ 「不报」不是 0，也不是一次失败。说清楚是哪一种，用户才知道要不要去管它。 */}
      {state.at === 'unsupported' && <span>{t('该服务商未提供余额信息')}</span>}
      {state.at === 'failed' && (
        <span title={state.message} style={{ color: 'var(--urgent)' }}>
          {t('无法读取余额')}
        </span>
      )}
      <button
        type="button"
        onClick={() => void refresh()}
        disabled={state.at === 'checking'}
        title={t('向接口查询剩余额度（查询余额本身不产生费用）')}
        className="flex items-center gap-1 rounded px-1 py-0.5 transition-colors enabled:hover:bg-paper-2 enabled:hover:text-ink-2 disabled:opacity-50"
      >
        <RefreshCw size={10} className={state.at === 'checking' ? 'animate-spin' : ''} />
        {state.at === 'idle' ? t('查询余额') : null}
      </button>
    </span>
  );
}
