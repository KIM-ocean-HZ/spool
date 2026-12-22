import { Bot, Circle, Code2, FileText, Globe, MessageSquare, Sparkles, Terminal } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

// Maps a block's free-text `source` to a category icon for the source badge
// (PLAN_EN.md §9.3) — v2.6's shape-not-hue answer to the rejected "color-coded
// blocks" idea (§2.6).
//
// Case-insensitive contains-match, first hit wins. The chat-assistant rule is
// checked last on purpose. Short tokens that are substrings of ordinary words are
// word-boundary anchored so the wrong glyph never renders: bare `ai` matched
// "main"/"domain", `arc` matched "search"/"research", `edge` matched "knowledge",
// `word` matched "keyword". `openai` is kept explicitly since `\bai\b` no longer
// catches it. §19.11 tracks broadening this table against real dogfooding data.
const RULES: readonly [RegExp, LucideIcon][] = [
  [/safari|chrome|\bedge\b|brave|\barc\b|firefox|http/i, Globe],
  [/preview|\bword\b|pdf|pages|keynote/i, FileText],
  [/vscode|xcode|jetbrains|sublime|cursor/i, Code2],
  [/mail|wechat|slack|messages|discord|telegram/i, MessageSquare],
  [/terminal|iterm|warp/i, Terminal],
  [/chatgpt|gpt|gemini|claude|copilot|openai|\bai\b/i, Sparkles],
];

// Blocks written through the MCP server carry the enforced label "<client> · MCP"
// (optionally "— detail"; bare "MCP" when the client sent no name) — see mcp.rs
// mcp_source_label(). The badge gives these a quiet cowork distinction (Ocean #4,
// 2026-07-09): a dedicated icon + a hint of accent, presence not pressure (§2.5).
export const isMcpSource = (source: string | null): boolean =>
  source != null && (source === 'MCP' || source.startsWith('MCP — ') || source.includes(' · MCP'));

/** P9S-6 (Ocean 2026-10-23: 「加入的 block 需要强调这是跟进的结果」): what Spool's own follow-up run brought
 *  back carries 「… · 跟进 · MCP」 (mcp.rs `follow_up_source_label`, written in the UI language of the moment,
 *  so both spellings are recognised). It is still an MCP source in every other respect. */
export const isFollowUpSource = (source: string | null): boolean =>
  source != null && /(^|\s·\s)(跟进|Follow-up) · MCP(\s—|$)/.test(source);

/** P32-11: a sentence 「对照仓库」 brought in — 「Knote 仓库 · docs/HANDOFF.md · 现在做到哪」 (lib/stale/repoCheck.ts).
 *  File names and headings carry any word at all (Claude, Chrome…), so nothing is guessed from them. */
export const isRepoSource = (source: string | null): boolean =>
  source != null && /(^|\s)(仓库|[Rr]epository) · /.test(source);

// Unknown source / no match → a small filled dot, rendered muted at the badge head.
export function sourceIcon(source: string | null): LucideIcon {
  if (!source) return Circle;
  if (isMcpSource(source)) return Bot;
  if (isRepoSource(source)) return Circle;
  for (const [pattern, icon] of RULES) {
    if (pattern.test(source)) return icon;
  }
  return Circle;
}
