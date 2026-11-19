// UI language switch (2026-07-07, Ocean-requested; relaxes PLAN §18 rule 11 from
// "Chinese only" to "Chinese default, English switchable").
//
// Design: the CHINESE STRING IS THE KEY. zh returns the key itself; en looks it up in
// the map below and falls back to the Chinese source when a translation is missing —
// so an unconverted or newly-added string degrades to Chinese instead of a key token,
// and there is exactly one source of truth for the zh copy (the call site).
//
// Interpolation uses {name} slots: t('已复制 {n} 个块', { n: 3 }).
//
// React components subscribe via useT() so a language switch re-renders; stores /
// toasts / non-React code call t() directly (they read the store imperatively — a
// transient toast produced mid-switch may use the previous language, which is fine).

import { useCallback } from 'react';
import { localizeKeyCaps } from '@/lib/platform';
import { useSettingsStore } from '@/stores/settingsStore';

export type Language = 'zh' | 'en';

// English singular / plural (DISCOVERED-20261112-14): `{n|block|blocks}` reads `block` when n is
// 1 and `blocks` otherwise. A form may hold a plain slot of its own — `{n|this block|these {n}
// blocks}` — which is filled in after the form is picked. Only the English side ever uses it:
// Chinese has no plural, so a key never contains one. scripts/i18n-check.mjs checks that every
// form names a count its key actually passes.
export const PLURAL_RE = /\{(\w+)\|((?:[^{}|]|\{\w+\})*)\|((?:[^{}|]|\{\w+\})*)\}/g;

const interpolate = (s: string, vars?: Record<string, string | number>): string =>
  vars
    ? s
        .replace(PLURAL_RE, (m, k: string, one: string, other: string) =>
          k in vars ? (Number(vars[k]) === 1 ? one : other) : m,
        )
        .replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m))
    : s;

// One pass, at the exit of the only function every visible string goes through. The copy
// is written once with Mac symbols (they are the shortest way to write a chord, and this
// is a Mac-first product); off macOS the symbols are spelled out as the words those
// keyboards actually print. ⌘N really is Ctrl+N there — the handlers have always read
// `metaKey || ctrlKey` — so this makes the LABEL true, it does not change any behaviour.
//
// ⚠️ It cannot fix a sentence that describes a gesture Windows does not have. Anything
// mentioning the double-tap ⌥ trigger or a macOS permission needs its own copy, chosen at
// the call site by IS_MAC — a mechanical substitution there would produce a fluent
// instruction for something that cannot be done.
//
// Same Chinese, different English (DISCOVERED-20261111-1): a key may end in `@context`. 「关掉」 on a
// setting is "Off"; on the button that closes a follow-up line it is "Close it" — so that button asks
// for `关掉@followup`. The suffix is never shown: Chinese, and an English miss, drop it.
const CONTEXT_RE = /@[a-z-]+$/;

const render = (key: string, lang: Language, vars?: Record<string, string | number>): string =>
  localizeKeyCaps(
    interpolate(lang === 'en' ? (EN[key] ?? key.replace(CONTEXT_RE, '')) : key.replace(CONTEXT_RE, ''), vars),
  );

export const t = (key: string, vars?: Record<string, string | number>): string =>
  render(key, useSettingsStore.getState().language, vars);

// Reactive variant for components: re-renders on language change.
export const useT = (): typeof t => {
  const lang = useSettingsStore((s) => s.language);
  return useCallback(
    (key: string, vars?: Record<string, string | number>) => render(key, lang, vars),
    [lang],
  );
};

export const useLanguage = (): Language => useSettingsStore((s) => s.language);

// Quote marks around words quoted verbatim (a block's sentence, the AI's own words) follow the
// UI language: 「」 in Chinese, “ ” in English. The quoted words themselves are never touched —
// they are the user's or the AI's, in whatever language they were written
// (DISCOVERED-20261112-6). Project names keep ‹› in English (Ocean 第 341 条).
const quoteIn = (lang: Language, s: string): string => (lang === 'en' ? `“${s}”` : `「${s}」`);

export const quote = (s: string): string => quoteIn(useSettingsStore.getState().language, s);

export const useQuote = (): typeof quote => {
  const lang = useSettingsStore((s) => s.language);
  return useCallback((s: string) => quoteIn(lang, s), [lang]);
};

// BCP-47 locale for Intl date formatting (day dividers, block timestamps). Callers
// sit inside components that already re-render on language change via useT.
export const dateLocale = (): string =>
  useSettingsStore.getState().language === 'en' ? 'en-US' : 'zh-CN';

// ---------------------------------------------------------------------------------------
// English dictionary. Keys are the verbatim Chinese strings used at call sites.
// ---------------------------------------------------------------------------------------
const EN: Record<string, string> = {
  // App / shell
  '加载中…': 'Loading…',
  '数据库初始化失败': 'Database initialization failed',
  '打开 DevTools（右键 → Inspect）→ Console 看完整堆栈。':
    'Open DevTools (right-click → Inspect) → Console for the full stack trace.',

  // Input Monitoring onboarding banner (2026-07-07; stale-grant recovery 2026-07-08;
  // rewritten 2026-08-02 for DESIGN_FIRST_RUN 拍板点 3/4 — the resting line names what
  // still works, and the quit-and-reopen instruction waits until the user has gone for
  // the grant; 2026-10-30 DISCOVERED-20261030-5 — both switches, one button each)
  '在别的 app 里捕捉，要在系统设置里开两个开关：': 'Capture in other apps needs two switches:',
  '重启 Spool': 'Restart Spool',
  '输入监控': 'Input Monitoring',
  '辅助功能': 'Accessibility',
  '打开「{name}」': 'Open {name}',
  '让 Spool 认出你在别的 app 里连按两下 ⌥。你打的字一个都不存。':
    'Lets Spool notice a double-tap ⌥ in other apps. Nothing you type is kept.',
  '让捕捉卡一弹出来就能直接打字，不用先点一下。':
    'Lets the capture card take your typing the moment it appears, without a click first.',
  '没开之前也能用：在下面写笔记，或者在 Spool 里复制后双击 ⌥。':
    'Works without them too: write notes below, or copy inside Spool and double-tap ⌥.',
  '两个都打开之后，重启一次 Spool 才生效。':
    'Once both are on, restart Spool once for them to take effect.',
  // WORKPLAN-2026-08-20 §2.3 — Settings → 通用. A fresh install seeds this project itself;
  // the row is for libraries older than the feature, and for getting the sample back.
  '载入示例项目': 'Load the sample project',
  '一个已经攒了几周的项目，用来看打包出来是什么样。不需要了整条删掉即可。':
    'A project with a few weeks already in it, so you can see what a pack looks like. Delete the whole thing when you are done with it.',
  '载入': 'Load',
  '已载入': 'Loaded',
  // WORKPLAN-2026-08-20 §2.2 — the card shown BEFORE the macOS grant dialog. macOS's own
  // sentence is "Spool would like to monitor input from your keyboard", which for a
  // product that never goes online is the worst possible first sentence about itself.
  // ⚠️ Keep these three lines true to double_tap.rs: with the grant the tap watches
  // FlagsChanged + LeftMouseDown + KeyDown, and the KeyDown branch stores one timestamp
  // when the chord is ⌘C/⌘X. Nothing typed is retained.
  '捕捉要在系统设置里开两个开关': 'Capture needs two switches in System Settings',
  'Spool 用它分辨两件事：你有没有连按两下 ⌥，以及你按 ⌥ 之前是不是刚按了 ⌘C。':
    'Spool uses it to tell two things apart: whether you tapped ⌥ twice, and whether you had just pressed ⌘C before you did.',
  '你打的字一个都不存。按下 ⌘C 时它只记一个时间点，别的按键看完就扔。':
    'Nothing you type is kept. A ⌘C press leaves one timestamp behind; every other key is looked at and dropped.',
  '捕捉卡一弹出来就能直接打字，不用先点一下；捕捉的那一下双击 ⌥ 也不会同时叫出别的 app。':
    'The capture card takes your typing the moment it appears, without a click first — and the double-tap ⌥ that captures does not also bring up another app.',
  'Spool 不联网，开了这两个权限也一样：没有服务器，没有账号，你存的东西只在这台电脑上。':
    'Spool does not go online, and these two permissions do not change that: no server, no account, what you save stays on this computer.',
  // capture.rs `wait_for_consent` (DISCOVERED-20261030-2): the Automation dialog now stays up.
  '点「继续」会打开系统设置的那一页，把 Spool 旁边的开关打开；macOS 第一次还会自己弹一个框问你。':
    'Continue opens that page of System Settings: turn on the switch next to Spool. The first time, macOS also asks in a dialog of its own.',
  '之后第一次在别的 app 里捕捉时，系统会再问能不能控制「System Events」——同意它，块上才记得是从哪个 app 来的。':
    'Later, the first time you capture from another app, macOS asks whether Spool may control “System Events” — say yes, or blocks cannot record which app they came from.',
  '先不开': 'Not now',
  '继续': 'Continue',
  '已授权 — 重启 Spool 后生效': 'Granted — takes effect after Spool restarts',
  '立即重启 Spool': 'Restart Spool now',
  '已授权却仍看到本条？旧授权可能已失效：在系统设置的列表中选中 Spool 按 − 删除，完全退出并重新打开 Spool，允许新弹窗后再退出重启一次。':
    'Granted but still seeing this? The old grant may be stale: select Spool in the System Settings list and press − to remove it, fully quit and reopen Spool, allow the new prompt, then quit and restart once more.',

  // Sidebar
  '进行中': 'Active',
  '搁置': 'Parked',
  // P9S-4: the project row's dot while an AI has written something not yet looked at.
  'AI 写进来了新内容': 'An AI added something new here',
  '聚焦': 'Focus',
  '收件箱': 'Inbox',
  '未分类': 'Unsorted',
  '未命名': 'Untitled',
  '无标题': 'Untitled',
  '（无标题）': '(untitled)',
  '工作区': 'Workspace',
  '新建工作区': 'New workspace',
  '新建项目': 'New project',
  '在里面新建工作区': 'New workspace inside',
  '移到最外层': 'Move to top level',
  '移进工作区': 'Move into workspace',
  '删除工作区': 'Delete workspace',
  '删除工作区（连同里面的工作区）': 'Delete workspace (and the ones inside it)',
  '删除项目': 'Delete project',
  '删除多个项目': 'Delete projects',
  '选中的 {n} 个项目': '{n} {n|project|projects} selected',
  '{n} 个项目': '{n} {n|project|projects}',
  '删除这 {n} 个项目': '{n|Delete this project|Delete these {n} projects}',
  // 归档 (Ocean 2026-09-30 #9) — the rail's bottom section, the right-click item and its
  // confirmation (Sidebar/ArchiveWorkspaceDialog).
  '归档': 'Archive',
  '归档「{name}」': 'Archive “{name}”',
  '这会把 {n} 个项目标为完成，结论留空。':
    'This marks {n} {n|project|projects} as done, with the conclusion left blank.',
  '工作区会移到左栏最底下的「归档」里。按 ⌘Z 可以撤回。':
    'The workspace moves to Archive at the bottom of the sidebar. Press ⌘Z to undo.',
  '捕捉目标会从「{from}」换到「{to}」。': 'Capture moves from “{from}” to “{to}”.',
  // DISCOVERED-20261112-7: a finished project stops being the capture target.
  '〈{from}〉已经完成，捕捉目标改回了〈{to}〉。': '‹{from}› is done, so capture now goes to ‹{to}›.',
  '没有别的没完成的项目，捕捉目标仍留在「{from}」。':
    'No other unfinished project is left, so capture stays on “{from}”.',
  '展开': 'Expand',
  '收起': 'Collapse',
  '+ 创建第一个项目': '+ Create the first project',
  '双击重命名': 'Double-click to rename',
  // P9-1: a name the user gave was taken there, so it got 「 2」.
  '同一个工作区里已经有叫「{name}」的项目了，这个改叫「{renamed}」':
    'This workspace already has a project called “{name}”, so this one is now “{renamed}”.',
  '同一层已经有叫「{name}」的工作区了，这个改叫「{renamed}」':
    'There is already a workspace called “{name}” here, so this one is now “{renamed}”.',
  '当前捕捉目标': 'Current capture target',
  '设为捕捉目标': 'Set as capture target',
  '最近': 'Recent',
  '捕捉中': 'Capturing',
  '设为捕捉': 'Set capture',
  '捕捉到此': 'Capture here',
  '之后的 ⌘C+双击 ⌥ 捕捉都会落进这个项目': 'Future ⌘C + double-tap ⌥ captures land in this project',
  '之后捕捉到的内容都会落进这个项目': 'Anything captured from now on lands in this project',
  '移动到工作区': 'Move to workspace',
  '没有其他工作区': 'No other workspaces',
  '搜索全部内容 (⌘⇧F)': 'Search everything (⌘⇧F)',
  '设置 (⌘,)': 'Settings (⌘,)',
  '点下方 + 工作区开始': 'Click + Workspace below to start',

  // Thread header
  '打包': 'Pack',
  '打包上下文（⌘⇧P）': 'Pack context (⌘⇧P)',
  '完成项目': 'Complete project',
  '重新打开': 'Reopen',
  '重新打开（清除完成时间和结论）': 'Reopen (clears completion time and conclusion)',
  '摘要': 'Digest',
  '全记录': 'Full record',
  '清除截止日期': 'Clear deadline',
  '写一句话摘要…': 'Write a one-line summary…',
  '＋ 写一句话摘要': '+ Write a one-line summary',
  '写一句话摘要': 'Write a one-line summary',
  '点击编辑摘要': 'Click to edit summary',

  // Composer / mention
  '写一条草稿…（Enter 发送，Shift+Enter 换行，@ 引用项目）':
    'Write a draft… (Enter to send, Shift+Enter for newline, @ to reference a project)',

  // Block item / actions
  '展开全部': 'Show all',
  '批注（可选）': 'Note (optional)',
  '完成': 'Done',
  '双击编辑（含批注）': 'Double-click to edit (incl. note)',
  '双击编辑批注': 'Double-click to edit note',
  // v14 (DESIGN_CONTEXT_HYGIENE §9.3 拍板乙): the badge on a note an AI wrote. The pack's
  // own `ai note:` marker stays English in every locale — it is a contract with the
  // receiving model (交接 §6.4) — but this one is read by the user, so it follows the app.
  'AI 批注': 'AI note',
  '标为重点?': 'Highlight?',
  '取消重点?': 'Remove highlight?',
  '取消选择': 'Deselect',
  'Shift 点击可范围选择': 'Shift-click for range select',
  '选择此 block': 'Select this block',
  '置顶': 'Pin',
  '取消置顶': 'Unpin',
  '编辑': 'Edit',
  '标为重点': 'Highlight',
  '取消重点': 'Remove highlight',
  '批注': 'Note',
  '添加批注': 'Add note',
  '编辑文本': 'Edit text',
  '复制': 'Copy',
  '删除': 'Delete',
  '先选中要标重点的文字': 'Select text to highlight first',
  '取消重点（移除 ==…==）': 'Remove highlight (strip ==…==)',
  '标为重点（包裹 ==选区==）': 'Highlight (wrap ==selection==)',
  '引用项目': 'Referenced project',
  '原项目已删除': 'Original project was deleted',
  // ⭐ S4（2026-08-24）：关系行读得懂 —— `cites` 也给动词，被引的块在别的项目就显项目名。
  '引用了': 'cites',
  '在〈{title}〉': 'in “{title}”',
  '在别的项目里': 'in another project',
  // ⛔ 2026-08-30：被引的那一块已经退役 —— 这一行在此之前说不出这件事。
  // ⭐ 用词跟着退役块自己头上那一行走（「已标记『不作数了』」），⛔ 不另起名字。
  '已不作数': 'no longer valid',
  '引用的块已删除': 'Cited block no longer exists',

  // ⭐⭐ F2（Ocean 2026-08-30）—— 块级「来龙去脉」：**谁引用了我**，以及待审的三个动作。
  // ⚠️ 入向的三个动词是**方向相反的同一组事**，⛔ 不是上面那三个的重复：
  // 上面站在引用方说「我引用了 / 我整条取代了」，这里站在被引方说「谁引用了我」。
  '{n} 处引用了这一块': '{n} {n|block cites|blocks cite} this one',
  '引用了这一块': 'cites this',
  '更正了这里的一处': 'corrects a point here',
  '整条取代了这一块': 'replaces this whole block',
  // ⛔ 施工单原话：「没有就明确写『未记录为什么引用』」—— 留白读不出「是没人写」
  // 还是「界面没显示」，而真库 58 条边 `ref_note` 一条都没有。
  '未记录为什么引用': 'no reason recorded',
  // 「移除引用」（块上那一个）。P9S-2（2026-10-23）起没有「关系待审」那三个动作了。
  '移除引用': 'Remove the citation',
  // ⭐⭐ 2026-08-30（Ocean）：不作数的块默认折到一行。
  '点一下展开': 'Click to open',
  '点一下折起来': 'Click to fold',

  // DESIGN_CONTEXT_HYGIENE §3.1 — supersession. The wording carries the whole promise:
  // a retired block leaves the CONTEXT, not the library, and every string here has to say
  // so, or 「不作数了」 reads as 「删掉了」 and nobody presses it.
  '这条不作数了（不再进上下文，但留在库里）': 'No longer holds (drops out of context, stays in your library)',
  '还是作数的（重新放回上下文）': 'It holds after all (put it back into context)',
  '已标记「不作数了」· {when} 起不再进上下文（还在库里，搜得到）':
    'Marked as no longer holding · out of context since {when} (still in your library, still searchable)',
  // ⭐ S1（2026-08-24）：屏幕上这件事只许有一个名字 —— E3 的按钮、这条引用行的动词，全是「整条取代」。
  '整条取代了': 'replaces in full',
  '已被整条取代：': 'replaced in full by',
  '已被整条取代（取代它的那一块已删除）': 'replaced in full (the block that replaced it has been deleted)',
  '更正了其中一处：': 'corrects one point in:',
  '其中一处已被更正：': 'one point in this was corrected:',
  '点一下跳到那一块': 'Click to jump to that block',
  // 2026-10-15（P9C 验收第一轮）：周回顾一个按钮 + 先选类型（本机 CLI / API）。
  '用': 'With',
  '本机 CLI': 'Local CLI',
  '要先装 Claude Code 或 Codex（不花钱）': 'Needs Claude Code or Codex installed first (no extra cost)',
  '用你自己填的端点和模型跑一次（按字数计费）':
    'Run it on the endpoint and model you configured (billed per token)',
  '周回顾跑完了，就在下面': 'The weekly review is done — it is right below',
  '周回顾没跑成': 'The weekly review did not run',
  // W 批（2026-08-26）：选得了模型、读得出「一周」。
  // ⚠️ 「这一周」在英文里是格子上的一个标签，不是句子 —— 'This week' 而不是 'this week'。
  '自动那次走 {engine}。': 'The automatic run uses {engine}.',
  'CLI': 'CLI',
  '下次自动回顾：还有 {n} 天。': 'Next automatic review: {n} {n|day|days} away.',
  '还没成功回顾过，下一次检查时就会跑。': 'No review has succeeded yet — the next check will run one.',
  '该跑了——下一次检查时就跑（每十分钟看一次）。':
    'Due now — the next check will run it (Spool looks every ten minutes).',
  // ⚠️ codex 没有模型单子是**测量结论**，不是漏了（engine.rs CLAUDE_MODELS 那段）。
  // Ocean 2026-08-26 选的是「继续不给选，但界面上说清楚」。
  'codex 的模型名由它自己的服务端说了算，本地校验不了，所以 Spool 不给单子——用它账号里的默认模型跑。':
    "codex's model names come from its own server and cannot be checked locally, so Spool offers no list — it runs on whatever your codex account defaults to.",
  '这一周': 'This week',
  '这一周没有跑成的回顾。': 'No review ran successfully this week.',
  // P9S-5: a project's name on its weekly-review card.
  '打开这个项目': 'Open this project',
  '另有 {n} 次没跑成': '{n} more did not run',
  '删掉': 'Delete',
  '把这条没跑成的记录删掉': 'Delete this failed record',
  '删不掉': 'Could not delete it',
  // X 批（2026-08-26）：API 余额。⚠️「这家不报余额」和「查不到余额」是**两句不同的话**,
  // ⛔ 两者都不许显示成 0 —— 用户会按着一个假余额去安排事情。
  '这家不报余额': 'This provider reports no balance',
  '查不到余额': 'Could not read the balance',
  '查一下余额': 'Check balance',
  '去问一下端点还剩多少（查余额本身不花钱）':
    'Ask the endpoint how much is left (the balance query itself costs nothing)',
  '这是端点自己报的余额，{time} 查的。':
    'The balance the endpoint reported, checked at {time}.',
  // Q4（§2.Q4）：「摘要」页签。⚠️ 那两句说明是这一页的一部分，⛔ 不是装饰 ——
  // 不说清分工的话，用户第一反应是「这不就是批注吗」。
  // ⚠️ 页签叫「**块**摘要」，⛔ 不是光「摘要」—— Ocean 说的是「摘要」，但那两个字在
  // **同一屏上**已经被占了两次：`ThreadHeader` 的「摘要 / 全记录」是项目完成后的结论，
  // 项目头上那句「＋ 写一句话摘要」是项目的一句话。再来第三个「摘要」，中文界面上
  // 分不出来（英文那边更硬：`'摘要'` 这个键已经是 'Digest' 了，一个键不能两个译法）。
  '块摘要': 'Gist',
  '块摘要（{n}）': 'Gist ({n})',
  '摘要是一行说明，AI 在别的地方认出这一块靠它 —— 搜索命中旁边、引用行上。它不进 pack。':
    'A gist is one line that lets an AI recognise this block ELSEWHERE — beside a search hit, on a citation line. It never goes into a pack.',
  '批注是你对这一块说的话，画在块的顶上。两者不是一回事，都可以留空。':
    'An annotation is what YOU have to say about this block, drawn at the top of it. They are not the same thing, and either may be left empty.',
  '这个项目还没有块。摘要是给每一块写的一行说明，等有了块再回来。':
    'This project has no blocks yet. A gist is one line written for a block, so come back once there are some.',
  '还没有摘要': 'No gist yet',
  '一句话说清这一块整体是什么': 'One line saying what this block is as a whole',
  '点一下改这一句': 'Click to edit this line',
  '可能过期': 'may be out of date',
  '这一块后来被更正过，而这一句是更正之前写的':
    'This block was corrected later, and this line was written before that correction',
  // Q1（§2.Q1）：引用行上那一句是 AI 写的「为什么引它」，⛔ 不是被引块的原话。
  'AI 写的：为什么引这一块': 'Written by AI: why this block is cited',
  // 2026-08-19 — the correction, shown under the sentence it is about rather than as a pointer
  // somewhere else. 「你写的」 is the whole author distinction on screen: an AI's correction
  // carries its client label instead.
  '更正': 'Correction',
  '你写的': 'yours',
  // ⭐ S5（2026-08-24）：更正卡指回它划的那一句。
  '划的是：': 'Marks: ',
  '取消更正': 'Cancel correction',
  // 2026-08-25：取消更正现在把那一块一起删掉（Ocean:「直接消失」），提示也跟着改。
  '取消这条更正（这一块会一起删掉，⌘Z 拿得回来）':
    'Cancel this correction — the correcting block is deleted with it (⌘Z brings it back)',
  '更正选中的这一句': 'Correct the selected sentence',
  // The floating prompt, beside 「标为重点?」 — Ocean 2026-08-19:「点击工具栏摩擦太大了」.
  '更正这里?': 'Correct this?',
  '先选中写错了的那一句': 'Select the sentence that is wrong first',
  '更正这一句：': 'Correcting:',
  '写下正确的说法': 'Write what is right',
  '保存更正': 'Save correction',
  '更正没能保存。': 'The correction could not be saved.',
  '跳转到这个项目': 'Jump to this project',
  '点击编辑来源': 'Click to edit source',
  '添加来源标签': 'Add source label',
  '标注来源': 'Label source',
  '+ 来源': '+ source',
  '无法打开附件': 'Could not open attachment',
  '已完成': 'Done',
  '确认删除': 'Confirm delete',
  '取消': 'Cancel',

  // Merge toolbar / thread picker
  '已选': 'Selected',
  '个': '', // measure word — dropped in English (rendered by sentence-level keys below)
  '合并 {n} 个为一个？可 ⌘Z 撤销': 'Merge {n} into one? ⌘Z to undo',
  '确认': 'Confirm',
  '再想想': 'Not yet',
  '合并': 'Merge',
  '合并中…': 'Merging…',
  '合并所选 block': 'Merge selected blocks',
  '至少选择两个 block 才能合并': 'Select at least two blocks to merge',
  '复制到…': 'Copy to…',
  '复制所选 block 到另一个项目': 'Copy selected blocks to another project',
  '删除 {n} 个块？⌘Z 可逐个撤回': '{n|Delete this block? ⌘Z restores it|Delete {n} blocks? ⌘Z restores them one at a time}',
  '删除所选 block': 'Delete selected blocks',
  '删除中…': 'Deleting…',
  '已删除 {n} 个块': 'Deleted {n} {n|block|blocks}',
  '复制到… 搜索项目': 'Copy to… search projects',
  '没有匹配的项目': 'No matching projects',

  // Pack dialog
  '打包上下文': 'Pack context',
  '纯本地组装 · 直接粘贴给 AI 即可': 'Assembled locally · paste straight into an AI',
  '打包范围?': 'Pack range?',
  // DESIGN_CONTEXT_HYGIENE §1.1 — on by default (Ocean 2026-08-08), so the row states what
  // unticking it drops, not just what it is.
  '带上「怎么读这份上下文」的说明': 'Include the "how to read this" instructions',
  '告诉对方哪些是权威资料、哪些只是别的 AI 写的。会长 {n} 字符':
    'Tells the other AI which parts are authoritative and which are just another AI’s writing. Adds {n} {n|character|characters}',
  '全部': 'All',
  '仅置顶': 'Pinned only',
  '近 7 天': 'Last 7 days',
  '近 30 天': 'Last 30 days',
  '打包整个项目': 'Pack the whole project',
  '只打包标了置顶的信息块': 'Pack only pinned blocks',
  '只打包最近 7 天捕捉的内容': 'Pack only the last 7 days',
  '只打包最近 30 天捕捉的内容': 'Pack only the last 30 days',
  '关闭': 'Close',
  '详情': 'Details',
  '导出 .md': 'Export .md',
  '已导出': 'Exported',
  '没导出成，换个位置再试一次': "Couldn't export — try saving it somewhere else",

  // P8 — the files and images that go along with an exported pack.
  '一起导出的文件和图片': 'Files and images to include',
  '找不到了': 'Not found',
  '打开最近的文件夹': 'Open the nearest folder',
  // P9-4: a project file that is not where Spool recorded it — which way it is gone
  // (lib/files/fileStatus.ts LOST_LABEL, read through t() there, so i18n-check cannot see them).
  '在废纸篓里': 'In the Trash',
  '已经删掉了': 'Deleted',
  '外接盘没接上': 'Its disk is not connected',
  '不知道挪到哪了': 'Moved — not sure where',
  '挪进了系统或隐藏文件夹': 'Moved into a system or hidden folder',
  '打不开：{why}': 'Cannot open it: {why}',
  '{n} 个找不到了': '{n} missing',
  // Short on purpose: it sits on the file's own row, beside the name (the hover says the rest).
  '已跟到新位置': 'New place',
  '从 {from}\n挪到了 {to}\nSpool 已经跟过去了，点一下这个标记就不再显示。':
    'Moved from {from}\nto {to}\nSpool followed it. Click this mark to hide it.',
  '找一找': 'Look for it',
  '是这个': 'This one',
  '重新选位置': 'Choose where it is',
  '正在找…': 'Looking…',
  '没找到同名的文件': 'No file with this name was found',
  '找到 {n} 个同名文件': 'Found {n} with this name',
  '那个位置上已经没有这个文件了': 'That file is not there any more',
  '这里要选一个文件夹': 'Choose a folder here',
  '这里要选一个文件': 'Choose a file here',
  '没改成，再试一次': 'That did not work. Try again',
  '图片 {n} 张，共 {size}': '{n} {n|image|images}, {size} in all',
  '一共 {n} 个文件，{size}': '{n} {n|file|files} in all, {size}',
  '已导出到 {path}': 'Exported to {path}',
  '已导出到 {path}（文件夹里的 {n} 个替身没有拷）':
    'Exported to {path} ({n} {n|alias inside a folder was|aliases inside folders were} not copied)',
  '这些文件刚才还在，现在找不到了，所以什么都没导出：{names}':
    'These files were there a moment ago and can no longer be found, so nothing was exported: {names}',
  '有图片已经不在库里了，所以什么都没导出。关掉再打开一次试试。':
    'An image is no longer in the library, so nothing was exported. Close this and open it again.',

  // Workspace pack — DESIGN_WORKSPACE_PACK §1. ⚠️ The subtitle deliberately does NOT say
  // 「直接粘贴」 like the single-project one: this produces a folder, and §2.3 says handing the
  // AI one file out of it walks past the rules in INDEX.md.
  '打包整个工作区': 'Pack this whole workspace',
  '打包「{name}」': 'Pack “{name}”',
  '纯本地组装 · 导出成一个文件夹，整个交给 AI':
    'Assembled locally · exported as a folder — give the AI the whole folder',
  '（子工作区）': '(sub-workspace)',
  '{projects} 个项目 / {files} 个文件 · {chars} 字符':
    '{projects} {projects|project|projects} / {files} {files|file|files} · {chars} {chars|character|characters}',
  '导出文件夹': 'Export folder',
  '正在导出…': 'Exporting…',
  '导出到哪个文件夹？': 'Export into which folder?',
  '已导出 {n} 个文件': 'Exported {n} {n|file|files}',
  '打开文件夹': 'Open folder',
  '读不出项目内容，导出取消了': 'Could not read the projects — export cancelled',
  '已复制': 'Copied',
  '{packed} / {total} 块 · {chars} 字符': '{packed} / {total} {total|block|blocks} · {chars} {chars|char|chars}',
  // P14 (H3): the Pack dialog's line about files whose text the copy does not carry in full (+ hover list).
  '有 {n} 个文件的文字没全在这份里 —— 复制给别的 AI 时把文件本身也发过去，或者用「导出文件夹」':
    "Files whose text isn't all in this pack: {n} — send them along when you copy it, or use Export folder",
  '{name}：没开「打包可读」': '{name}: “In packs” is off',
  '{name}：只带了前 {n} 字': '{name}: only the first {n} characters are in',
  '{name}：读不出文字': "{name}: Spool couldn't read its text",
  '{name}：Spool 没有它的文字': '{name}: Spool has no text for it',
  // P14 hotfix: a capture over MAX_CAPTURE_CHARS is refused.
  '这次复制的文字太多（{n} 字），超过一次能捕的上限（{max} 字），没有存。请分几段复制再捕。':
    'Too much text this time ({n} characters) — over the {max}-character limit for one capture. Nothing was saved; copy it in parts and capture each.',

  // Search
  '搜索所有工作区与项目的内容…': 'Search all workspaces and projects…',
  '输入关键词，搜索任意项目里的内容与批注': 'Type keywords to search content and notes in any project',
  '没有找到 —— 换个关键词试试？': 'Nothing found — try other keywords?',
  '搜索出错：{msg}': 'Search failed: {msg}',
  '{n} 条结果': '{n} {n|result|results}',
  '全文搜索 · 纯本地': 'Full-text search · fully local',
  '↑↓ 选择 · ↵ 跳转 · esc 关闭': '↑↓ select · ↵ jump · esc close',
  '上一个匹配 (⇧⌘G / ⇧↵)': 'Previous match (⇧⌘G / ⇧↵)',
  '上一个匹配': 'Previous match',
  '下一个匹配 (⌘G / ↵)': 'Next match (⌘G / ↵)',
  '下一个匹配': 'Next match',
  '关闭查找': 'Close find',
  '浏览器自动化权限': 'Browser automation access',

  // Complete / digest
  '这个项目结束了。': 'This project is done.',
  '要不要加一段结论？': 'Add a conclusion?',
  '一句话写下这个项目的结论…（可以留空）': 'Write a one-line conclusion… (can be left empty)',
  '结论': 'Conclusion',
  // DESIGN_PROJECT_FILES §3.2 — 「项目文件」, the right rail panel that replaced the block
  // action bar's 📎 and 🔗.
  '项目文件': 'Project files',
  '加文件': 'Add file',
  '从文件选择器里加一个文件': 'Add a file through the file picker',
  // P5-4 (Ocean 2026-09-30): a file the user adds is readable by an AI by default now.
  '这个项目还没有文件。你加进来的文件，AI 默认能读到里面的文字，每个文件旁边的开关随时能关；打包时默认不带正文。':
    'No files in this project yet. An AI can read the text of any file you add here — each file has its own switch to turn that off. Packs leave the text out unless you tick it.',
  // P9H-4 (DISCOVERED-20261016-1): a private project's files are out of every AI's reach through Spool.
  '私密项目：通过 Spool 连接的 AI 读不到这里的文件。打包时默认不带正文。':
    'Private project: no AI connected through Spool can read the files here. Packs leave the text out unless you tick it.',
  '从这个项目里去掉（文件本身不动）': 'Remove from this project (the file itself is untouched)',
  // P5 (Ocean 2026-10-05:「改为打包可读和 AI 可读，并且只有鼠标悬浮才显示」).
  '打包可读': 'In packs',
  // DESIGN_PROJECT_FILES §5.1 ① — the standing grant, shown where the file is listed
  // because that is the only place it can be taken back.
  'AI 可读': 'AI can read',
  '关掉之后，AI 想再读它就得重新问你一次。':
    'Turn it off and an AI has to ask you again before it can read this file.',
  '添加文件失败：{msg}': 'Could not add the file: {msg}',
  // P5 — a file hung off one block: that block's number, and the way back onto the project.
  '挂在第 {n} 块上': 'Attached to block {n}',
  '移到项目（不再挂在这一块上，文件还在这个项目里）':
    'Move to the project (no longer attached to this block; the file stays in this project)',
  '给这一块加文件': 'Add a file to this block',
  // P5-3 — deleting blocks that have project files hung off them asks first.
  '要删的块上挂着文件': 'Files are attached to what you are deleting',
  '这些文件要一起从项目里去掉吗？去掉只是 Spool 不再记着它，电脑上的文件不动。':
    'Remove these files from the project too? Spool just stops keeping track of them — the files on your computer are not touched.',
  '留在项目里的话，它们会改成挂在项目上。': 'If you keep them, they stay in the project, attached to the project itself.',
  '留在项目里': 'Keep in project',
  '一起从项目里去掉': 'Remove from project too',
  '这次更新去掉了「附加链接」，你原来加的 {n} 个链接已经删掉了。':
    'This update removed the \u201cattach link\u201d feature. The {n} {n|link you had added has|links you had added have} been deleted.',

  // Digest / feed / misc
  '这个项目没有标记重点。要看完整记录吗？': 'No marked highlights in this project. Browse the full record?',
  '看完整记录': 'View full record',
  '重点': 'Highlights',
  '⌘C 复制后双击': 'Copy with ⌘C, then double-tap',
  '复制之后按': 'Copy, then press',
  '捕捉第一条信息': 'to capture your first piece',
  '捕捉后可以顺手留一句想法；或在下方直接写。':
    'Each capture invites a quick note; or write below.',
  // Empty state without the Input Monitoring grant (DESIGN_FIRST_RUN 拍板点 2) — the
  // draft box is the one path that works with no permission at all.
  '先在下面写一条试试——打字、按 Enter 就存下来了，不需要任何权限。':
    "Try one below — type, press Enter, it's saved. No permission needed.",
  '想在别的 app 里复制就能存？在设置里给捕捉定一个快捷键。':
    'Want to save what you copy in other apps? Pick a capture shortcut in Settings.',
  '想在别的 app 里复制就能存？那一步需要打开输入监控权限。':
    'Want copying in any app to save here? That step needs the Input Monitoring permission.',
  '设置截止日期': 'Set deadline',
  '截止日期': 'Deadline',
  '查看更早的 {n} 条': 'Show {n} earlier {n|block|blocks}',
  'Spool 渲染崩了': 'Spool hit a rendering error',
  '从左侧选一个项目，或按 ⌘N 新建': 'Pick a project on the left, or press ⌘N to create one',
  '{n}天后': 'in {n}d',
  // Thread content size footnote (2026-07-07)
  '{n} 字': '{n} {n|char|chars}',
  '{n} 字 · 内容较多': '{n} {n|char|chars} · getting long',
  '内容过多可能导致打包不准确 — 点击打包，可选择范围':
    'This much content can make packs less accurate — click to pack with a range',
  '全部块内容 + 批注 + 已加入 Pack 的附件文本':
    'All block content + annotations + attachment text included in packs',
  '今天': 'today',
  '明天': 'tomorrow',
  // 首日价值: the one-time line the third capture earns under the sidebar card, in the feed.
  '现在够打一个包了 —— 按 ⌘⇧P 打包，粘给任何 AI 试试。':
    'Enough to pack now — press ⌘⇧P and paste it to any AI.',
  // V2 (WORKPLAN §2.V2) — the reading gestures: the one-time first-run line and the scale
  // rail's readout.
  '块是整条展开的。按 ↓ / ↑ 可以一块一块地看,右边那列刻度是你在第几块。':
    'Blocks open in full. Press ↓ / ↑ to step through them one at a time; the ticks on the right show where you are.',
  '松开，把文件加进这个项目': 'Drop to add the file to this project',
  '今天已专注 {n} 分钟': 'focused {n} min today',
  // ⑧ 手动排版三档（2026-08-27）
  '标题': 'Heading',
  '正文': 'Body',
  '斜体': 'Italic',
  '这一行当标题（比正文大一点）': 'Make this line a heading (a little larger than body)',
  '这一行当正文（去掉标题和斜体）': 'Make this line body text (drops heading and italic)',
  '斜体（划中的那一段，没划就是整行）': 'Italic (the selection, or the whole line)',
  // ③ 长按 ⌥ 直接写笔记（2026-08-27）
  '写点什么…（Enter 保存，Shift+Enter 换行，Esc 放弃）':
    'Write something… (Enter saves, Shift+Enter for a new line, Esc discards)',
  '第 {n} / {total} 块': 'Block {n} of {total}',
  // 查找条（P1B A3，2026-10-01）：在本项目里查找，只留一个数。⚠️ 「处」= occurrence ——
  // 按一次回车走一处，⛔ 别译成 block。
  '在本项目里查找': 'Find in this project',
  '在本项目里查找…': 'Find in this project…',
  '本项目里没有': 'not in this project',
  '本项目 第 {i} / {n} 处': 'this project {i} of {n}',
  '本项目里命中的块': 'Matching blocks in this project',
  '在全部工作区里搜这个词': 'Search all workspaces for this',
  // 刻度上的查找命中 (2026-08-27)。两个词分开，是因为它们回答的是两个问题：对上的是这一块的
  // 正文，还是这个人自己写的那句批注。
  '查找命中': 'match',
  '批注命中': 'note match',
  // 刻度条的悬浮预览：那一块连一个字都没有的时候（只有附件、或者刚建出来）。
  '（这一块没有文字）': '(no text in this block)',
  // V3 二轮 (Ocean 2026-08-25 验收) — the block editing panel.
  '正在编辑这一块 · Esc 放弃': 'Editing this block · Esc to discard',
  // P9D-1: the panel reopened on text that was never saved (Spool quit before 完成).
  '这是上次没点「完成」的字。点「完成」存进去，按 Esc 不要了':
    "You didn't press Done on this last time. Done saves it, Esc throws it away",
  '这是上次没点「完成」的字。这一块后来被改过，点「完成」会用你这一份盖掉；按 Esc 不要了':
    "You didn't press Done on this last time. The block has changed since — Done replaces it with this version; Esc throws it away",
  // P9D-3: said once at launch, until 去看 or × (Spool often starts hidden).
  '〈{title}〉#{seq} 上次没点「完成」，写的字还在':
    "You didn't press Done on “{title}” #{seq} last time — what you wrote is still there",
  '〈{title}〉里有一块上次没点「完成」，写的字还在':
    "You didn't press Done on a block in “{title}” last time — what you wrote is still there",
  '有 {n} 块上次没点「完成」，写的字还在':
    "You didn't press Done on {n} {n|block|blocks} last time — what you wrote is still there",
  '去看': 'Show me',
  'AI 批注 · 你改过': 'AI note · you edited it',
  '改这条 AI 批注（不会变成你写的）': "Edit this AI note (it stays the AI's, not yours)",
  // 旧账 §5-3: dates found inside a block's own text (DateNotices).
  '去看这一块': 'Go to this block',
  '先收起 —— 两个月前、一个月前、一周前各提醒一次':
    'Hide for now — every date is raised at two months, one month and one week out',
  '还有 {n} 个日子在这个项目里': '{n} more {n|date|dates} in this project',
  '逾期{n}天': '{n}d overdue',
  '刚刚': 'just now',
  '{n} 分钟前': '{n} min ago',
  '{n} 小时前': '{n} h ago',
  '{n} 天前': '{n} d ago',

  // Settings
  '设置': 'Settings',
  '通用': 'General',
  '快捷键': 'Shortcuts',
  '高级': 'Advanced',
  '开机启动': 'Launch at login',
  '登录时自动运行,捕捉快捷键随时可用': 'Runs at login so capture shortcuts are always ready',
  '自动提取附件文字内容': 'Auto-extract attachment text',
  'PDF / Word / 纯文本文件被附加时自动读取内容,用于 Pack 输出。完全本地操作,不上传任何数据。':
    'Reads PDF / Word / plain-text attachments for pack output. Fully local, nothing uploaded.',
  'MCP 服务（实验）': 'MCP server (experimental)',
  '让支持 MCP 的 AI 工具（Claude、Cursor 等）直接读取项目打包——从「粘贴」到「零粘贴」。只在本机,不出网。':
    'Lets MCP-capable AI tools (Claude, Cursor, …) pull project packs directly — from paste to zero-paste. Stays on this machine, nothing goes online.',
  '去下载': 'Get it',
  '装好后这里就能一键接入': 'Once installed, one-click connect works here',
  '这一块的编号 — AI 说「#12」指的就是它。点一下定位':
    'This block\u2019s number — when an AI says \u201c#12\u201d, this is what it means. Click to locate it',
  // 2026-08-18 (Ocean, Windows 验收 #4): the MCP page's prose collapsed into one ▸.
  '详细说明：接好后在哪儿说、会改哪些文件':
    'Details: where to ask once connected, and which files hooking up touches',
  '在哪儿说，说什么': 'Where to ask, and what to say',
  '接入会动到哪些文件': 'Which files hooking up touches',
  '每个客户端各自的配置文件（写之前自动备份成 .bak）。另外，接 Codex 和 Claude Code 时，还会往它们的说明文件（~/.codex/AGENTS.md、~/.claude/CLAUDE.md）里补一段：告诉 AI 你说的项目名先来 Spool 查一次，别去改同名的本地文档。删掉 spool:begin 和 spool:end 之间那段就能移除。':
    "Each client's own config file (backed up to .bak first). Hooking up Codex or Claude Code also appends a section to their instruction files (~/.codex/AGENTS.md, ~/.claude/CLAUDE.md) telling the AI to look a project name up in Spool before editing a local document of the same name. Delete everything between spool:begin and spool:end to remove it.",
  'Codex 那份配置是三个东西共用的：ChatGPT 桌面端里的 Codex 对话、Codex CLI、编辑器插件。ChatGPT 的普通对话走的是云端，够不着这台电脑。':
    "That one Codex config serves three things: the Codex conversation in the ChatGPT desktop app, the Codex CLI, and the editor extensions. An ordinary ChatGPT conversation runs in the cloud and cannot reach this machine.",
  'ChatGPT 的普通对话连不上本机——用不了 Spool':
    'An ordinary ChatGPT conversation cannot reach this machine — no Spool there',
  'Visual Studio Code 接完还要点两下': 'Visual Studio Code needs two more clicks',
  '你的 AI 工具不在上面？': 'Your AI tool is not on the list?',
  '复制配置': 'Copy config',
  '复制这段，粘进它自己的 MCP 设置页。': "Copy this and paste it into that tool's own MCP settings page.",
  '还有别的东西连过': 'Something else has connected',
  '在哪儿说：Claude Desktop、ChatGPT 里的 Codex 对话在聊天框里说；Claude Code 在终端里说；Cursor / Visual Studio Code / Windsurf 在编辑器的 AI 面板里说。':
    'Where to ask: in the chat box for Claude Desktop and for a Codex conversation in ChatGPT; in the terminal for Claude Code; in the editor’s AI panel for Cursor / Visual Studio Code / Windsurf.',
  '不用回 Spool 操作——接好后 Spool 只负责把笔记递过去。':
    ' Nothing to do back in Spool — once connected, Spool just hands the notes over.',
  '「帮我复习〈某个项目〉，再考我两个问题」': '"Help me review the ⟨…⟩ project, then quiz me on it"',
  '——读整个项目（get_pack）': ' — reads the whole project (get_pack)',
  '「我最近一周在忙什么？」': '"What have I been working on this week?"',
  '——跨项目简报（get_digest）': ' — cross-project digest (get_digest)',
  '「把刚才这段结论存进〈某个项目〉，批注一句为什么重要」':
    '"File this conclusion into ⟨…⟩, with a note on why it matters"',
  '——归档（add_block，需允许 AI 写入）': ' — archives it (add_block; needs AI writes on)',
  '「这个主题我记在哪个项目？」': '"Which project did I file this topic under?"',
  '——全库检索（search_blocks）': ' — library-wide search (search_blocks)',
  '「帮我看看有没有重复收藏的内容」': '"Check whether I captured anything twice"',
  '——查重报告（find_similar_blocks）': ' — duplicate report (find_similar_blocks)',
  '「给我的思簿做个体检」': '"Give my library a checkup"',
  '——数据卫生报告（check_library）': ' — hygiene report (check_library)',
  '允许 AI 写入（实验）': 'Allow AI writes (experimental)',
  'AI 可新建项目、向项目追加信息块。写入的块始终带来源标注（如 Claude · MCP），不会伪装成你写的。':
    'AI can create projects and append blocks. Written blocks always carry a source label (e.g. Claude · MCP) — never disguised as your own writing.',
  '解析可执行路径…': 'Resolving executable path…',
  '✓ 已接入': '✓ Connected',
  '已写入 — 重启后生效': 'Written — restart the client',
  '路径已变': 'Path changed',
  '还没连上过': 'never connected',
  '跟进用的': 'Follow-up uses',
  'MCP 没开': 'MCP is off',
  '还没有 AI 连过': 'No AI has connected yet',
  // 2026-08-12 — the one client row whose product name covers two different capabilities.
  // "Codex" alone is accurate and unfindable; this is what keeps the word ChatGPT on the row
  // while saying which half of it works.
  // 2026-08-17 (Ocean, Windows 验收): the badge said 已接入 and the AI panel still could not
  // see Spool — every client reads its config at launch, and VS Code additionally refuses to
  // start a server that appeared while it was not looking. These say what is left to do.
  '{name}：开一个新的终端窗口，接上的是新开的那个。':
    '{name}: open a NEW terminal window — that is the one that will be connected.',
  '{name}：完全退出再打开（不是关窗口，是退出整个程序）。':
    '{name}: quit it completely and reopen (quit the app, not just the window).',
  '{name}：完全退出再打开。要是 AI 面板里还看不到 Spool——按 ⌘⇧P，输入 MCP: List Servers，选 spool，点 Start Server。':
    '{name}: quit it completely and reopen. If the AI panel still cannot see Spool — press ⌘⇧P, type MCP: List Servers, pick spool, click Start Server.',
  '把 Visual Studio Code 整个退出，再打开。': 'Quit Visual Studio Code completely, then reopen it.',
  '打开右边的 AI 面板（Copilot Chat），把模式切成 Agent。':
    'Open the AI panel (Copilot Chat) and switch it to Agent mode.',
  '问一句「我在 spool 里有哪些项目？」——列得出来就成了，下面几步不用做。':
    'Ask it “what projects do I have in spool?” — if it lists them you are done; skip the rest.',
  '它要是不知道 Spool：按 ⌘⇧P，输入 MCP: List Servers，选 spool，点 Start Server。':
    'If it does not know Spool: press ⌘⇧P, type MCP: List Servers, pick spool, click Start Server.',
  '还是不行：再按 ⌘⇧P，输入 Developer: Reload Window。':
    'Still nothing: press ⌘⇧P again and run Developer: Reload Window.',
  '为什么要这两下：VS Code 不会自己去跑一个刚冒出来的 MCP 服务，得你点头一次。这一步 Spool 替不了你。':
    'Why the extra clicks: VS Code will not start an MCP server that appeared while it was not looking until you say so once. Spool cannot do that part for you.',
  '未检测到': 'Not found',
  '写入中…': 'Writing…',
  '更新配置': 'Update config',
  '一键接入': 'Connect',
  '当前是开发构建 — 安装正式版后需重新接入': 'This is a dev build — reconnect after installing the release app',
  '文件夹名': 'Folder name',
  // 换机器 — 导出/导入整个库 (DESIGN_LIBRARY_TRANSFER)
  '换机器': 'Moving to another machine',
  '导出整个库': 'Export the whole library',
  '存成一个文件,换机器的时候用它把东西带过去':
    'Saves everything to one file — carry it to the other machine and import it there.',
  '导出中…': 'Exporting…',
  '导出': 'Export',
  '导入一个库': 'Import a library',
  '把另一台机器导出的文件合并进来,这台机器上现有的东西一条都不会被改':
    'Merges a library exported elsewhere into this one. Nothing already here is changed.',
  '导入中…': 'Importing…',
  '导入': 'Import',
  '已导出,{size}': 'Exported, {size}',
  '带进来 {workspaces} 个工作区、{threads} 个项目、{blocks} 条信息':
    'Brought in {workspaces} {workspaces|workspace|workspaces}, {threads} {threads|project|projects}, {blocks} {blocks|block|blocks}',
  '这个文件里的东西,这台机器上已经都有了': 'Everything in that file was already on this machine',
  '有 {n} 条这台机器上已经有了,跳过了': '{n} {n|row was|rows were} already here and {n|was|were} skipped',
  '有 {n} 个文件在这台机器上找不到 —— 文字都还在,只是点开会失败':
    "{n} {n|file is|files are} not on this machine — {n|its|their} text came across; only opening the file will fail",
  '重新载入,看带进来的东西': 'Reload to see what arrived',
  '这就是这台机器上正在用的那个库': 'That is the library this machine is already using',
  '这个文件不是 Spool 的库': 'That file is not a Spool library',
  '这份库来自更新的 Spool(v{theirs}),这台机器上的只认到 v{ours},请先更新 Spool':
    'That library comes from a newer Spool (v{theirs}); this one only understands v{ours}. Update Spool first.',
  '没做成,这台机器上的库没有被改动': "That didn't go through — the library on this machine is unchanged",
  '清除所有数据': 'Clear all data',
  '删除全部工作区、项目与信息块,不可恢复': 'Deletes every workspace, project and block. Irreversible.',
  '确认清除': 'Confirm clear',
  '清除中…': 'Clearing…',
  '清除': 'Clear',

  // 2026-08-18 (Ocean, Windows 验收 #1) — the one-time card on the first ✕. Windows only;
  // components/CloseToTrayHint has the reasoning, including why the drag is the user's step.
  'Spool 没有退出': 'Spool is still running',
  '它还在后台跑着——捕捉快捷键要它活着才能用。':
    'It keeps running in the background — the capture shortcut needs it alive.',
  '图标在屏幕右下角的 ∧ 里面。把它拖到任务栏上，以后就一直看得见了。':
    'Its icon is under the ∧ at the bottom-right of your screen. Drag it onto the taskbar and it will stay in sight.',
  '要它回来：单击那个图标。要真的退出：右键那个图标 → 退出。':
    'To bring it back: click that icon. To really quit: right-click it → Quit.',
  '知道了': 'Got it',
  // 撤销确认卡片上的动作名（overlay/CaptureOverlay UNDO_OP_LABEL）。2026-08-18 新增 'create'
  // —— 自己在输入框里写下的一块，跟「捕获」是两回事。
  '写下的一条': 'the line you wrote',
  // 2026-10-01 新增 'workspace_archive'（右键工作区 →「归档」）。⚠️ i18n-check 看不见常量表，这一条是手加的。
  '归档工作区': 'Archive workspace',
  // P10-3 新增 'review_action'（周回顾卡片上点了一个建议动作）。同样是手加的。
  '周回顾里点的一步': 'a step from the weekly review',
  '界面语言。切换立即生效。': 'UI language. Takes effect immediately.',
  // 情人节限定版 (2026-08-19) — the appearance switch, and the break card the theme brings with
  // it. Ocean: 「中英文都支持」.
  '外观': 'Appearance',
  // P9B-1 深浅色
  '深浅': 'Light or dark',
  '跟随系统': 'Match system',
  '浅色': 'Light',
  '深色': 'Dark',
  '跟着电脑的深浅色走，或者固定一种。切换立即生效。': 'Follow your computer, or pick one. Takes effect at once.',
  '配色、标题字体和背景。切换立即生效，不影响你存的东西。':
    'Colours, title face and background. Takes effect immediately; nothing you saved is touched.',
  '经典': 'Classic',
  '情人节': "Valentine's",
  // 正文字号三档 (2026-08-27)。三个档位是一把尺子上的刻度，英文也保持一个词。
  '正文字号': 'Block text size',
  '只改块里的正文和批注，侧边栏和菜单不变。切换立即生效。':
    'Changes the text and notes inside blocks only — sidebar and menus stay as they are. Takes effect immediately.',
  '小': 'Small',
  '中': 'Medium',
  '大': 'Large',
  // 休息提醒 (2026-08-19 second pass) — the lock, the sidebar clock and the Settings section.
  // ⚠️ 「歇一会儿」 and not 「休息提醒」 on the lock itself: it speaks to the person, it does not
  // name a feature. The feature is named only in Settings, where a name is what you look for.
  '歇一会儿': 'Take a break',
  '你已经连着专注 {n} 分钟了。站起来活动一下——走两步，喝口水，看看窗外。':
    "You've been focused for {n} {n|minute|minutes} straight. Get up and move — walk a bit, get some water, look out a window.",
  // The one sentence out of the study that answers the objection people actually have.
  '「活动 5 分钟，心情会变好、疲劳会减轻，而工作效率并不会因此下降。」':
    '\u201cFive minutes of movement lifts your mood and eases fatigue \u2014 and your output does not drop for it.\u201d',
  '——《英国运动医学杂志》2026 年，近两万人的真实世界研究':
    '\u2014 British Journal of Sports Medicine, 2026; a real-world study of nearly 20,000 adults',
  '结束休息，继续工作': 'End the break, back to work',
  '倒计时走完，它会自己解开': 'It unlocks itself when the countdown runs out',
  // 休息提醒的浮窗 (Ocean 2026-08-22) — it floats over whatever app the user is in, so it
  // says the number rather than 「时间到了」: a card that interrupts has to be worth the
  // interruption in its first line.
  '已经专注 {n} 分钟了，起来动一动': "That's {n} {n|minute|minutes} straight — get up and move",
  '点一下回到 Spool 开始休息': 'Click to go back to Spool and start the break',
  '这次不休息': 'Skip this one',
  '{n} 分钟后歇一会儿': 'Break in {n} min',
  '休息提醒': 'Break reminder',
  '连续工作到点，窗口会锁上 5 分钟，提醒你站起来活动一下。两种外观都有。':
    'After a stretch of unbroken work the window locks for 5 minutes to get you up and moving. Available in both appearances.',
  '连续工作多久提醒一次': 'Remind me after',
  '休息固定 5 分钟——研究里三种节奏都是 5 分钟，变的只有工作时长。':
    'The break is always 5 minutes — all three schedules in the study used 5; only the work interval changed.',
  '{n} 分钟': '{n} min',
  '（推荐）': ' (recommended)',
  '为什么是 60 分钟：近两万人的研究怎么说':
    'Why 60 minutes: what a study of nearly 20,000 people found',
  '发表于 2026 年最新一期《英国运动医学杂志》上的一项研究，让近两万名成年人在真实的工作环境里试了三种节奏：每 30、60 或 120 分钟起来活动 5 分钟。':
    'A study in the latest 2026 issue of the British Journal of Sports Medicine had nearly 20,000 adults try three rhythms in their real working environments: 5 minutes of movement every 30, 60 or 120 minutes.',
  '结果是：30 分钟一次在减轻疲劳上效果最强，但在实际工作中往往让人觉得太频繁、难以长年坚持。综合「提升心情、缓解疲劳」与「保持工作效率不下降」这两个维度，每 60 分钟活动 5 分钟被证明是最能被大众接受、也最能长期做下去的「黄金频率」。':
    'The finding: breaking every 30 minutes relieved fatigue most strongly, but in real work it felt too frequent for people to keep up year after year. Weighing both \u201cbetter mood, less fatigue\u201d and \u201cno drop in productivity\u201d, 5 minutes of movement every 60 minutes proved to be the \u201cgolden frequency\u201d — the one most people accept and can sustain.',

  // DESIGN_AI_ENGINE §1.4 / §3 / §7 — the on-machine engine slot (claude or codex).
  // 2026-08-18 (Ocean): the resting line names the product, not the executable — see
  // The local engine's status line (AiSetup/LocalEngine since P9T).
  '✓ 已连接 {name}': '✓ Connected to {name}',
  '✓ 已连接 {name}（还装了另外 {n} 个）': '✓ Connected to {name} ({n} more installed)',
  '装 Claude Code': 'Get Claude Code',
  '装 Codex': 'Get Codex',
  // DESIGN_AI_ENGINE §7.8 — measured, not hedged: 20 requests per model per day, and one
  // follow-up run spends all of them. Per §7.4 the word 免费 never stands alone.
  'Gemini 免费额度按模型分开算，每个每天大约 20 次。用完了换一个模型还能接着跑。':
    "Gemini's free allowance is counted per model — about 20 runs a day each. When one is used up, switching model gets you going again.",
  '联网搜索这一项 Gemini CLI 跑不了——它的免费额度一次跟进就用完了。换成 Claude Code 或 Codex 才有。':
    'The Gemini CLI cannot carry a web follow-up — one run uses up its whole free allowance. Switch to Claude Code or Codex for this one.',
  '单次最长运行时间': 'Time limit per run',
  '超过就停下（已经写进去的块会留着——Spool 只追加，不回滚）。上限 10 分钟。':
    'Stops when it runs over. Blocks already written stay — Spool only ever appends, it never rolls back. 10 minutes maximum.',
  '分钟': 'min',
  '让 AI 维护': 'Let AI maintain',
  // Ocean 2026-08-06 深夜: 「让所有功能变得精明扼要」— the action names are one word each
  // now. They also read correctly inside the running pill ('{action}中' → 「压缩中」).
  // ⚠️ These are LABELS only. The MCP tool / prompt names (distill, thread_health,
  // weekly_review) and the `engine_runs.action` values are unchanged — those are contracts
  // other clients read, not words the user picked the action by.
  '压缩': 'Compress',
  '去重': 'Dedupe',
  '周回顾': 'Weekly review',
  // P9B-3 周回顾顶上的「活动」(Ocean 第 13 条：中文「活动」、英文 Activity)
  '活动': 'Activity',
  '平均每天专注': 'Average focus per day',
  '小时': 'h',
  '每天专注多久': 'Focus per day',
  '没有记录': 'no record',
  '还没到': 'still to come',
  '捕捉的': 'Captured',
  '自己写的': 'Written by you',
  'AI 写回的': 'Written back by AI',
  '捕捉的 {a} · 自己写的 {b} · AI 写回的 {c}': 'Captured {a} · Written by you {b} · Written back by AI {c}',
  '这一周还没有加过块。': 'No blocks added this week.',
  '另外 {n} 个项目': '{n} more {n|project|projects}',
  '到期：': 'Due: ',
  '专注时间 = 你在电脑前（15 分钟内动过键盘或鼠标）的时间，和休息提醒是同一个计时；不是在某个项目上花的时间。':
    'Focus time = time at the computer (keyboard or mouse used within 15 minutes) — the same clock as the break reminder. It is not time spent on any one project.',
  // 织布（Ocean 2026-10-17 选的 B）—— 左栏那一小块、底部的柜子、周回顾里那一节。
  // ⚠️ No plural forms in this dictionary, so the English is written around the count
  // («Stitches today: 3») rather than in front of a noun that would need one.
  '打开柜子': 'Open the cupboard',
  '今天织了 {n} 针': 'Stitches today: {n}',
  // The left-rail card keeps each line on one line (KnitPanel `Fact`), so this has to fit
  // ~160px of Geist 13px: «{n} more stitches to a new patch» ran past the card's border.
  '再织 {n} 针就多一块布': 'Stitches to next patch: {n}',
  '攒了 {n} 块布': 'Patches put by: {n}',
  '下一件：{item}': 'Next: {item}',
  '柜子织满了': 'Cupboard is full',
  '柜子': 'Cupboard',
  '合上柜子': 'Close the cupboard',
  '合上': 'Close',
  '手里有 {n} 块布 · 一共织好 {m} 块': 'Patches in hand: {n} · knitted in all: {m}',
  '{d} 织成': 'made {d}',
  '要 {n} 块布': 'Takes {n} {n|patch|patches}',
  '还差 {n} 块布': '{n} {n|patch|patches} short',
  '织成{item}': 'Knit the {item}',
  '一针 = 你自己的一块（捕捉的或自己写的，AI 写的不算）；{n} 针织成一块布。攒够了布，就能织下一件。':
    'One stitch = one block of your own (captured or written by you; blocks written by an AI do not count). {n} {n|stitch makes|stitches make} a patch. Put by enough patches and you can knit the next thing.',
  // 柜子里的东西，按难度四层（入门 / 简单 / 中级 / 熟练 —— 毛线行业通用的四档）。
  '入门': 'Beginner',
  '简单': 'Easy',
  '中级': 'Intermediate',
  '熟练': 'Experienced',
  '洗碗布': 'dishcloth',
  '杯垫': 'coaster',
  '书签': 'bookmark',
  '发带': 'headband',
  '围巾': 'scarf',
  '抱枕套': 'cushion cover',
  '袖套': 'arm warmers',
  '围脖': 'cowl',
  '网兜': 'market bag',
  '婴儿毯': 'baby blanket',
  '茶壶套': 'tea cosy',
  '毛线帽': 'beanie',
  '手套': 'mittens',
  '袜子': 'socks',
  '麻花围巾': 'cable scarf',
  '拖鞋': 'slippers',
  '小熊玩偶': 'teddy bear',
  '菱格背心': 'argyle vest',
  '提花帽': 'colourwork hat',
  '开衫': 'cardigan',
  '蕾丝披肩': 'lace shawl',
  '麻花毛衣': 'cable sweater',
  '费尔岛毛衣': 'Fair Isle sweater',
  '拼花毯': 'patchwork blanket',
  '织成了{item}，放进柜子里了。': 'Knitted the {item} and put it in the cupboard.',
  '没存上，{item}没有织成。': 'Could not save — the {item} was not knitted.',
  '这一周织的布': 'Knitted this week',
  '这周织了 {n} 针，织好 {m} 块布': 'Knitted this week: {n} {n|stitch|stitches}, {m} {m|patch|patches}',
  '织成了': 'made',
  // DESIGN_FOLLOW_UP §3.2/§3.3 — the follow-up brief and the one action that goes outside.
  '跟进': 'Follow up',
  // §11.2-E (Ocean 2026-08-11): it used to call itself 「起草跟进目标」, which reads like
  // paperwork. Same mechanism, named after what it is FOR — the AI reads the project and
  // says what is still open.
  '找出还没解决的问题': 'Find what is still unresolved',
  '这个项目跟进什么': 'What should this project watch?',
  '让 AI 看看还缺什么': 'Let the AI see what is missing',
  'AI 在读这个项目…': 'The AI is reading this project…',
  '这一步只读你库里的东西，不联网。': 'This step only reads your library. It does not go online.',
  // 2026-08-18 (Ocean, Windows 验收 #5): what replaces the drafting button when there is no
  // local CLI — the list is not an engine feature, so its absence needs naming, not hiding.
  '这台电脑上没有本机 AI 引擎，所以 Spool 自己不会去查这几行。接了 MCP 的 AI（Claude、ChatGPT 里的 Codex 等）读得到它们，也能替你加一条、结束一条。':
    'No AI engine on this machine, so Spool will not go and check these lines itself. The AI you connected over MCP (Claude, Codex inside ChatGPT, …) can read them, add one, and close one for you.',
  '存不下来：{msg}': 'Could not save: {msg}',
  '跟进：提了 {n} 条待你过目': 'Follow up: {n} {n|item|items} waiting for you',
  '跟进：这次没有新东西': 'Follow up: nothing new this time',
  '跟进：提了 {n} 条待你过目，另有 {m} 条要你定（在右边）':
    'Follow up: {n} {n|item|items} waiting for you, and {m} for you to decide (on the right)',
  '跟进：有 {n} 条要你定，在右边': 'Follow up: {n} for you to decide, on the right',

  // M2 §1.2 — the running pill, and what the queue behind it says.
  '{action}中': '{action} running',
  '{action}中 · 还排着 {n} 个': '{action} running · {n} waiting',
  '点一下停下来（已经写进去的块会留着）':
    'Click to stop. Blocks already written stay — Spool only ever appends.',
  // 2026-08-25 —— 周回顾那一屏自己的停止键（它不挂右边栏,LiveRun 够不着）。
  '点一下停下来（停了不能续跑，再点就是从头再来）':
    'Click to stop. A stopped review cannot resume — the next click starts it over.',
  '这条脉络已经排上了，等它跑完': 'This project is already in the queue — let it finish',
  // §1.3 — how a finished run reports itself.
  '{action}：AI 归档了 {n} 块': '{action}: the AI filed {n} {n|block|blocks}',
  '{action}：跑完了，没有新增块': '{action}: finished, nothing new was written',
  '已停止 {action}': 'Stopped {action}',
  '已停止 {action}；已经写进去的 {n} 块留着（Spool 只追加，不回滚）':
    'Stopped {action}. The {n} {n|block|blocks} already written {n|stays|stay} — Spool only appends, it never rolls back.',
  '{action} 没跑成': '{action} did not run',
  '{action} 没跑完；已经写进去的 {n} 块留着':
    '{action} did not finish. The {n} {n|block|blocks} already written {n|stays|stay}.',
  // '详情' already has a key above (the permission banner's).
  '收起详情': 'Hide details',

  // DESIGN_AI_ENGINE M3 — the "AI 活动" fold.
  'AI 活动': 'AI activity',
  '{source} · {when} · {n} 块': '{source} · {when} · {n} {n|block|blocks}',
  '归档了 {n} 块': 'filed {n} {n|block|blocks}',
  '没有新增块': 'nothing new',
  '被你停下了': 'you stopped it',
  '没跑成': 'did not run',
  '跳到这一块': 'Jump to this block',

  // DESIGN_MCP_WRITE_ROLE §4.3 — the review screen for AI proposals.
  'AI 提了 {n} 条待你过目（还没进你的库）':
    '{n} {n|item|items} an AI proposed, waiting for you — not in your library yet',
  'AI 提的，等你过目': 'Proposed by an AI, waiting for you',
  '这些还没进你的库。你点头才存，点「都不要」就当没发生过。':
    'None of this is in your library yet. It is stored only if you say yes; "No thanks" makes it as if it never happened.',
  '没有待你过目的。': 'Nothing waiting for you.',
  '{client} 提了 {n} 条': '{client} proposed {n} {n|item|items}',
  '{n} 天后作废': 'void in {n}d',
  '原文 — 会存进〈{title}〉，来源标着「{source}」':
    'Original passage — stored in ‹{title}›, labelled “{source}”',
  // §4.4-bis: the second half of the passage block's source label. Not decoration — it is
  // what tells a model reading the pack that these are the user's words, not the AI's.
  '用户原文': "user's own passage",
  '下面每条都会标注「出自这段」。这段本身也算一块。':
    'Each item below will cite this passage. The passage itself counts as one block too.',
  '进〈{title}〉': 'into ‹{title}›',
  // v14 (§9.3 拍板甲): approving this item also marks one point in an existing block as
  // corrected. The old block keeps its text and stays in every pack — but the user is
  // agreeing to something beyond "store this", so the screen has to say so.
  // ⭐ S6（2026-08-24，Ocean 选乙）：审阅面上引文和更正正文并排摆。
  '会在旧块里划出这一段': 'Will mark this span in the older block',
  '这条更正说的是': 'What this correction says',
  '两边对着看：左边划出的那一段，是不是正好就是右边更正的那一点？划宽了，没被更正的话也会跟着标上。':
    'Read the two side by side: is the span on the left exactly the point being corrected on the right? Mark too wide, and sentences nobody corrected get flagged too.',
  '更正已有的一块': 'corrects an existing block',
  '都存进去（{n} 块）': '{n|Store this block|Store all {n} blocks}',
  '存这 {n} 块': '{n|Store this block|Store these {n} blocks}',
  '都不要': 'No thanks',
  '直接扔掉，不留痕迹': 'Throws it away and leaves no trace',
  '{n} 批已过期（超过 7 天没处理），已经作废。':
    '{n} {n|batch|batches} expired after 7 days without review, and {n|is|are} void.',
  '清掉': 'Clear',
  '存进去了 {n} 块': 'Stored {n} {n|block|blocks}',
  '存不进去：{msg}': 'Could not store: {msg}',
  // DESIGN_PROJECT_FILES §3.4 — an AI asking to read files the user put in a project.
  '{client} 想读〈{title}〉里的 {n} 个文件': '{client} wants to read {n} {n|file|files} in ‹{title}›',
  '它说要干什么': 'What it says it needs them for',
  '答应了就是长期的：以后它随时能读这几个文件。要收回，去这个项目右边的「项目文件」里点掉那一行。':
    'Saying yes is standing permission: it can read these files from now on. To take it back, untick the file under “Project files” on the right of this project.',
  '可以读': 'Let it read them',
  '不给': 'No',
  '{n} 个文件现在 AI 可以读了。随时可以在项目文件那一栏点掉。':
    '{n} {n|file is|files are} now readable by an AI. You can untick {n|it|them} under Project files at any time.',
  '没能打开权限：{msg}': 'Could not grant it: {msg}',
  // P6-3 — an AI proposing a file from the user's computer: attach it, or a newer version of one.
  '{client} 提议把一个文件挂进〈{title}〉': '{client} proposes attaching a file to ‹{title}›',
  '{client} 提议用新版本取代〈{title}〉里的「{old}」':
    '{client} proposes a newer version to replace “{old}” in ‹{title}›',
  '它说为什么': 'Why, in its words',
  // P15-4 — the capture-target switcher (double-tap ⇧ / Shift).
  '双击 ⇧ 切换捕捉目标': 'Double-tap ⇧ to switch the capture target',
  '双击 Shift 切换捕捉目标': 'Double-tap Shift to switch the capture target',
  '在哪个软件里都行：鼠标指针那儿弹出项目列表，滚轮换，点一行或点外面就定了。PyCharm 这类软件也用双击 Shift 开搜索，撞了就关掉它。':
    'Works in any app: a list of your projects opens at the mouse pointer — scroll to change, click one or click anywhere outside to settle. Apps like PyCharm also open search on a double Shift; if they clash, turn this off.',
  '捕捉到哪个项目': 'Capture into',
  '还没有没完成的项目': 'No unfinished projects yet',
  '私密': 'Private',
  '现在': 'now',
  '滚轮换项目 · 点一行，或点外面完成': 'Scroll to change · click one, or click outside to finish',
  // P15-2 — an AI proposing to link a workspace to a folder, or to swap a linked workspace's state files.
  '{client} 提议换工作区「{ws}」的现状文件': '{client} proposes new state files for the workspace “{ws}”',
  '{client} 提议把工作区「{ws}」连到一个文件夹': '{client} proposes linking the workspace “{ws}” to a folder',
  '现在读：': 'Reads now: ',
  '（没有）': '(none)',
  '换成：': 'Change to: ',
  '现状文件：': 'State files: ',
  '主项目：': 'Main project: ',
  '「{ws}」现在没连着这个文件夹了，这条提议用不上了。':
    '“{ws}” is no longer linked to this folder, so this proposal no longer applies.',
  '「{ws}」现在已经连着 {path} 了，这条提议用不上了。':
    '“{ws}” is already linked to {path} now, so this proposal no longer applies.',
  '同意之后 Spool 改读这几份，文件夹里 SPOOL.md 的 Spool 那一段跟着更新。':
    'Approve and Spool reads these files instead; Spool’s own section of the folder’s SPOOL.md is updated to match.',
  '点「去连接…」打开平常连文件夹的那几步：Spool 会在这个文件夹最外面放一份 SPOOL.md；git、CLAUDE.md / AGENTS.md 那两步由你选。现状文件按它说的先勾好，你可以改。走完最后一步才连上。':
    '“Link…” opens the usual steps for linking a folder: Spool puts a SPOOL.md at the top of this folder; the git and CLAUDE.md / AGENTS.md steps are your choice. The state files start ticked as it suggested, and you can change them. Nothing is linked until the last step.',
  '换成这几份': 'Use these',
  '去连接…': 'Link…',
  '「{ws}」现在没连着这个文件夹了，没有换。': '“{ws}” is no longer linked to this folder; nothing was changed.',
  '「{ws}」的现状文件换好了。': 'The state files of “{ws}” are changed.',
  '同意之后挂进这个项目，AI 也能读到里面的文字（右栏随时能关）。':
    'Approve and it is attached to this project, and an AI can read its text too (you can turn that off in the right panel at any time).',
  '同意之后挂到第 {n} 块上，AI 也能读到里面的文字（右栏随时能关）。':
    'Approve and it is attached to block {n}, and an AI can read its text too (you can turn that off in the right panel at any time).',
  '原来要挂的那一块已经删了。同意之后挂在这个项目上，AI 也能读到里面的文字（右栏随时能关）。':
    'The block it was meant for has been deleted. Approve and it is attached to this project instead, and an AI can read its text too (you can turn that off in the right panel at any time).',
  '同意之后新版挂在旧版原来的位置，AI 也能读到里面的文字（右栏随时能关）。旧版不删，收在新版下面。':
    'Approve and the new version takes the old one’s place, and an AI can read its text too (you can turn that off in the right panel at any time). The old version is kept, folded under the new one.',
  '同意': 'Approve',
  '不同意': 'Decline',
  '挂上了「{name}」。': 'Attached “{name}”.',
  '挂上了「{name}」。原来那一块已经删了，所以挂在项目上。':
    'Attached “{name}”. The block it was meant for had been deleted, so it is on the project.',
  // P9H-3 (DISCOVERED-20261016-4): the block went to another project (a split, a move) — the file follows it.
  '那一块已经挪到〈{title}〉了。同意之后挂到〈{title}〉第 {n} 块上，AI 也能读到里面的文字（右栏随时能关）。':
    'That block has moved to ‹{title}›. Approve and it is attached to block {n} of ‹{title}›, and an AI can read its text too (you can turn that off in the right panel at any time).',
  '挂上了「{name}」，在〈{title}〉里 —— 那一块挪到那儿了。': 'Attached “{name}” in ‹{title}› — the block it was meant for moved there.',
  '「{name}」换上了，旧版「{old}」收在它下面。': '“{name}” is in place; the old “{old}” is folded under it.',
  '「{name}」已经在这个项目里了，没有重复挂。': '“{name}” is already in this project, so it was not added twice.',
  '找不到「{name}」了（挪走了，或者外接盘没插上），没有挂上。':
    'Could not find “{name}” any more (moved, or on a drive that is not plugged in), so nothing was attached.',
  '这条提议说的东西已经不在了，清掉了。': 'What this proposal was about is no longer there, so it was cleared.',
  '没能挂上：{msg}': 'Could not attach it: {msg}',
  // P6-4 — the right rail: a file an AI proposed and the user approved, and older versions.
  '{name} 提议、你同意的': '{name} proposed it, you approved',
  '以前的版本（{n} 个）': 'Earlier versions ({n})',
  '被取代于 {time}': 'Replaced {time}',
  // P9G-3 (Ocean 2026-10-16) — an AI proposing to split a long project into sub-projects.
  '{client} 提议把〈{title}〉拆成 {n} 个子项目': '{client} proposes splitting ‹{title}› into {n} sub-projects',
  '子项目 {n}': 'Sub-project {n}',
  '子项目名': 'Sub-project name',
  'AI 写的一句：{s}': 'The AI’s one line: {s}',
  '这一组没有块，拆的时候不会建这个子项目。': 'No blocks in this group — this sub-project will not be created.',
  '留在〈{title}〉的块（{n}）': 'Blocks staying in ‹{title}› ({n})',
  '留在原项目': 'Stays in the original',
  '去哪': 'Where it goes',
  '项目文件（没挂在某一块上的）': 'Project files (not on a block)',
  '跟进的事': 'Things this project watches',
  '#{a} 和 #{b} 分开之后，#{b} 那句话上的底色记号会没（两块都还在）。':
    'Once #{a} and #{b} are apart, the highlighted sentence in #{b} loses its mark (both blocks stay).',
  '#{a} 和 #{b} 分开之后在两个项目里，「已被整条取代」那一行照样点得过去。':
    'Once apart, #{a} and #{b} sit in two projects; the “Replaced by” line still takes you across.',
  '拆分之后：每一组在同一个工作区里建成一个子项目，块连同编号、挂在块上的文件和图片一起挪过去；〈{title}〉名字不变，里面留一块总览，链接到每个子项目。按 ⌘Z 能一次撤回。':
    'On Split, each group becomes a sub-project in the same workspace, and its blocks move there with their numbers, their files and their pictures. ‹{title}› keeps its name and gets one overview block linking to each sub-project. Press ⌘Z to undo it all at once.',
  '拆分（{n} 个子项目）': 'Split ({n} sub-projects)',
  '不拆': 'Don’t split',
  '拆成了 {n} 个子项目。按 ⌘Z 能一次撤回。': 'Split into {n} sub-projects. Press ⌘Z to undo it all at once.',
  '这条提议说的项目已经不在了，清掉了。': 'The project this proposal was about is no longer there, so it was cleared.',
  '每一组都没有块，没有拆。': 'No group has any blocks, so nothing was split.',
  // P9G follow-up (Ocean 2026-10-16): a finished project is reopened before it is split.
  '〈{title}〉已经完成了。要拆，先打开它、点项目头上的「重新打开」，再回来点「拆分」。':
    '‹{title}› is finished. To split it, open it and press “Reopen” in the project header first, then come back and press Split.',
  '〈{title}〉已经完成了，没有拆。要拆先重新打开它。': '‹{title}› is finished, so nothing was split. Reopen it first to split it.',
  '没能拆完：{msg}。已经挪过去的，按 ⌘Z 能撤回。': 'The split did not finish: {msg}. Press ⌘Z to undo what had already moved.',
  // The overview block the split leaves in the original project — user data once written, in the
  // language of the moment it was written (like the tutorial).
  '这个项目在 {date} 拆成了 {n} 个子项目：{list}': 'This project was split into {n} sub-projects on {date}: {list}',
  '〈{title}〉': '‹{title}›',
  '、': ', ',
  // P9H-1 (DISCOVERED-20261015-4): the composer keeps the words when the library write fails.
  '没存上，字还在输入框里。': 'That did not save. Your text is still in the box.',

  // DESIGN_FOLLOW_UP §8.4 — an AI proposing ONE line for a project's follow-up list. This is
  // approval of a line that will tell the NEXT conversation what to go looking for, so it is
  // read one at a time rather than as a rewrite of the whole list.
  '{client} 想给〈{title}〉加一条要跟进的': '{client} wants to add something for ‹{title}› to watch',
  '加进去之后是「永久跟进」，不会因为查到一次答案就消失。想改去项目里的「这个项目跟进什么」。':
    'Once added, this is watched for good — answering it once does not retire it. To edit it later, open “What should this project watch?” inside the project.',
  '加进去之后，AI 查到答案就会把它收起来——收起来还看得见，也能再打开。':
    'Once added, an AI can put it away as soon as it has an answer — put away is still visible, and can be reopened.',
  '加进去': 'Add it',
  '不用': 'No thanks',
  '加进跟进清单了': 'Added to the follow-up list',

  // §8.2 / §8.7 — the follow-up list itself: one list, two kinds of line.
  '一行一件事，AI 以后就照这几行去查。「单次跟进」查到答案就结束；「永久跟进」会一直查下去，只有你能结束。':
    'One thing per line — follow-ups search by these. A one-off ends once it is answered; a permanent one keeps being checked, and only you can end it.',
  '还没定。写一条要跟进的，之后 AI 才知道该去查什么。':
    'Nothing yet. Write one thing to watch, so an AI knows what to go and check.',
  '再加一条。比如：我在用的这个工具出没出新版本，有没有不兼容的改动。':
    'Add one more. For example: whether the tool I depend on has shipped a new version, and whether anything in it breaks.',
  '加上': 'Add',
  '回车＝加一条；⇧回车在同一条里换行。': 'Enter adds it; ⇧Enter breaks a line inside one.',
  'AI 加了 {n} 条，你可以改也可以删': 'The AI added {n} {n|line|lines} — edit or delete {n|it|any of them}',
  // The kind picker. Both options are always on screen: a lone chip naming the current one
  // reads as a label rather than a control (Ocean 2026-08-17).
  '这一条跟进到什么时候': 'How long to follow this one up',
  '单次跟进': 'One-off',
  '永久跟进': 'Permanent',
  '查到答案就结束——AI 替你查到了，也可以替你结束它':
    'Ends once it is answered — an AI that finds the answer may end it for you',
  '一直查下去。AI 结束不了它，只有你能':
    'Checked for good. An AI can never end this one — only you can',
  '已解决': 'Solved',
  '结束跟进': 'Stop following',
  '这条已经有答案了，收进下面「不再跟进的」，随时能重新跟进':
    'This one has its answer — files it under “no longer followed”, and you can pick it back up any time',
  '不用再跟进了，收进下面「不再跟进的」，随时能重新跟进':
    'No longer worth following — files it under “no longer followed”, and you can pick it back up any time',
  '不跟进这个了，直接删掉': 'Stop watching this — delete it',
  '删掉了': 'Deleted',
  '收起不再跟进的': 'Hide the ones no longer followed',
  '不再跟进的（{n}）': 'No longer followed ({n})',
  '重新跟进': 'Follow it again',


  // Capture overlay / undo card
  '剪贴板为空 — 先按 ⌘C 复制要捕捉的内容，再双击 ⌥': 'Clipboard is empty — copy something with ⌘C first, then double-tap ⌥',
  '剪贴板为空 — 先按 Ctrl+C 复制要捕捉的内容，再双击 Ctrl':
    'Clipboard is empty — copy something with Ctrl+C first, then double-tap Ctrl',
  '没有捕捉目标 — 打开 Spool 在项目顶栏点「捕捉到此」': 'No capture target — open Spool and click "Capture here" in a project header',
  '捕捉失败': 'Capture failed',
  '已撤销': 'Undone',
  '已重做': 'Redone',
  '没有可撤销的操作': 'Nothing to undo',
  '重做刚才的撤销': 'Redo what was just undone',
  '重做': 'Redo',
  '捕获': 'capture',
  '高亮': 'highlight',
  // 删除项目 / 删除工作区 的撤销标签与侧栏按钮共用同一个键（见上）。
  '关闭 (Esc)': 'Close (Esc)',
  '存下并关闭': 'Save and close',
  '留一句想法…（Enter 保存，Esc 跳过）': 'Leave a thought… (Enter saves, Esc skips)',
  '撤销刚才的捕捉 · ⌘Z': 'Undo this capture · ⌘Z',
  '撤销': 'Undo',
  '改投到其它项目': 'Redirect to another project',
  '改投': 'Redirect',
  // P3-2（2026-10-02）：两种捕捉卡同一套按钮。图钉管的是这一块，长按那张卡左下是「放弃」。
  '置顶这一块': 'Pin this block',
  '取消置顶这一块': 'Unpin this block',
  '放弃': 'Discard',
  '放弃这一条 · Esc': 'Discard this note · Esc',
  // P3-3：每张卡单独「固定窗口」—— 管的是这张卡，不是块（那个是「置顶」）。
  '固定窗口': 'Keep this card open',
  '固定窗口：不会自己消失，点外面也不收起': "Keep this card open: it won't close by itself or on a click outside",
  '取消固定窗口': 'Stop keeping this card open',

  // Tray
  '当前目标：（无）': 'Current target: (none)',
  '当前目标:  ': 'Current target:  ',
  '切换捕捉目标': 'Switch capture target',
  '（暂无项目）': '(no projects yet)',
  // 2026-08-22 的一键暂停。菜单栏那一项带着按键名 —— 点开它的人正在别的软件里，
  // 要一眼看出松开的是哪个键。
  '暂停捕捉手势（双击 ⌥）': 'Pause capture (double-tap ⌥)',
  '暂停捕捉手势（双击 Ctrl）': 'Pause capture (double-tap Ctrl)',
  '打开 Spool': 'Open Spool',
  '退出 Spool': 'Quit Spool',

  // Store / hook toasts
  '文件文字提取失败：{msg}': 'Text extraction failed: {msg}',
  '合并失败：所选 block 跨项目': 'Merge failed: selection spans projects',
  '合并失败：{msg}': 'Merge failed: {msg}',
  '复制失败：{msg}': 'Copy failed: {msg}',
  '附加失败：{msg}': 'Attach failed: {msg}',
  '捕捉失败：{msg}': 'Capture failed: {msg}',
  '双击 ⌥ 捕捉已停止 — 请重启 Spool 重新启用。':
    'Double-tap ⌥ capture stopped — restart Spool to re-enable.',
  '已复制 {n} 个块到「{target}」': 'Copied {n} {n|block|blocks} to “{target}”',
  // P2 · B4 —— 复制到…之前查重、复制完可以变成移动
  '查重没做成，这次没有复制': "Couldn't check for duplicates — nothing was copied",
  '这 {n} 块和「{target}」里已有的很像，一条一条选：':
    '{n|This block looks like one|These {n} blocks look like ones} already in “{target}”. Choose for each:',
  '另有 {k} 块和那里的一模一样，会直接跳过。': '{k} more {k|is identical to a block|are identical to blocks} already there and will be skipped.',
  '像那里的 #{seq}：': 'Looks like #{seq} there: ',
  '跳过': 'Skip',
  '照样复制': 'Copy anyway',
  '一块都没复制：{k} 块都跳过了': 'Nothing copied — {k|it was skipped|all {k} were skipped}',
  '已复制 {n} 个块到「{target}」，{k} 块重复，已跳过': 'Copied {n} {n|block|blocks} to “{target}”, {k} {k|duplicate|duplicates} skipped',
  '原项目里的这 {m} 块要删掉吗？（删掉就等于移动）':
    '{m|Delete this block|Delete these {m} blocks} from this project? (Deleting {m|it|them} makes it a move)',
  '其中 {r} 块被别的块引用着，删掉后那些引用会指向一块不存在的块。':
    '{r} of them are cited by other blocks — those citations would point at a block that no longer exists.',
  '删掉原块': 'Delete originals',
  '只删没被引用的': 'Only delete the uncited ones',
  '两边都留': 'Keep both',
  '已移动 {n} 个块到「{target}」': 'Moved {n} {n|block|blocks} to “{target}”',
  '已移动 {n} 个块到「{target}」，原项目里 {d} 块重复的已删掉':
    'Moved {n} {n|block|blocks} to “{target}”; {d} {d|duplicate|duplicates} deleted from this project',
  '原项目里 {d} 块重复的已删掉': '{d} {d|duplicate|duplicates} deleted from this project',
  '没移动成：{msg}': 'Move failed: {msg}',
  // ⚠️ 撤销浮窗上的动作名，经 UNDO_OP_LABEL 现翻 —— i18n-check 看不见常量表，手加手核。
  '移动': 'Move',
  '拆分项目': 'Split project',

  // Settings sub-panels
  '请按下 ⌘ / ⌃ / ⌥ 之一，再加一个普通键': 'Press ⌘ / ⌃ / ⌥ plus a regular key',
  '两个快捷键不能相同': 'The two shortcuts must differ',
  '系统拒绝了该快捷键：{msg}': 'The system rejected this shortcut: {msg}',
  // 2026-08-18 (Ocean, Windows 验收 #20): the recorder used to take Ctrl+Z, which is a
  // global hotkey — Undo then stops working in every other program on the machine. The
  // nouns below are what each refused chord would cost; ⌘Z / ⌃Z already sit further down
  // this file (Undo / Redo / Copy), so only the missing ones are added here.
  '{chord} 是所有软件通用的「{what}」——绑成全局键，别的软件里就按不了了。再加一个 ⇧ 或 ⌥ 试试。':
    '{chord} is what every program uses for “{what}” — bound globally it stops working everywhere else. Try adding ⇧ or ⌥.',
  '剪切': 'Cut',
  '粘贴': 'Paste',
  '全选': 'Select all',
  '保存': 'Save',
  '查找': 'Find',
  '打印': 'Print',
  '新建': 'New',
  '打开': 'Open',
  '关闭窗口': 'Close window',
  '新建标签页': 'New tab',
  '退出': 'Quit',
  '按键中…': 'Press keys…',
  '捕捉快捷键': 'Capture shortcut',
  '内置手势：⌘C 复制后 10 秒内双击 ⌥ 捕捉剪贴板，弹窗里可直接打字留一句想法。以下快捷键可自定义。':
    'Built-in gesture: within 10 s of copying (⌘C), double-tap ⌥ to capture the clipboard — then just type in the popup to leave a note. The shortcuts below are customizable.',
  '可选 — 双击 ⌥ 之外的备用捕捉键': 'Optional — a fallback capture key besides double-tap ⌥',
  '内置手势：复制后双击 Ctrl 捕捉剪贴板，弹窗里可直接打字留一句想法。以下快捷键可自定义。':
    'Built-in gesture: copy something, then double-tap Ctrl to capture the clipboard — then just type in the popup to leave a note. The shortcuts below are customizable.',
  '备用 — 双击 Ctrl 之外的捕捉键': 'A fallback capture key besides double-tap Ctrl',
  '暂停捕捉手势': 'Pause the capture gesture',
  '别的软件也要用 ⌥ 的时候，把它关掉，那个键就还给别人了。菜单栏的 Spool 图标里也有这个开关，人在别的软件里就能就地关。':
    'When another app needs ⌥ too, turn this off and the key goes back to it. The same switch is in the Spool icon in the menu bar, so you can do it without leaving that app.',
  '别的软件也要用 Ctrl 的时候，把它关掉，那个键就还给别人了。菜单栏的 Spool 图标里也有这个开关，人在别的软件里就能就地关。':
    'When another app needs Ctrl too, turn this off and the key goes back to it. The same switch is in the Spool icon in the notification area, so you can do it without leaving that app.',
  '已随上面的开关一起暂停': 'Paused along with the switch above',
  '未设置': 'Not set',
  '清除捕捉快捷键': 'Clear the capture shortcut',
  '搜索快捷键': 'Search shortcut',
  '在别的软件里也能按，直接叫出 Spool 的搜索。窗口在最前面时，按 ⌘F 就行。':
    'Works from any other app — it brings Spool up and opens search. When the Spool window is already in front, ⌘F does it.',
  '按下新的组合键，或按 Esc 取消': 'Press a new combination, or Esc to cancel',
  '✓ 已授权': '✓ Granted',
  '✗ 未授权': '✗ Denied',
  '⚪ 未测试': '⚪ Untested',
  '首次从浏览器捕捉时，macOS 会请求"自动化"权限。允许后，捕捉的来源会显示标签页标题；否则只会显示浏览器名。点击"测试"可重新触发该提示。':
    'The first capture from a browser makes macOS ask for Automation access. When granted, captures show the tab title as their source; otherwise just the browser name. Click "Test" to re-trigger the prompt.',
  '测试中…': 'Testing…',
  '测试': 'Test',

  // ---------------------------------------------------------------------------------------
  // DESIGN_WORKBENCH — the two rails (§3) and their rebuild (§9).
  //
  // ⚠️ This whole block was missing until 2026-08-07. English is the DEFAULT language
  // (memory `ui-language-follows-system`), so every string the right rail shipped with was
  // rendering as Chinese to the default user. Rule 12 is not a formality — an untranslated
  // string does not look untranslated, it looks like a broken build.
  // ---------------------------------------------------------------------------------------
  '展开项目列表': 'Show projects',
  '展开 AI 面板': 'Show the AI panel',
  '拖动改变 AI 面板宽度': 'Drag to resize the AI panel',

  // The engine bar (§9.3 #3).
  '没检测到引擎': 'No engine found',
  'Spool 自己跑的这些运行，近 7 天一共花了这么多。剩多少额度 Spool 看不到。':
    'What Spool’s own runs have cost over the last 7 days. How much of your plan is left is something Spool cannot see.',
  '用哪个': 'Engine',
  '用哪个模型': 'Model',
  '默认': 'Default',
  // §9.13 effort. Named 「想多久」 / "Thinking" rather than "effort": the word the CLI uses
  // internally is not a word the user has any way to interpret.
  '想多久': 'Thinking',
  '想得越久越贵，也越慢': 'Thinking longer costs more, and takes longer',
  // 2026-08-08 (Ocean): the two notes that used to sit here explained why Codex has no
  // model picker and why no remaining-quota figure is shown. Both were developer voice —
  // they answered questions only someone building this would ask. What the user does need
  // to know is whose allowance a run spends.
  '用的是你自己 CLI 账号的额度。': 'Runs on your own CLI account’s allowance.',

  // The live run (§9.3 #4).
  '停下': 'Stop',
  '正在想…': 'Thinking…',
  '还排着 {n} 个': '{n} more queued',
  '{action} · {project}': '{action} · {project}',
  '点一下打开右边，看它在写什么': 'Click to open the panel and watch it write',
  '在读这个项目': 'Reading this project',
  '在看所有项目': 'Looking across your projects',
  '在库里找': 'Searching your library',
  '在盘点': 'Taking stock',
  '在存一块': 'Storing a block',
  '在排队等你过目': 'Queuing something for you to review',
  '在新建项目': 'Creating a project',
  '在写摘要': 'Writing a summary',
  '在网上搜': 'Searching the web',
  '在读一个网页': 'Reading a web page',

  // 项目管理 — the pinned sidebar entry and its project matrix (§9.4).
  '项目管理': 'Projects',
  '{n} 块': '{n} {n|block|blocks}',
  '今天到期': 'due today',
  '还有 {n} 天': '{n}d left',
  '{when} 完成': 'done {when}',
  '还没有项目。按 ⌘N 新建一个。': 'No projects yet. Press ⌘N to make one.',

  // The project board (§9.4, rebuilt as expandable rows in §9.13).
  '{n} 个快到期': '{n} due soon',
  '按截止日期': 'By deadline',
  '按新建时间': 'By date created',
  '迟 {n} 天': '{n}d late',
  '{n} 块 · {chars} 字': '{n} {n|block|blocks} · {chars} {chars|char|chars}',
  '{n} 块重复': '{n} {n|duplicate|duplicates}',
  '这个项目里有一模一样的块。打开项目自己处理——Spool 不会替你合并或删除。':
    'This project has byte-identical blocks. Open it and decide yourself — Spool never merges or deletes for you.',
  '跳转': 'Open',

  // 周回顾 as its own pinned view (components/ReviewBoard, 2026-08-11).
  '跨所有项目，不属于任何一个': 'Across every project — belonging to none of them',
  '回顾最近一周——读一遍所有项目': 'Look back over the past week — reads every project',
  '回顾这一周': 'Review this week',
  '每周自动回顾一次': 'Review automatically once a week',
  '正在回顾…': 'Reviewing…',
  '还没有回顾。点上面那一下，AI 会读一遍所有项目，说说这一周做了什么、还剩什么。':
    'No reviews yet. Press the button above and the AI reads every project, then says what moved this week and what is still open.',
  // P9C — the review bar while no road is open, or the free one only needs a switch.
  '用 {engine} 回顾（不花钱）—— 先打开写入': 'Review with {engine} (no extra cost) — turn on writing first',
  '写回顾要用一个 AI：本机的 Claude Code / Codex，或者你自己的 API key。':
    'Writing a review takes an AI: Claude Code or Codex on this Mac, or your own API key.',
  '写回顾要用一个 AI：你自己的 API key。': 'Writing a review takes an AI: your own API key.',
  '这次什么也没回来': 'nothing came back this time',

  // Run cards (§3.1) and the inbox (§3.3 / §9.2 R2).
  '提了 {n} 条待你过目': 'proposed {n} {n|item|items} for you to review',
  '有回话，等你过目': 'replied, waiting for you',
  '这次没有新东西': 'nothing new this time',
  '存成一块': 'Store as a block',
  '从这里去掉（记录和花费仍然留着）':
    'Remove from here (the record and its cost stay)',
  '存好了': 'Stored',
  '{action} · {engine}': '{action} · {engine}',
  '{n} 条待你过目': '{n} waiting for you',
  // The rail's third section heading. It is a heading now rather than a sentence, because
  // all three sections share one shape (RightRail/RailSection) — the count moved to the
  // right of the line, where 编辑 and 加文件 sit on the other two.
  'AI 写的': 'Written by AI',

  // Follow-up, first level (§9.3 #2).
  '跟进内容': 'Watching for',
  '定一个': 'Set one',
  '还没定。定几行「要跟进什么」，之后才能让 AI 出去查。':
    'Not set yet. Write a few lines of what to watch for, and the AI can go and look.',
  // P9T (2026-10-24): the local engine in three states, the same block on the settings page and in the
  // popover a locked AI button opens.
  '用你电脑上已经登录的 Claude Code 或 Codex。走这条路 Spool 不存 key。':
    'Uses the Claude Code or Codex you are already signed in to on this computer. On this route Spool stores no key.',
  '没找到 Claude Code 或 Codex': 'No Claude Code or Codex found',
  '重新查找': 'Look again',
  '手动选择…': 'Choose by hand…',
  '选的这个文件不是 Claude Code / Codex，或者打不开。': 'The file you chose is not Claude Code or Codex, or it would not start.',
  '装好、在终端里登录一次之后，回到 Spool 它会自己出现。':
    'Once it is installed and you have signed in to it once in Terminal, come back to Spool — it will show up by itself.',
  '{engine}（ChatGPT 自带的）': '{engine} (the one inside ChatGPT)',
  '找到了 {engine}': 'Found {engine}',
  '连接': 'Connect',
  '连接之后，你接过的别的 AI 也能读写项目。': 'Once connected, the other AIs you have hooked up can read and write your projects too.',
  '找到了 {engine}，还没连接。': 'Found {engine}, not connected yet.',
  '照你定的那几行联网搜索': 'Search the web, following the lines you wrote',
  // P9S-6: searching moved into the follow-up editor, with a weekly switch; the rail keeps one quiet line.
  '上次查：{day} · 带回 {n} 条，在待审里': 'Last searched {day} · brought back {n}, waiting for your review',
  '上次查：{day} · 没有新消息': 'Last searched {day} · nothing new',
  '每周自动查一次': 'Search once a week by itself',
  '用本机的 {engine}。查到新东西才放进待审，并标着「跟进」；没有就什么都不说。':
    'Uses {engine} on this Mac. Only something new reaches your review, marked as a follow-up; otherwise it says nothing.',
  '上次 AI 说的': 'What the AI said last time',
  '这一块是「联网搜索」跟进带回来的': 'Brought back by a web follow-up search',
  '联网搜索': 'Search the web',
  // P9C — the two follow-up buttons while locked.
  // The brief editor's placeholder. Replaced 2026-08-06 (Ocean #10: the CMU example was too
  // niche) and never translated — the shape is the point, so the English keeps it concrete
  // enough to act as a search rule rather than becoming an abstraction.

  // The maintenance actions — a fixed row at the bottom of the rail since §9.13, where the
  // two sentences-pretending-to-be-controls that used to live here became one labelled
  // switch (Ocean: 「我自己都没看懂这个按钮，太有歧义了」).
  '周回顾跑完了，在左边「周回顾」里': 'Weekly review done — it is under “Weekly review” on the left',
  '{action}：AI 有回话，在右边等你过目':
    '{action}: the AI wrote it — it is on the right, waiting for you',

  // The AI engine settings tab (§9.2 R5).
  'AI 引擎': 'AI engine',
  // P9C — 「显示 AI 功能」 and the 「AI 引擎」 piece that opens where an AI entry is locked.
  '显示 AI 功能': 'Show AI features',
  '关掉之后，所有要用 AI 的按钮和锁都藏起来，每周自动回顾和夜里的自动压缩也不跑；已经写好的回顾、AI 写的块照旧在。':
    'When off, every button that uses an AI — and every lock — is hidden, and the weekly auto-review and the nightly auto-compress do not run. Reviews already written and blocks an AI wrote stay as they are.',
  '怎么打开': 'How to turn it on',
  // P9E-3 — an AI entry inside a private project.
  '私密项目：通过 Spool 连接的 AI 读不到它，Spool 自带的 AI 也不碰它。要用这里，先在左栏右键这个项目，点「取消私密」。':
    'Private project: AIs connected through Spool can\u2019t read it, and Spool\u2019s own AI leaves it alone. To use this, right-click the project in the sidebar and choose \u201cTurn off private\u201d.',
  '私密项目：Spool 自带的 AI 不碰它': 'Private project: Spool\u2019s own AI leaves it alone',
  '私密项目，没有发给 AI': 'private project, not sent to the AI',
  // P9E-4 — making a project private, and the mark it carries.
  '私密项目：通过 Spool 连接的 AI 读不到': 'Private project: AIs connected through Spool can\u2019t read it',
  '设为私密…': 'Make private…',
  '取消私密…': 'Turn off private…',
  '设为私密': 'Make private',
  '取消私密': 'Turn off private',
  '保持私密': 'Keep private',
  '通过 Spool 连接的 AI（Claude、Codex……）读不到私密项目，也不知道它存在，但还能往里写。':
    'AIs connected through Spool (Claude, Codex…) can\u2019t read a private project or tell that it exists \u2014 but they can still write into it.',
  'Spool 自带的 AI 功能（周回顾、压缩、过期检测、跟进）也不碰它。你自己用起来和平常一样。':
    'Spool\u2019s own AI features (weekly review, compress, stale check, follow-up) leave it alone too. For you, it works as usual.',
  '管不了的一种：能直接读你电脑上文件的 AI，绕开 Spool 去读，还是读得到。':
    'One thing this can\u2019t stop: an AI that reads files on your computer directly can still read it by going around Spool.',
  '取消私密之后，通过 Spool 连接的 AI 又能读到它，Spool 自带的 AI 功能也能用了。':
    'Once it\u2019s no longer private, AIs connected through Spool can read it again, and Spool\u2019s own AI features work on it again.',
  '用本机的 Claude Code / Codex（不花钱）': 'Use Claude Code or Codex on this Mac (no extra cost)',
  '用本机的 {engine}（不花钱）': 'Use {engine} on this Mac (no extra cost)',
  '用你自己的 API key（按字数花钱）': 'Use your own API key (paid per character)',
  '正在看你存没存过 key…': 'Checking whether a key is already saved…',
  // ---------------------------------------------------------------------------------------
  // 形态 C：Spool 自己调 API 压缩上下文（WORKPLAN-2026-08-20 §6.2 / §6.4.1）
  //
  // ⚠️ 这一组里有几句是**在改一句对外说了很久的话**（§6.3 把「永不联网」精确化）。
  // 英文这一侧不是意译：它跟中文一样,必须把「谁发的请求、用谁的额度、内容到了谁那里」
  // 三件事说全。少说一件,英文用户读到的就是一个比中文更宽的承诺。
  'Spool 主程序不发任何网络请求。连上 key 之后，请求由 Spool 启动的一个本地小程序发出，用你自己的 key 和额度，内容会到达你选的那家模型厂商。':
    'Spool itself makes no network request. Once a key is connected, the request is sent by a small program Spool starts on this machine, using your own key and your own credit, and what you send reaches the model vendor you picked.',
  // P9U-3 — the API key block (AiSetup/ApiKey): any vendor's key, recognised when pasted.
  '通义千问': 'Qwen',
  '智谱 GLM': 'Zhipu GLM',
  '自定义地址': 'Custom endpoint',
  '正在连 {vendor}…': 'Connecting to {vendor}…',
  '认不出这是哪一家的 key —— 点一下是哪家：': 'Can\u2019t tell whose key this is \u2014 click the vendor:',
  '「sk-」开头的 key，DeepSeek、通义、Kimi 和旧版 OpenAI 都在用，光看 key 分不出是哪家 —— 点一下是哪家：':
    'Keys that start with \u201csk-\u201d are used by DeepSeek, Qwen, Kimi and older OpenAI keys alike, so the key alone does not say whose it is \u2014 click the vendor:',
  '{vendor} 不认这个 key。是别家的 key 的话，点一下是哪家：':
    '{vendor} does not accept this key. If it is another vendor\u2019s, click which one:',
  '连不上 {vendor}。检查一下网络，或者点一家再试：': 'Could not reach {vendor}. Check the network, or click a vendor to try again:',
  '换一个 key': 'Use another key',
  '断开': 'Disconnect',
  '选一个模型': 'Pick a model',
  '模型名': 'Model name',
  '从 {vendor} 拉一下模型列表（不花钱）': 'Fetch the model list from {vendor} (free)',
  '先选一个模型，这条路才能用。': 'Pick a model first \u2014 this route needs one.',
  '已经存了一个 key': 'A key is already saved',
  '粘贴你的 API key': 'Paste your API key',
  'OpenAI、Claude、Gemini、DeepSeek、Kimi、通义、智谱、OpenRouter 的 key 都行，粘进来就认。key 存在这台电脑的系统钥匙串里，不进设置文件，也不跟着导出的库走。':
    'A key from OpenAI, Claude, Gemini, DeepSeek, Kimi, Qwen, Zhipu or OpenRouter all work \u2014 paste it and Spool tells whose it is. The key is kept in this computer\u2019s system keychain, never in the settings file or an exported library.',
  'OpenAI、Claude、Gemini、DeepSeek、Kimi、通义、智谱、OpenRouter 的 key 都行，粘进来就认。key 存在这台电脑的 Windows 凭据管理器里，不进设置文件，也不跟着导出的库走。':
    'A key from OpenAI, Claude, Gemini, DeepSeek, Kimi, Qwen, Zhipu or OpenRouter all work \u2014 paste it and Spool tells whose it is. The key is kept in Windows Credential Manager on this computer, never in the settings file or an exported library.',
  '模型下笔之前会先想一会儿，这一段也按字数收费。默认 low：想得短一点，压出来的东西不比想得久的差，钱和时间都省下大半。':
    'The model thinks for a while before it writes, and that is billed per word too. Low by default: thinking less compresses just as well and saves most of the money and the wait.',
  '模型下笔之前会先想一会儿，这一段也按字数收费。不认的值会被接口顶回来，那一次不收费。':
    'The model thinks for a while before it writes, and that is billed per word too. A value the endpoint does not take is refused, and that refusal costs nothing.',
  '模型下笔之前会先想一会儿，这一段也按字数收费。「默认」就是这家自己的设定。':
    'The model thinks for a while before it writes, and that is billed per word too. \u201cDefault\u201d is the vendor\u2019s own setting.',
  '要用本机的 Claude Code / Codex，或者你自己的 API key。': 'Needs Claude Code or Codex on this Mac, or your own API key.',
  '要用你自己的 API key。': 'Needs your own API key.',
  // P9U-5 — the two equal cards on the AI engine page.
  '能做：': 'Can do: ',
  '{vendor} 的 key 不能联网搜': 'a {vendor} key cannot search the web',
  'Gemini CLI 不能联网搜': 'Gemini CLI cannot search the web',
  // P9U-4 — 跟进 on the API road.
  '{vendor} 的 key 不能联网搜。换一家能联网的 key（OpenAI、Claude、Gemini、Kimi、通义），或者用本机的 Claude Code / Codex。':
    'A {vendor} key cannot search the web. Use a key from a vendor that can (OpenAI, Claude, Gemini, Kimi, Qwen), or Claude Code / Codex on this Mac.',
  '联网搜索要用本机的 Claude Code / Codex，或者一家能联网的 API key。':
    'Searching the web takes Claude Code or Codex on this Mac, or an API key from a vendor that can search.',
  '联网搜索要用一家能联网的 API key（OpenAI、Claude、Gemini、Kimi、通义）。':
    'Searching the web takes an API key from a vendor that can search (OpenAI, Claude, Gemini, Kimi, Qwen).',
  '用 {vendor} 的联网搜索（按字数花钱）。查到新东西才放进待审，并标着「跟进」；没有就什么都不说。':
    'Uses {vendor}\u2019s web search (paid per word). Only something new goes to review, marked \u201cFollow-up\u201d; otherwise it says nothing.',
  '收掉了一条：{why}': 'Retired a line: {why}',
  '提了一条新的跟进：{text}': 'Suggested a new line: {text}',
  '这次没有新进展。': 'Nothing new this time.',
  // P16-3: a follow-up's list for the user, on its run card.
  '有 {n} 条要你定': '{n} for you to decide',
  // P16-8: a correction / a batch written in one go, drawn as one line in the timeline.
  '#{n} 更正了 #{m} 里的一句': '#{n} corrects a sentence in #{m}',
  '{n} 处更正': '{n} {n|correction|corrections}',
  '跟进带回 {n} 块': 'Follow-up brought back {n} {n|block|blocks}',
  '建议关掉这条跟进：{line}': 'Suggested closing: {line}',
  '这条要你自己答：{line}': 'Only you can answer this one: {line}',
  '#{n} 复查过了，还成立：{head}': '#{n} rechecked, still holds: {head}',
  '#{n} 变了：{head}': '#{n} has changed: {head}',
  '#{n} 这次没法复查：{head}': '#{n} could not be rechecked this time: {head}',
  '依据：{basis}': 'Based on: {basis}',
  '新的说法排在待审里，你在那里决定要不要。': 'The new version is waiting for you on the review screen.',
  '标成已核对（{date} 再查）': 'Mark as checked (again on {date})',
  '关掉了这条跟进，按 ⌘Z 撤回': 'Closed that follow-up line. ⌘Z to undo',
  '标成已核对了，按 ⌘Z 撤回': 'Marked as checked. ⌘Z to undo',
  // P16-4: checking a project against its linked repository (the 过期检测 tab, the folder card).
  '指的那一块不在': 'the block it names is not there',
  '旧块里找不到它引的那句': 'its quote is not in the old block',
  '仓库里没有它说的那一份': 'the repository has no such file',
  '仓库那一份里找不到它引的那句': 'its quote is not in that repository file',
  '跟进清单里没有这一行': 'that line is not on the follow-up list',
  '摘要是你自己写的，不换': 'you wrote the summary yourself, so it stays',
  '没说为什么': 'no reason given',
  '提交记录': 'commit history',
  // P16-7: the repository check folded into the stale check.
  '〈{name}〉在跟进：{line}': '‹{name}› follows up: {line}',
  '〈{name}〉的摘要可以换成：{text}': '‹{name}›’s summary could become: {text}',
  '两块都留着，只记一句「新的更正了旧的」。仓库里的那句会先存成这个项目里的一块。': 'Both stay; only a note that the new one corrects the old one is recorded. A sentence from the repository is first saved as a block of this project.',
  '仍然记作 AI 写的摘要，以后 AI 还能再改；你自己写的摘要 Spool 不会提议换。': 'It still counts as an AI-written summary, so an AI can change it again later; Spool never proposes replacing a summary you wrote.',
  '仓库（{from}）': 'Repository ({from})',
  '仓库（{from}）：': 'Repository ({from}): ',
  '以后打包只带新的，旧的不再放进去（没被删，也搜得到）。仓库里的那句会先存成这个项目里的一块。': 'From now on packs carry only the new one; the old one is left out (not deleted, still searchable). A sentence from the repository is first saved as a block of this project.',
  '前提没了的跟进（{n}）': 'Follow-ups whose premise is gone ({n})',
  '已关掉（⌘Z 能撤回）。': 'Closed (⌘Z takes it back).',
  '已换上。': 'Replaced.',
  '已换：仓库那句存成了一块，以后打包只带它，{old} 不再放进去。': 'Replaced: the repository’s sentence was saved as a block; packs now carry it and leave {old} out.',
  '已整条取代': 'Replaced whole',
  '已更正一处：仓库那句存成了一块，记着它更正了 {old}。': 'Corrected in one place: the repository’s sentence was saved as a block that corrects {old}.',
  '打开「过期检测」，连着仓库查一遍；结果在那一页，点了才生效': 'Open “Stale check” and check against the repository; results land on that page and change nothing until you click',
  '把仓库那句存成这个项目里的一块，以后打包只带它，{old} 不再放进去（没被删，也搜得到）。': 'Save the repository’s sentence as a block of this project; packs then carry it and leave {old} out (not deleted, still searchable).',
  '把仓库那句存成这个项目里的一块，记一句「它更正了 {old}」。{old} 照旧留着、照旧进打包。': 'Save the repository’s sentence as a block of this project that corrects {old}. {old} stays, and stays in packs.',
  '摘要保持原样。': 'The summary stays as it is.',
  '摘要可以换（{n}）': 'Summaries that could change ({n})',
  '查整个〈{ws}〉，连着的文件夹（{folder}）一起带上：哪些旧块被别的块或仓库推翻了，哪些项目看起来已经结束了，哪些跟进的前提没了，摘要还对不对得上。你不点按钮，库里一个字都不动。': 'Check all of ‹{ws}› together with its linked folder ({folder}): which old blocks a later block or the repository overturned, which projects look finished, which follow-ups lost their premise, and whether the summaries still match. Nothing in your library changes until you click.',
  '查这个项目，连着的文件夹（{folder}）一起带上：哪些旧块被后来的块或仓库推翻了，哪些跟进的前提没了，摘要还对不对得上。你不点按钮，库里一个字都不动。': 'Check this project together with its linked folder ({folder}): which old blocks a later block or the repository overturned, which follow-ups lost their premise, and whether the summary still matches. Nothing in your library changes until you click.',
  '没换。': 'Not replaced.',
  '点右下角开始。这一步要花钱。': 'Start with the button at the bottom right. This step costs money.',
  '照旧跟进，这一条从单子上划掉。': 'Keep following it up; this item comes off the list.',
  '留着了。': 'Kept.',
  '被仓库推翻的旧块（{n}）': 'Old blocks the repository overturned ({n})',
  '这一块保持原样，库里一个字都不改，这一条从单子上划掉。': 'This block stays as it is, nothing in the library changes, and this item comes off the list.',
  '这一行不再跟进；关掉的还在跟进编辑里，点一下能重新打开。': 'Stop following this line up; closed lines stay in the follow-up editor and reopen with one click.',
  '这个工作区连着文件夹（{folder}）：仓库现在的样子（现状文件、上次对过之后的提交和改动）一起发过去，各项目开着的跟进和摘要也一起对一遍。': 'This workspace is linked to a folder ({folder}): the repository as it is now (state files, commits and changes since the last check) goes along, and every project’s open follow-ups and summary are checked too.',
  '都处理完了，记成和仓库对过了。': 'All handled — recorded as checked against the repository.',
  '改动的文件': 'changed files',
  '拿仓库对一遍': 'Check against the repository',
  '没跑成：{msg}': 'It did not run: {msg}',
  '仓库和 Spool 里的对得上，记成对过了。': 'The repository and Spool agree — recorded as in sync.',
  '已更正一处': 'Corrected one point',
  '没动': 'Left as it was',
  '这条跟进的前提没了：{line}': 'This follow-up’s premise is gone: {line}',
  '已关掉': 'Closed',
  '留着了': 'Kept',
  '摘要可以换成：{text}': 'The summary could read: {text}',
  '已换上': 'Replaced',
  '没换': 'Not replaced',
  '换成这句': 'Use this',
  '另有 {n} 条原话对不上，没摆出来': '{n} more whose quotes did not match, not shown',
  // A quote tacked onto the end of a line; {q} already carries its quote marks (useQuote).
  '（{q}）': ' ({q})',
  '都处理完了，记成对过了。': 'All dealt with — recorded as in sync.',
  '「{folder}」最近的一笔提交，说明写着：\n\n{quote}': 'A recent commit in “{folder}” says:\n\n{quote}',
  '「{folder}」上次对过之后改动的文件：\n\n{quote}': 'Files changed in “{folder}” since the last check:\n\n{quote}',
  '「{folder}」里的 {name} 现在写着：\n\n{quote}': '{name} in “{folder}” now says:\n\n{quote}',
  '{folder} 仓库 · {name}': '{folder} repository · {name}',
  '连着的文件夹': 'the linked folder',
  '仓库 · {name}': 'Repository · {name}',
  '第 {n} 块已经不在了，这一条做不了。': 'Block #{n} is no longer there, so this one cannot be done.',
  '{from} 那一块已经不在了，这一条做不了。': 'Block {from} is no longer there, so this one cannot be done.',
  '这家的 key 不能联网搜，换一家或用本机 CLI。': 'This vendor\u2019s key cannot search the web \u2014 use another vendor or the local CLI.',
  '夜里跑，你不用守在电脑前，早上起来核对就行。': 'It runs overnight \u2014 no need to sit there; check the drafts in the morning.',
  '接口地址': 'Endpoint',
  '思考力度': 'How hard it thinks',
  // '默认' 上面第 930 行已经有了，不重复。
  '关掉': 'Off',
  // The button that closes a follow-up line (the weekly / follow-up run card, the repository check):
  // not the setting above. DISCOVERED-20261111-1 — it read "Off" next to "Keep it".
  '关掉@followup': 'Close it',
  '模型': 'Model',
  '单次最长等待（秒）': 'Longest wait per run (seconds)',
  '必须是 https 开头 —— 用普通 http 的话，你的 key 会明文发出去。':
    'This must start with https:// — over plain http your key would go out in the clear.',
  '找不到负责联网的那个小程序（spool-ai）。重装一次 Spool 应该能修好。':
    'The program that does the networking (spool-ai) is missing. Reinstalling Spool should fix it.',

  // 并排核对
  // '压缩' / '停下' 上面已经有了（第 679 / 942 行），这里不重复。
  '压缩强度': 'How hard?',
  '只删重复': 'Only drop repeats',
  '保留结论和数字': 'Keep conclusions and numbers',
  '压到最短': 'As short as it goes',
  '同一件事在别处说过了才合并。一般压完剩 73–100% —— 项目里没有重复的话，它几乎不会变短。':
    'Merges a thing only once it has been said elsewhere. Usually 73–100% is left — with no repeats in the project, it barely shortens anything.',
  '去冗余，但结论、日期、数字、金额、人名一字不改。一般压完剩 60–100%，看这个项目里有多少重复。':
    'Removes redundancy, but conclusions, dates, numbers, sums and names stay word for word. Usually 60–100% is left, depending on how much this project repeats itself.',
  '只留结论、数字和你自己写的东西。一般压完剩 68–81%，并不比上一档更短。':
    'Keeps conclusions, numbers and what you wrote yourself. Usually 68–81% is left — no shorter than the level above.',
  '开始压缩': 'Compress',
  '再压一次': 'Compress again',
  '正在启动联网的那个小程序…': 'Starting the program that does the networking…',
  '请求已经发出去了，正在等它开口…': 'The request is out — waiting for it to start…',
  '模型在思考…已经想了 {n} 字，还没开始写': 'Thinking… {n} {n|character|characters} of reasoning so far, nothing written yet',
  '正在写压缩稿…已经写了 {n} 字': 'Writing the briefing… {n} {n|character|characters} so far',
  '压缩稿写到一半连接断了，没拿到完整的一份。⚠️ 半份稿子看起来和「删得很狠」一模一样，所以没有交给你。把设置里的「单次最长等待」调大，或者换个小一点的打包范围。':
    'The briefing was cut off partway, so no complete version came back. ⚠️ A half-written briefing looks exactly like an aggressively compressed one, so it is not shown. Raise “Longest wait per run” in Settings, or pack a smaller range.',
  '已经等了 {n} 秒（最长等 {max} 秒）': 'Waited {n}s so far (it gives up after {max}s)',
  '停下（{n}s）': 'Stop ({n}s)',
  '这个模型把整次回复都用来「思考」了，正文一个字都没写出来。把思考力度调低一档、换一个不思考的模型，或者把范围缩小一点再试。':
    'This model spent the whole reply thinking and wrote no briefing at all. Turn the thinking effort down a step, try a model that does not reason, or pack a smaller range.',
  '模型拒绝了这一次请求（那家的安全规则），没拿到结果。换一个模型再试。':
    'The model declined this request (that vendor\u2019s safety rules), so nothing came back. Try another model.',
  '结果被输出长度掐断了，没拿到完整的压缩稿。换个小一点的打包范围再试。':
    'The reply was cut off before a complete briefing came back. Try a smaller pack range.',
  '点右下角开始。': 'Press the button at the bottom right to start.',
  '压缩稿': 'Compressed',
  '复制压缩稿': 'Copy the compressed version',
  // D4-a：结论行。⚠️ D5-b：整块屏幕上只有这一句里允许出现 ⚠️。
  // D4-b：改写是第三类 —— 同一条被改写,不是「丢了一条」加「编了一条」。
  '有 {n} 条批注被改写了 —— 下面按块列出了改之前和改之后。':
    '{n} {n|annotation was|annotations were} rewritten — before and after are listed block by block below.',
  '它把一条批注改写了：': 'It rewrote an annotation:',
  '改之前：{s}': 'Before: {s}',
  '改之后：{s}': 'After: {s}',
  // 「少了 {n} 条批注」/「少了 {n} 条你自己写的内容」/「少了 {n} 处你划的重点」下面证据那一段
  // 已经有了，同一个键复用，不重复写。
  '短了 {d}%': '{d}% shorter',
  '反而长了 {d}%': '{d}% longer',
  '没变短': 'no shorter',
  '少了整节：{s}': 'A whole section is gone: {s}',
  '少了 {n} 条你自己写的内容': '{n} {n|thing you wrote yourself is|things you wrote yourself are} gone',
  '少了 {n} 处你划的重点': '{n|1 of your highlights is|{n} of your highlights are} gone',
  '你的批注、你自己写的内容、你划的重点，一条都没少，也没有多。':
    'Your annotations, the things you wrote and your highlights all survived — and nothing was invented.',
  '它凭空写了 {n} 条你没写过的批注：{s}':
    'It invented {n} {n|annotation|annotations} you never wrote: {s}',
  // ⛔ 「停下」不是一个错误 —— ⚠️ 而且不许写成「没花钱」：已经吐出来的那一段照样算。
  '已经停下了。已经跑出去的那一段，模型厂商那边可能照样算钱。':
    'Stopped. Whatever the model had already produced may still be billed by the vendor.',
  '这一次你自己停下了。': 'You stopped this run.',
  '认不出这个模型的价目，算不出这次花了多少钱。':
    'The price list for this model is not known here, so this run’s cost cannot be worked out.',

  // 失败的每一类各说各的（§6.2 约束 4）。⛔ 不许塌成一句 "It failed."
  '这个 key 被拒绝了。检查一下是不是复制少了字符，或者已经被吊销。':
    'The key was rejected. Check whether it was copied in full, or whether it has been revoked.',
  '账户余额不足，这次没跑成。去模型厂商那边充值后再试。':
    'The account is out of credit, so this run did not happen. Top it up with the vendor and try again.',
  '被限流了——刚才请求太密。等一会儿再点一次。':
    'Rate limited — too many requests just now. Wait a little and press it again.',
  '模型太久没回话，已经停掉了。可以在设置里把超时调长，或者换个小一点的范围。':
    'The model took too long and was stopped. Raise the timeout in Settings, or pack a smaller range.',
  '连不上那个地址。检查网络，或者确认设置里的接口地址没写错。':
    'Could not reach that address. Check your connection, or the endpoint in Settings.',
  '模型厂商那边出错了，不是你的问题。过一会儿再试。':
    'The vendor had a server-side error — nothing you did. Try again shortly.',
  '设置有问题：接口地址必须是 https 开头，而且 key 不能是空的。':
    'Something is wrong in Settings: the endpoint must start with https:// and the key must not be empty.',
  '对方回来的东西看不懂，可能不是一个 OpenAI 兼容的接口。':
    'The reply made no sense — this may not be an OpenAI-compatible endpoint.',
  '接口返回了一个错误。': 'The endpoint returned an error.',
  'Spool 自己出错了。': 'Spool itself hit an error.',

  // WORKPLAN-2026-08-20 §9.6 —— 压缩搬进右侧栏 + 按块核对（2026-08-21）。
  '把这一块压短（压完给你核对，不改库）':
    'Shorten this one block (you check the result; nothing is written)',
  // D9：为什么没有「用这一份」——把沉默的缺口写出来。D-b：数字硬闸门也写在这儿。
  // R1（2026-08-22）：写回库解锁。⚠️ 「关掉留原文 = 改不回去」必须写在按下按钮的那一刻。
  '用这一份': 'Use this version',
  // E3 · 作废检测的核对面（2026-08-23）。⛔ 这一面上不许出现「作废」两个字 ——
  // 实测 39 条提议里 35 条是「同一件事、旧块还剩很多」，问「要不要作废」会让一个
  // 内容仍然有效的块退出以后每一份 pack。所以问的是三件事。
  '查一遍': 'Check',
  // ⭐ 2026-08-23 第二轮：这一页改成和压缩页同一个骨架（顶上一句 · 中间一格 · 右下角一个动作）。
  '查这个项目里有没有旧块已经被后面的块整条取代了。你不点那三个按钮，库里一个字都不动。':
    'Checks whether any older block here has been replaced outright by a later one. Nothing in your library changes until you press one of the three buttons.',
  '它会把这个项目的上下文发给 AI 看一遍，问「有没有哪一块已经被后面的块整条取代了」。这一步要花钱。':
    'It sends this project\u2019s context to the AI once and asks whether any block has been replaced outright by a later one. This step costs money.',
  'AI 说的每一条都要能在你的块里逐字对上，对不上的 Spool 不拿它去改库。':
    'Every claim the AI makes has to match your blocks word for word; Spool will not change your library on one that does not.',
  '这一页只连线，不改任何一块的正文。': 'This page only links blocks together \u2014 it never edits the text of any of them.',
  '正在查…': 'Checking\u2026',
  '找到': 'Found',
  '还没决定': 'Undecided',
  '{n} 条': '{n}',
  // ⭐ Ocean 第 2 条：**查完什么都没找到是一个结果，不是没有结果** —— ⛔ 别让它变回一片空白。
  '查完了，这个项目里没有旧块被后面的块整条取代。':
    'Done \u2014 no block here has been replaced outright by a later one.',
  '查完了，没有能拿给你的结果。': 'Done \u2014 nothing came back that can be shown to you.',
  '库里一个字都没动。': 'Nothing in your library was changed.',
  '再查一遍': 'Check again',
  '（引文的标点被重打过）': '(the quote’s punctuation was retyped)',
  '旧的 #{n} 里：': 'In the older #{n}:',
  // ⭐⭐ 2026-08-23（Ocean 第 9 条）：三个动作改用他自己的话。⛔ 别改回「只退旧的」那种说法：
  // 「退」在这个界面上没被解释过。
  // ⭐ S1（2026-08-24，Ocean 拍板）：「新的取代旧的」→「整条取代」（和 E3 检测那句说明、
  // 引用行的动词统一成同一个词），「什么都不动」→「不动」（他的话：字太多）。
  // ⚠️ 这两个中文串是**键**，改键等于改调用点 —— `Compress/StaleReview.tsx` 必须同一次改完。
  // ⭐ S2（2026-08-24）：AI 提的「整条取代」并进这张卡，卡上要说清是谁提的。
  // ⭐⭐ 2026-08-30（Ocean 拍板）：**「合并」→「更正一处」**。
  // ⛔ 不是措辞洁癖：`合并` 这两个字当时在**两个地方指两件完全不同的事** ——
  // 这里点一下只写一条 `corrects` 关系（**两块都留着、正文一个字不动**），
  // 而内容页多选那个「合并」走 `mergeBlocks`：正文拼进最早那块、**其余块删掉**。
  // ⇒ 撞的正是 Ocean 自己定的 S1 规矩「屏幕上这件事只许有一个名字」。
  // ⚠️ `'合并': 'Merge'`（本文件上面那条）**留着不动** —— 那条现在只归内容页
  // `MergeToolbar.tsx` 用，它才是真的把块合成一块。
  '更正一处': 'Correct one point',
  '库里已经记着 #{n} 更正了 #{m}。再点「更正一处」只会把引文重写一遍；想让 #{m} 不再进打包，点「整条取代」。':
    'The library already records #{n} correcting #{m}. Clicking “Correct one point” again only rewrites the quote; to keep #{m} out of packs, click “Replace in full”.',
  '整条取代': 'Replace in full',
  '不动': 'Leave alone',
  '两块都留着，只在 #{n} 上记一句「它更正了 #{m}」。打包的时候两块还是都在，不会因此变短。':
    'Both blocks stay. #{n} simply gets a note saying it corrects #{m}. Packs still carry both, so nothing gets shorter.',
  '以后打包只带 #{n}，#{m} 不再放进去（它没被删，还在项目里，也搜得到）。':
    'From now on packs carry #{n} only; #{m} is left out (it is not deleted \u2014 it stays in the project and is still searchable).',
  '以后打包只带 #{n}，#{m} 不再放进去（它没被删，还在项目里，也搜得到）。⚠️ #{m} 很短：拿掉它之后打包出来反而会多几个字 —— 顶上去的那句「这一块已经被整条取代」比它本身还长。':
    'From now on packs carry #{n} only; #{m} is left out (it is not deleted \u2014 it stays in the project and is still searchable). \u26a0\ufe0f #{m} is short: leaving it out actually makes the pack a little longer, because the \u201creplaced\u201d line that stands in for it is longer than the block itself.',
  '这两块保持原样，库里一个字都不改，这一条从单子上划掉。':
    'Both blocks stay as they are, nothing in your library changes, and this line is struck off.',
  '已更正一处：两块都留着，#{n} 上记了一句「它更正了 #{m}」。':
    'Corrected one point: both blocks stay, and #{n} now carries a note saying it corrects #{m}.',
  '已换：以后打包只带 #{n}，#{m} 不再放进去。':
    'Replaced: packs now carry #{n} only; #{m} is left out.',
  // ⭐⭐ 2026-08-23（Ocean 第 8 条「不允许」Spool 知道而不告诉他）：没过闸的那几条也要摆出来。
  'AI 还说了 {n} 条，但它引的原话在你的块里对不上，所以 Spool 没敢照着做。这是 AI 记错了，不是你的项目有问题。下面是它的原话，你自己看一眼：':
    'The AI said {n} more {n|thing|things}, but the wording it quoted does not match your blocks, so Spool did not act on {n|it|them}. That is the AI misremembering \u2014 nothing is wrong with your project. Here is what it said, so you can judge for yourself:',
  '它给的理由：{s}': 'Its reason: {s}',
  '它没说清是哪两块。': 'It did not say which two blocks it meant.',
  '它说的是第 {m} 块和第 {n} 块，而这个项目里没有这个编号。':
    'It named blocks #{m} and #{n}, and this project has no such number.',
  '它说第 {n} 块取代了它自己。': 'It said block #{n} replaced itself.',
  '它说第 {n} 块里有这么一句：「{s}」—— 那一块里没有这句话。':
    'It said block #{n} contains this sentence: \u201c{s}\u201d \u2014 that block does not contain it.',
  '新的 #{n} 里：': 'In the newer #{n}:',
  // T4/T6（2026-08-23，第五轮实测）
  '另有 {n} 条你已经处理过了 —— 库里记着，这里不再问一遍。':
    '{n} more {n|is|are} already settled — your library records {n|it|them}, so {n|it is|they are} not asked again here.',
  '第 {n} 块已经指着另一块了，一块只记得住一条这样的关系。要改的话先在那一块上撤掉原来那条。':
    'Block #{n} already points at a different block, and a block only holds one relation like this. To change it, clear the existing one on that block first.',
  '这一条没动。': 'Left alone.',
  '这两块里有一块已经不在了，这一条做不了。':
    'One of these two blocks is gone, so this cannot be done.',
  '一块对一块地核对。你按「用这一份」之前，库里一个字都不动。':
    'Checked block by block. Nothing in your library changes until you press “Use this version”.',
  '这一份的块对不上（有块不见了、或者多了编号），不能进库。重压一次吧。':
    'The blocks do not line up (some are missing, or numbers were invented), so this may not enter your library. Run the compression again.',
  '没有哪一块真的变短了 —— 库里什么都没改。':
    'No block actually got shorter — nothing in your library was changed.',
  '写不进去：{msg}': 'Could not write: {msg}',
  '新的那一块已经指着另一块了，一块只能更正一块。': 'The newer block already points at another block, and a block can correct only one.',
  '{client} 建议：用第 {n} 块整条取代〈{title}〉里的第 {m} 块': '{client} suggests: block {n} replaces block {m} of “{title}” in full',
  '{client} 建议：用第 {n} 块更正〈{title}〉里第 {m} 块的一处': '{client} suggests: block {n} corrects one point in block {m} of “{title}”',
  '旧的': 'Old',
  '新的': 'New',
  '不再成立的那一句：「{q}」': 'No longer holds: “{q}”',
  '（AI 建议）': '(suggested)',
  '第 {n} 块已经在更正第 {k} 块了，一块只能更正一块；要更正这一块，让 AI 另写一块。': 'Block {n} already corrects block {k}, and a block can correct only one. To correct this one, ask the AI for a new block.',
  '第 {n} 块已经指着第 {k} 块了，一块只能指一块；要更正这一块，让 AI 另写一块。': 'Block {n} already points at block {k}, and a block can point at only one. To correct this one, ask the AI for a new block.',
  '第 {n} 块已经指着另一块了，一块只能指一块；要更正这一块，让 AI 另写一块。': 'Block {n} already points at another block, and a block can point at only one. To correct this one, ask the AI for a new block.',
  '更正一处：两块都留着，新的那块记下它更正了哪一句。整条取代：旧的那块不再进打包，还在库里，能取回。不动：这条建议划掉。': 'Correct one point: both blocks stay, and the new one records which sentence it corrects. Replace in full: the old block leaves your packs, but stays in the library and can be taken back. Leave alone: the suggestion is dropped.',
  '这条建议说的两块里有一块已经不在了，清掉了。': 'One of the two blocks this suggestion was about is gone, so it was cleared.',
  '这张图读不出来': 'This image could not be read',
  '图片': 'image',
  '有 {n} 张图片没能放回原来的位置 —— 图还在这一块里，排到了正文后面。': '{n} {n|image|images} could not be put back in place — {n|it is|they are} still in the block, after the text.',
  '点一下看大图，双击编辑': 'Click to view, double-click to edit',
  '上一张': 'Previous',
  '下一张': 'Next',
  '这张图已经不在了': 'This image is no longer here',
  '这张图的注释（可以不写）': 'Caption for this image (optional)',
  '从这一块里删掉这张图（按「完成」才生效，Esc 放弃）': 'Delete this image from the block (takes effect on Done; Esc cancels)',
  '删掉这张图': 'Delete this image',
  '在图前面写字…': 'Write above the image…',
  '在图后面写字…': 'Write below the image…',
  '在两张图中间写字…': 'Write between the images…',
  '+ 图片注释': '+ Image caption',
  '这张图太大了（{n} MB），一张最多 {max} MB。': 'This image is too large ({n} MB). One image can be at most {max} MB.',
  '这不是能放进块里的图片（认 PNG、JPEG、GIF、WebP、TIFF）。': 'That is not an image a block can hold (PNG, JPEG, GIF, WebP or TIFF).',
  '那一块已经不在了，图片没有放进去。': 'That block is gone, so the image was not added.',
  '图片没能存进去：{msg}': 'The image could not be stored: {msg}',
  '不要这张': 'Remove this one',
  '一张图片（{w}×{h}）': 'An image ({w}×{h})',
  '等截图存好… 右下角的小图消失之后就有了': 'Waiting for the screenshot to be saved… it appears once the thumbnail in the corner goes away',
  '等截图存好… 右下角的小图消失之后就有了。不想等：在 ⌘⇧5 的「选项」里关掉「显示浮动缩略图」':
    'Waiting for the screenshot to be saved… it appears once the thumbnail in the corner goes away. To skip the wait, turn off “Show Floating Thumbnail” under Options in ⌘⇧5',
  '没等到这张截图 — 等右下角的小图消失后再双击 ⌥；或者在 ⌘⇧5 的「选项」里关掉「显示浮动缩略图」': 'The screenshot did not arrive — wait for the thumbnail in the corner to go away, then double-tap ⌥ again; or turn off “Show Floating Thumbnail” under Options in ⌘⇧5',
  '读不到桌面上的截图 — 到「系统设置 → 隐私与安全性 → 文件和文件夹」里给 Spool 打开「桌面」': 'Spool cannot read screenshots on the Desktop — turn on “Desktop Folder” for Spool in System Settings → Privacy & Security → Files and Folders',
  '这一份丢了数字或日期，不能进库 —— 先用上面那个「加回去」。':
    'This version has dropped a number or a date, so it may not enter your library \u2014 use \u201cAdd back\u201d above first.',
  '{n} 块换成了压缩稿。压缩前的原文留在每一块上，块的工具条上有个入口能打开看，也能换回去。':
    '{n} {n|block|blocks} replaced with the compressed version. Each keeps its pre-compression original: the block\u2019s toolbar can open it, and switch back to it.',
  '{n} 块换成了压缩稿。⚠️ 你关掉了「备份压缩前的原文」，原来的字没有了。':
    '{n} {n|block|blocks} replaced with the compressed version. \u26a0\ufe0f You turned off \u201ckeep the pre-compression original\u201d, so the original words are gone.',
  // S7①（2026-08-24）：压缩稿把 Spool 自己印的骨架行抄进了块正文 —— 真库里发生过两次。
  '压缩稿里有 {n} 行是 Spool 自己印的说明，不是你的字 —— 没有写进库。':
    '{n} {n|line|lines} in the compressed version {n|was|were} Spool\u2019s own printed {n|note|notes} rather than your words \u2014 {n|it was|they were} not written to your library.',
  // ⭐ S3（2026-08-24）：⛔ 这两句是「不许无声」那条的全部落点。
  '#{c} 更正的是 #{b} 里的一句话 —— #{b} 压完之后那句话找不回来了。更正还留着，只是不再划出是哪一句。':
    '#{c} corrects one sentence inside #{b} \u2014 after compressing #{b}, that sentence can no longer be found. The correction stays; it just no longer marks which sentence.',
  '有 {n} 条更正指的那句话，压完之后找不回来了。更正都还留着，只是不再划出是哪一句。':
    '{n} {n|correction points|corrections point} at a sentence that can no longer be found after compression. {n|It stays; it just no longer marks|They all stay; they just no longer mark} which sentence.',
  '已还原成压缩前的原文': 'Restored to the pre-compression original',
  '这一块压缩时没有留原文，还原不了。': 'No original was kept when this block was compressed, so it cannot be restored.',
  '备份压缩前的原文': 'Keep the pre-compression original',
  '压缩把块的正文换成更短的版本。留着原文，块的工具条上就有一个入口能打开看，也能随时换回去；关掉的话省一点磁盘，但压过就找不回原来的字了。':
    'Compression replaces a block\u2019s text with a shorter version. Keep the original and the block\u2019s toolbar gets a way to open it and to switch back at any time; turn this off to save a little disk, but the original words are then gone for good.',
  // ⭐ 2026-08-23（Ocean 第 5 条）：看压缩前的原文是一个**来回**的动作，不是一次单程的写库。
  '看看压缩前的原文': 'Show the text before compression',
  '收起压缩前的原文': 'Hide the text before compression',
  '压缩前的原文（只是给你看，库里存的还是上面那一份）':
    'The text before compression (shown for reading only \u2014 your library still holds the version above)',
  '用回这一份': 'Switch back to this',
  '把上面那段正文换成这一份原文。这一块从此当作没压过，以后还会被排进压缩。':
    'Replaces the text above with this original. The block then counts as never compressed, so it goes back into future compression runs.',
  '这个项目里 {n} 块已经压过了，这一次跳过它们 —— 压过一次就不再花第二笔钱。':
    '{n} {n|block|blocks} here {n|has|have} already been compressed and {n|is|are} skipped this time — no second charge for the same block.',
  '这个项目里每一块都压过了，没有新的可压。': 'Every block here has already been compressed; there is nothing new to compress.',
  '丢了数字或日期的压缩稿不许进库，以后开了写入这条也不放宽。':
    'A compressed version that has dropped a number or a date may never enter your library — that holds even once writing is unlocked.',
  '这一份现在就卡在这条上 —— 先用上面那个「加回去」。':
    'This one is stuck on exactly that \u2014 use \u201cAdd back\u201d above first.',
  '压缩前的原文会留在每一块上：随时打开来看，也随时换得回去。':
    'Each block keeps its pre-compression original: you can open it to read at any time, and switch back to it at any time.',
  '⚠️ 你在设置里关掉了「备份压缩前的原文」—— 这一次换过去，原来的字就没有了。':
    '\u26a0\ufe0f You turned off \u201ckeep the pre-compression original\u201d in settings \u2014 once this is swapped in, the original words are gone.',
  // D7：丢掉的数字给一个「加回去」。⚠️ 纯本地动作，不问模型、不花钱。
  // R4：整理是项目里的一个页签，不是一个会盖住一切的窗口。
  '内容': 'Blocks',
  // ⭐ 2026-08-23（Ocean 真手指验收）：「整理」那一个页签拆成了「压缩」和「查旧块」两个。
  // ⚠️ 「压缩」这个词本身在右栏那一格已经有了，⛔ 别在这儿再写一遍（同名键编译不过）。
  '压缩（在跑）': 'Compress (running)',
  '压缩（1）': 'Compress (1)',
  // ⭐ 2026-08-23 Ocean 改的名：「『查旧块』名字改成『过期检测』，更加贴切」。
  '过期检测': 'Out-of-date check',
  // P9C — the 「压缩」 / 「过期检测」 tabs while DeepSeek is off.
  '压缩：让 AI 把这个项目写短一点、合并重复的话。你一块对一块核对过之前，库里一个字都不动。用本机的 Claude Code / Codex，或者你自己的 API key。':
    'Compress: an AI writes this project shorter and merges what repeats. Nothing in your library changes until you have checked it block by block. Uses Claude Code / Codex on this computer, or your own API key.',
  '过期检测：让 AI 读一遍这个项目，找出已经被后面的块整条取代了的旧块。换不换由你一条一条定，你不点，库里一个字都不动。用本机的 Claude Code / Codex，或者你自己的 API key。':
    'Out-of-date check: an AI reads this project and finds old blocks that a later block replaces outright. You decide each one; until you click, nothing in your library changes. Uses Claude Code / Codex on this computer, or your own API key.',
  '过期检测（{n}）': 'Out-of-date check ({n})',
  '过期检测（在跑）': 'Out-of-date check (running)',
  '过期检测中': 'Checking dates',
  '正在查这个项目里有没有过期的块': 'Checking this project for blocks that have gone out of date',
  '正在读这个项目…': 'Reading this project\u2026',
  '再试一次': 'Try again',
  '这个项目有一份压好的，等你核对 —— 打开':
    'A compressed draft for this project is waiting to be checked \u2014 open it',
  // ⑥ 睡前排队，2026-08-23 从右栏搬进「压缩」页签（Ocean 第 4 条）。
  // ⭐ 2026-08-24 改的词（Ocean 第 3 条）：「一起压」→「自动压缩」，并把夜里跑的好处写出来。
  '今晚自动压缩 —— {at} 开始（现在排着 {n} 个）':
    'Compressed automatically tonight, starting {at} ({n} queued)',
  '排进今晚自动压缩（现在排着 {n} 个）':
    'Add to tonight\u2019s automatic compression ({n} queued)',
  '夜里跑更便宜 —— DeepSeek 在北京时间 00:30 到 08:30 半价（换别家就看那家的价目表）。而且你不用守在电脑前，早上起来核对就行。':
    'Nights cost less \u2014 DeepSeek charges half price between 00:30 and 08:30 Beijing time (on another provider, check that provider\u2019s price list). And you do not have to sit there waiting: check the drafts in the morning.',
  '正在按队列一个一个压…压完的会在各自项目的「压缩」页签上等你核对。':
    'Working through the queue one project at a time \u2014 each finished draft waits on that project\u2019s Compress tab.',
  // 项目管理那一行上的同一个开关 —— 多个项目一次勾完（Ocean 第 4 条后半句）。
  '排进今晚自动压缩': 'Add to tonight\u2019s run',
  '已排进今晚自动压缩': 'In tonight\u2019s run',
  '今晚 {at} 自动开始，排在一起的项目一个一个压，压完在各自项目的「压缩」页签上等你核对。几点开始在那一页上改。':
    'Starts automatically tonight at {at}: the queued projects are compressed one at a time, and each draft waits on that project\u2019s Compress tab. The start time is set there too.',
  '排进队里，等你按「现在就跑」或者定一个开始时间。压完在各自项目的「压缩」页签上等你核对。':
    'Queued until you press \u201cRun now\u201d or set a start time. Each finished draft waits on that project\u2019s Compress tab.',
  // 左侧边栏：正在压缩的那个项目（Ocean 2026-08-22）。
  '压缩中': 'Compressing',
  '这个项目正在压缩': 'This project is being compressed right now',
  '只压这一块（第 {n} 块）。库里一个字都不动。':
    'Compressing block #{n} only. Nothing in your library is touched.',
  '不要这一份': 'Discard this draft',
  '块数': 'Blocks',
  '长度': 'Length',
  '用时': 'Time',
  '花费': 'Cost',
  // Ocean 2026-08-22 第 6 条：模型自述折起来，「报告写简略一点」。
  '它说它删的是（{n} 条）': 'What it says it cut ({n})',
  // 同一天第 1 条：整理页上要指一句「去右边栏」。
  // D-c：坏结果自动重跑一次 —— 重压过必须说，不然那个钱数会莫名其妙翻倍。
  '第一次不合格，自动重压了一次；这是第二次的，钱是两次加起来的。':
    'The first attempt was unusable, so it ran once more. This is the second; the cost covers both.',
  '第一次不合格，重压那次没跑成；这还是第一次的，钱是两次加起来的。':
    'The first attempt was unusable and the retry did not go through. This is still the first; the cost covers both.',
  // D-a：压之前先在本地数一遍这个项目有多少重复。
  '这个项目里没找到重复的内容。压缩干的主要活是合并重复 —— 这一次大概压不短多少，钱可以省下来。':
    'No repeated content found in this project. Merging repeats is what compression mainly does — this run would not make it much shorter, so you can keep the money.',
  '这个项目里有 {n} 组内容重复，{b} 块可以并掉 —— 压缩合并的就是这些。':
    '{n} {n|group|groups} of repeated content here, {b} {b|block|blocks} that could be merged away — that is what compression merges.',
  '你从原文加回去了 {n} 处数字/日期 —— 那几行是你原文里的原话。':
    'You added back {n} {n|number/date|numbers/dates} from the original — those lines are your own words, verbatim.',
  '从原文加回去了 {n} 处数字/日期': 'Added back {n} {n|number/date|numbers/dates} from the original',
  '从原文加回去了 {n} 处数字/日期，其中 {m} 行接在了它原来所在的那一节末尾（不在块里）':
    'Added back {n} {n|number/date|numbers/dates} from the original; {m} {m|line|lines} went to the end of the section they came from, not inside a block',
  '这几处已经在压缩稿里了，不用再加。': 'These are already in the compressed version — nothing to add back.',
  '这 {n} 个补不回去：在压缩稿里找不到该把它们插在哪儿。重压一次吧。':
    'These {n} cannot be added back: there is nowhere in the compressed version to put them. Run the compression again.',
  '「只删重复」这一档在单块上基本无事可做：压缩干的主要活是合并重复，而重复是跨块的 —— 单独压一块，它看不见别的块。要删重复，压整个项目。':
    '\u201cOnly drop repeats\u201d has almost nothing to do on a single block: merging repeats is the main job, and repeats live ACROSS blocks — one block on its own cannot see the others. To drop repeats, compress the whole project.',
  '单独压一块，它只能把这一块自己的话说短，看不见别的块，也就删不掉跨块的重复。一块特别长（比如一整篇网页正文）的时候最划算。':
    'On its own, a block can only be said more briefly — it cannot see the other blocks, so it cannot drop repeats across them. Worth it when one block is very long (a whole web page, say).',

  // 四带的名字和悬停说明（band.ts）。⚠️ 以前这八条根本没进过 EN —— 英文界面上显示的是中文。
  // D6（2026-08-22）改名字的时候一起补上。
  '你自己写的': 'Written by you',
  '来源材料': 'Source material',
  'AI 写的整理稿': 'Write-up by an AI',
  '和 AI 的对话': 'A conversation with an AI',
  '没有来源标注 = 你自己敲进 Spool 的。pack 里权威最高的一带。':
    'No source label = you typed it into Spool yourself. The most authoritative band in a pack.',
  '来自邮件、机构页面、文件这类材料。pack 把它当作事实基准。':
    'From email, an institutional page, a file. A pack treats these as ground truth.',
  '另一个 AI 写的成篇解释。可以拿来当框架，不能当事实。':
    "Another AI's written-up explanation. Useful as framing, not as fact.",
  '和另一个 AI 的一问一答。里面的答案不可靠，可靠的是你反复在问什么。':
    'A back-and-forth with another AI. The answers in it are not reliable; what you kept asking is.',

  // §9.6.5 ④：按块配对，配不上要明说。
  '有 {n} 块在压缩稿里找不到 —— 下面按块标了出来。':
    '{n} {n|block is|blocks are} nowhere in the compressed version — marked block by block below.',
  '有 {n} 块是它自己编出来的编号。': '{n} {n|block carries|blocks carry} numbers the original never had.',
  '有 {n} 块在压缩稿里出现了不止一次（#{s}）—— 它把同样的内容写了两遍。':
    '{n} {n|block appears|blocks appear} more than once (#{s}) — it wrote the same content twice.',
  '你的批注、你划的重点、引用关系不会发给 AI —— 压完由 Spool 原样放回。':
    'Your annotations, highlights and citation links are never sent to the AI — Spool puts them back verbatim afterwards.',
  // R5（2026-08-22）：摘下来的批注/高亮没能原样放回去。⛔ 必须报，不能静默。
  '有 {n} 条批注/关系行没能放回去 —— 它们原来那一块在压缩稿里找不到了。':
    '{n} annotation/relation {n|line|lines} could not be put back — the block {n|it belongs|they belong} to is nowhere in the compressed version.',
  '有 {n} 处你划的重点没能放回去 —— 它所在那句话被改写了。':
    '{n} {n|highlight|highlights} could not be put back — the sentence holding {n|it|them} was rewritten.',
  '有本来要求一字不改保留的东西不见了 —— 下面按块标了出来：':
    'Something that had to survive word for word did not — marked block by block below:',
  '少了 {n} 条批注': '{n} {n|annotation is|annotations are} gone',
  '少了 {n} 条引用/替代关系 —— 这一块引的是哪一条、替代了哪一条，没了':
    '{n} citation/supersession {n|link is|links are} gone — which block this one cites or replaces is no longer recorded',
  '有 {n} 处成对引号被换成了直引号 —— 内容没变，「一字不改」这条破了。':
    'Curly quotes swapped for straight ones in {n} {n|place|places} — content unchanged, but \u201cword for word\u201d is broken.',
  '这一份没法按块对照 —— 压缩稿里切不出 pack 的条目格式（模型没照 #编号 那一行写）。退回整份文本对照。':
    'This one cannot be compared block by block — the compressed version has no pack entry lines (the model did not keep the #number format). Falling back to whole-text comparison.',
  '原文': 'Original',
  '（划掉的字没进压缩稿）': '(struck-through characters did not make it in)',
  '（有底色的字是它新写的）': '(shaded characters are what it wrote)',
  '你加回去的': 'you added this back',
  '（原文里没有这一块）': '(the original has no such block)',
  '这一块在压缩稿里找不到': 'This block is nowhere in the compressed version',
  '原文里没有这一块 —— 它自己编了一个编号':
    'The original has no such block — it invented this number',
  '它把这一块整个删掉了，或者合并进了别的块。左边那些话现在没有出处 —— 自己确认一遍。':
    'It dropped this block entirely, or merged it into another one. Nothing on the left has a home any more — check for yourself.',
  '少了一条批注：{s}': 'An annotation is gone: {s}',
  '少了你划的重点：{s}': 'A highlight of yours is gone: {s}',
  '少了一条引用/替代关系：{s}': 'A citation/supersession link is gone: {s}',
  '有 {n} 个数字/日期没了 —— 下面按块指出了是哪几句话。':
    '{n} {n|number/date is|numbers/dates are} gone — the {n|sentence it was in is|sentences they were in are} marked block by block below.',
  '全部加回去': 'Add all back',
  '这几句话里的数字/日期，压缩稿里没有了：':
    'The numbers/dates in these sentences are gone from the compressed version:',
  '加回去': 'Add back',
  '它写了一条你没写过的批注：{s}': 'It wrote an annotation you never wrote: {s}',

  // §9.6.4 ⑥：睡前排队、起床核对。
  '几点开始': 'Start at',
  '几分开始': 'Start at (minutes)',
  '24 小时制': '24-hour clock',
  '未定': 'Not set',
  '取消定时': 'Cancel the schedule',
  '现在就跑': 'Run now',
  '量一下…': 'measuring…',
  '{k} 千字': '{k}k characters',
  '合计': 'Total',
  // D2/D3（2026-08-22）：右栏分两段 —— 这个项目的结果不写项目名（就在它自己的栏里），
  // 别的项目的写清楚点了会切过去。
  '别的项目里压好的（{n}）': 'Compressed in other projects ({n})',
  '《{name}》—— 切过去核对': '{name} — switch over and check it',
  '会先切到《{name}》，再打开它的核对桌': 'Switches to {name} first, then opens its check table',
  '《{name}》没压成：{why}': '{name} did not compress: {why}',
  '核对完了，从单子上去掉': 'Checked — take it off the list',
  '这个项目已经不在了': 'that project is gone',
  '这个项目的上下文组不出来：{msg}': 'Could not assemble this project\u2019s context: {msg}',
  // P9V-2（10-24 第 192、196 – 202 条）：过期检测查整个工作区。⚠️ 三个按钮的名字和只查一个项目那一页一样。
  '整个〈{ws}〉（{n} 个项目）': 'All of “{ws}” ({n} {n|project|projects})',
  '只查这个项目': 'Just this project',
  '〈{name}〉#{n}': '“{name}” #{n}',
  '〈{name}〉': '“{name}”',
  '（已删除的项目）': '(deleted project)',
  '查整个〈{ws}〉：哪些旧块已经被别的块整条取代了（可以跨项目），哪些项目看起来已经结束了。你不点按钮，库里一个字都不动。':
    'Checks all of “{ws}”: which old blocks another block has replaced outright (across projects too), and which projects look finished. Nothing in your library changes unless you press a button.',
  '发了': 'Sent',
  '每月自动查的（{d}）': 'Monthly automatic check ({d})',
  '被取代的旧块（{n}）': 'Replaced blocks ({n})',
  '库里已经记着 {by} 更正了 {old}。再点「更正一处」只会把引文重写一遍；想让 {old} 不再进打包，点「整条取代」。':
    'The library already records {by} correcting {old}. Clicking “Correct one point” again only rewrites the quote; to keep {old} out of packs, click “Replace in full”.',
  '旧的 {b} 里：': 'In the older {b}: ',
  '新的 {b} 里：': 'In the newer {b}: ',
  '已更正一处：两块都留着，{by} 上记了一句「它更正了 {old}」。':
    'Corrected one point: both blocks stay, and {by} now carries a note saying it corrects {old}.',
  '已换：以后打包只带 {by}，{old} 不再放进去。': 'Replaced: packs now carry {by} only; {old} is left out.',
  '两块都留着，只在 {by} 上记一句「它更正了 {old}」。打包的时候两块还是都在，不会因此变短。':
    'Both blocks stay. {by} simply gets a note saying it corrects {old}. Packs still carry both, so nothing gets shorter.',
  '以后打包只带 {by}，{old} 不再放进去（它没被删，还在原来的项目里，也搜得到）。⚠️ {old} 很短：拿掉它之后打包出来反而会多几个字 —— 顶上去的那句「这一块已经被整条取代」比它本身还长。':
    'From now on packs carry {by} only; {old} is left out (it is not deleted — it stays in its project and is still searchable). ⚠️ {old} is short: leaving it out actually makes the pack a little longer, because the “replaced” line that stands in for it is longer than the block itself.',
  '以后打包只带 {by}，{old} 不再放进去（它没被删，还在原来的项目里，也搜得到）。':
    'From now on packs carry {by} only; {old} is left out (it is not deleted — it stays in its project and is still searchable).',
  '可能已经结束的项目（{n}）': 'Projects that may be finished ({n})',
  '〈{name}〉看起来已经结束了': '“{name}” looks finished',
  '它自己的原话：': 'In its own words: ',
  '{b} 里：': 'In {b}: ',
  '这个项目已经不在了。': 'That project is gone.',
  '已标完成。': 'Marked done.',
  '标完成': 'Mark done',
  '打开和项目顶上「完成」同一个面板，可以顺手写一句结论。以后要接着做，重新打开就行；一个工作区的项目全标完成，它会自己进归档。':
    'Opens the same panel as “Done” at the top of the project, where you can jot a one-line conclusion. To pick it up again later, just reopen it; when every project in a workspace is done, the workspace moves to the archive by itself.',
  '这个项目保持原样，这一条从单子上划掉。': 'The project stays as it is, and this line is struck off.',
  '这个工作区一共约 {a} 万字，超过一次能发的 {b} 万字，所以这一次没有发。':
    'This workspace comes to about {ac} characters — more than the {bc} one check can send — so nothing was sent this time.',
  '可以先只查这个项目，或者把已经做完的项目标完成。':
    'You can check just this project first, or mark the projects that are finished as done.',
  '查完了，这个工作区里没有旧块被整条取代，也没有看起来已经结束的项目。':
    'Done — no block in this workspace has been replaced outright, and no project looks finished.',
  '它会把这个工作区里 {n} 个没完成的项目一起发给 AI 看一遍，问两件事：有没有旧块被别的块整条取代了（可以跨项目），有没有项目看起来已经结束了。这一步要花钱。':
    'It sends the {n} unfinished {n|project|projects} in this workspace to the AI together and asks two things: has any old block been replaced outright by another block (across projects too), and does any project look finished. This step costs money.',
  '私密项目 {n} 个不发。': '{n} private {n|project is|projects are} not sent.',
  '这一页只连线、标完成，不改任何一块的正文。': 'This page only links blocks and marks projects done; it never changes any block’s text.',
  '它写的编号「{a}」「{b}」不是 Spool 发过去的那种写法，认不出是哪两块。':
    'It wrote “{a}” and “{b}”, which are not numbers in the form Spool sent, so there is no telling which blocks it meant.',
  '它说的「{a}」「{b}」里有一个项目这一次没有发过去。': 'One of the projects in “{a}” / “{b}” was not sent this time.',
  '它说的是 {old} 和 {by}，而那个项目里没有这个编号。': 'It named {old} and {by}, and that project has no such number.',
  '它说 {by} 取代了它自己。': 'It said {by} replaced itself.',
  '它说 {old} 里有这么一句：「{s}」—— 那个项目里没有这句话。':
    'It said {old} contains “{s}” — that sentence is not in that project.',
  '它说 {old} 里有这么一句：「{s}」—— 那一块里没有这句话。':
    'It said {old} contains “{s}” — that sentence is not in that block.',
  // P9V-4（第 198 条）：每月自动查一次。
  '每月自动查一次〈{ws}〉': 'Check all of “{ws}” once a month',
  '用 {vendor} 的 API（按字数花钱）。Spool 开着的时候才查；查到的放在这一页，页签上会有数，不进待审。':
    'Uses the {vendor} API (charged by length). Only while Spool is open; what it finds lands on this page with a count on the tab, not in Review.',
  '用本机的 {engine}。Spool 开着的时候才查；查到的放在这一页，页签上会有数，不进待审。':
    'Uses {engine} on this Mac. Only while Spool is open; what it finds lands on this page with a count on the tab, not in Review.',
  '下次大约 {d}。': 'Next around {d}.',
  '10 分钟内查下一次。': 'Next check within 10 minutes.',
  // P9V-5（第 197 条后半）：右栏看得出开没开每周自动跟进。
  '每周自动查 · 现在没有能联网搜索的 AI 连着，先不查': 'Searches weekly · no AI that can search the web is connected, so it is waiting',
  '每周自动查 · 10 分钟内查下一次': 'Searches weekly · next search within 10 minutes',
  '每周自动查 · 下次大约 {day}': 'Searches weekly · next around {day}',
  // P9Y（第 206、208 条）：项目连文件夹 + SPOOL.md。
  '连接的文件夹':
    'Linked folder',
  '连接文件夹…':
    'Connect a folder…',
  '上次同步 {day} · 还没选现状文件':
    'Last synced {day} · no state files picked yet',
  '上次同步 {day} · 之后改了 {n} 份现状文件':
    'Last synced {day} · {n} state {n|file|files} changed since',
  '上次同步 {day} · 现状文件没变':
    'Last synced {day} · state files unchanged',
  '更多':
    'More',
  '文件夹挪了位置，Spool 跟过去了。':
    'The folder moved; Spool followed it.',
  '改过':
    'changed',
  '没了':
    'gone',
  '现状':
    'state',
  '同步':
    'Sync',
  '位置':
    'Location',
  '现状文件':
    'State files',
  '还没选':
    'None chosen yet',
  '没变':
    'unchanged',
  '其他改动':
    'Other changes',
  '没有别的改动':
    'None',
  '另外 {n} 个文件有改动':
    '{n} other {n|file|files} changed',
  '{n} 次提交':
    '{n} {n|commit|commits}',
  '新增':
    'new',
  '删了':
    'gone',
  '还有 {n} 个':
    '{n} more',
  '让 AI 读到它':
    'Let AI read it',
  'SPOOL.md 里 Spool 那一段你改过，项目有变化时 Spool 先不覆盖。':
    'You edited Spool’s section of SPOOL.md, so Spool will not overwrite it when the project changes.',
  '看差别':
    'See the difference',
  '文件夹里没有 SPOOL.md 了。':
    'SPOOL.md is no longer in the folder.',
  'SPOOL.md 里没有 Spool 那一段了。':
    'Spool’s section is no longer in SPOOL.md.',
  '重新写一份':
    'Write it again',
  '改现状文件':
    'Change state files',
  '设为主项目':
    'Make main project',
  '换文件夹':
    'Change folder',
  '这个文件夹在一块没接上的磁盘上':
    'This folder is on a disk that is not connected',
  '这个文件夹在废纸篓里':
    'This folder is in the Trash',
  '这个文件夹已经删掉了':
    'This folder has been deleted',
  '找不到这个文件夹了':
    'Spool cannot find this folder',
  '勾 1 – 3 份写着「现在做什么、做到哪」的文件，比如计划、交接、README。AI 读这几份就知道现状；它们一改，Spool 就知道文件夹走到前面去了。':
    'Tick 1 – 3 files that say what is being done now and how far it has got — a plan, a hand-off, a README. An AI reads these to know where things stand, and when one changes Spool knows the folder has moved ahead.',
  '这个文件夹里没找到写给人看的文档。可以先不选，之后在卡片上再选。':
    'No documents written for people were found in this folder. You can skip this and pick later from the card.',
  '推荐':
    'Suggested',
  '带日期的一组，以后总读日期最新的那一份':
    'A dated series: from now on the newest by date is read',
  '最多 {n} 份。':
    '{n} at most.',
  '在这个文件夹里工作的 AI 不会自己去读 SPOOL.md。选一种或几种让它读到；都不选也行，之后在卡片上还能改。':
    'An AI working in this folder will not read SPOOL.md on its own. Pick one or more ways for it to see it — or none; you can change this later from the card.',
  '这个文件夹的 CLAUDE.md 加一行 @SPOOL.md':
    'Add the line @SPOOL.md to this folder’s CLAUDE.md',
  'Claude Code（VS Code、终端里的）开工时会把 SPOOL.md 一起读进去。':
    'Claude Code (in VS Code or the terminal) then reads SPOOL.md along with it when it starts.',
  '这个文件夹没有 CLAUDE.md，Spool 不会新建。':
    'This folder has no CLAUDE.md, and Spool will not create one.',
  '这个文件夹的 AGENTS.md 加一句「开工前先读 SPOOL.md」':
    'Add “read SPOOL.md before starting” to this folder’s AGENTS.md',
  'Codex（命令行和桌面版）读 AGENTS.md。它没有导入的写法，只能靠这句话。':
    'Codex (command line and desktop) reads AGENTS.md. It has no way to import a file, so it relies on this sentence.',
  '这个文件夹没有 AGENTS.md，Spool 不会新建。':
    'This folder has no AGENTS.md, and Spool will not create one.',
  '全局说明里加一句「工作目录里有 SPOOL.md 就先读它」':
    'Add “read SPOOL.md if the working folder has one” to the global instructions',
  '改「一键接入」写在 ~/.claude/CLAUDE.md、~/.codex/AGENTS.md 里的那一段。以后连的文件夹都算数；只对做过一键接入的客户端有用。':
    'Changes the section one-click setup wrote into ~/.claude/CLAUDE.md and ~/.codex/AGENTS.md. Covers every folder you link from now on; only works for clients set up with one-click setup.',
  '不读这些文件的 AI（比如 Claude 桌面版的普通聊天、ChatGPT），开工时把这句贴给它：':
    'For an AI that reads none of these files (a regular chat in the Claude desktop app, ChatGPT), paste this when you start:',
  '这个文件夹连着 Spool，开工前先读根目录的 SPOOL.md。':
    'This folder is linked to Spool. Read SPOOL.md at its top level before starting.',
  '复制好了':
    'Copied',
  '连好了：SPOOL.md 在「{name}」最外面':
    'Linked: SPOOL.md is at the top of “{name}”',
  '连上之后，Spool 会：':
    'Once linked, Spool will:',
  '列出里面的文件，看上次之后改了什么。只看文件名、大小和修改时间。':
    'List the files in it and see what changed since last time — names, sizes and modified times only.',
  '读你下一步勾的几份现状文件。':
    'Read the state files you tick in the next step.',
  '在这个文件夹最外面放一份 SPOOL.md，告诉在这里工作的 AI：对应哪个 Spool 项目、冲突时谁说了算、什么时候写回。你可以打开看、自己改。':
    'Put a SPOOL.md at the top of this folder that tells an AI working here which Spool project it belongs to, which side is the authority when they disagree, and when to write back. You can open it and edit it.',
  '不读代码，不在后台盯着，不调用 git。':
    'It does not read code, does not watch in the background, and does not run git.',
  '上层的 {path} 已经连着 Spool。这里会再有一份 SPOOL.md，在这个子文件夹里工作的 AI 读近的那份。':
    '{path} above is already linked to Spool. This folder gets a SPOOL.md of its own; an AI working in this subfolder reads the nearer one.',
  '下面的 {path} 已经连着 Spool，它那份 SPOOL.md 不受影响。':
    '{path} below is already linked to Spool; its SPOOL.md is not affected.',
  '文件夹里已经有一份 SPOOL.md。Spool 先备份，再把自己那一段放在最上面，你的内容留在下面。':
    'The folder already has a SPOOL.md. Spool backs it up first, then puts its own section at the top and keeps what you wrote below.',
  '{dirs} 被 .gitignore 忽略、里面文件太多，不列。':
    '{dirs} is ignored by .gitignore and holds too many files, so it is not listed.',
  '文件太多，Spool 只看前 20,000 个。':
    'Too many files: Spool looks at the first 20,000.',
  '这是一个 git 仓库。SPOOL.md 要不要跟着提交？':
    'This is a git repository. Should SPOOL.md be committed with it?',
  '只留在这台电脑（推荐）':
    'Keep it on this computer only (suggested)',
  '仓库公开也不会把你的 Spool 项目名推上 GitHub；不动 .gitignore。':
    'Even in a public repository your Spool project names never reach GitHub; .gitignore is untouched.',
  '换一台电脑 clone 下来没有这份文件，要在那台电脑的 Spool 里重新连一次。':
    'A clone on another computer has no such file; link it again in Spool on that computer.',
  '跟着提交':
    'Commit it',
  '别的电脑、合作者 clone 下来就有。':
    'Other computers and collaborators get it when they clone.',
  '项目名会进 git 历史；没装 Spool 的人看到这个文件没用。':
    'Project names go into the git history, and the file means nothing to anyone without Spool.',
  '好处：{x}':
    'Good: {x}',
  '代价：{x}':
    'Cost: {x}',
  '「只留在这台电脑」是往 .git/info/exclude 加一行 SPOOL.md。那是 git 自带的、只对这台电脑生效的忽略清单。':
    '“On this computer only” adds a SPOOL.md line to .git/info/exclude — git’s own ignore list that applies to this computer alone.',
  '哪几份文件写着现状':
    'Which files say where things stand',
  'SPOOL.md 跟不跟 git':
    'SPOOL.md and git',
  '第 {i} / {n} 步':
    'Step {i} of {n}',
  '上一步':
    'Back',
  '下一步':
    'Next',
  '换一个文件夹':
    'Change the folder',
  '断开，选新的':
    'Disconnect and choose',
  '先断开现在这个（{path}），再选新的。':
    'First the current one ({path}) is disconnected, then you choose the new one.',
  '{path} 里的 SPOOL.md 怎么办？':
    'What should happen to the SPOOL.md in {path}?',
  '删掉 Spool 那一段':
    'Remove Spool’s section',
  '只剩 Spool 放的那个标题时，整个文件一起删；CLAUDE.md、AGENTS.md、.git/info/exclude 里 Spool 加的那一行也拿掉（你改过的不动）。':
    'If only the heading Spool put there is left, the whole file goes; the lines Spool added to CLAUDE.md, AGENTS.md and .git/info/exclude go too (any you changed stay).',
  '留着':
    'Keep it',
  '文件夹里什么都不动。SPOOL.md 以后不再更新。':
    'Nothing in the folder changes. SPOOL.md is no longer updated.',
  'SPOOL.md 里 Spool 那一段':
    'Spool’s section of SPOOL.md',
  '留着我改的':
    'Keep my edit',
  '换成新的':
    'Use the new one',
  '带 − 的是文件里现在的样子（你改过的），带 + 的是 Spool 现在要写的。换成新的之前，旧的会先备份。':
    'Lines with − are what the file says now (your edit); lines with + are what Spool would write. The old version is backed up before it is replaced.',
  '这个文件挂上之后改过，Spool 已经重新读了它的文字。点开这个文件看过之后，这个标记就不再显示。':
    'This file changed after it was attached; Spool has read its text again. Once you open the file, this mark goes away.',
  '那个位置上已经没有这个文件夹了':
    'That folder is no longer there',
  '现状文件最多选 {n} 份':
    'Pick {n} state {n|file|files} at most',
  'Spool 现在找不到这个文件夹':
    'Spool cannot find this folder right now',
  '没改成：{msg}':
    'Not changed: {msg}',
  // P9Y 第二轮（第 210 条）：工作区连文件夹 + 工作区页面。
  'SPOOL.md 没改成：{msg}':
    'SPOOL.md was not updated: {msg}',
  '上层工作区「{ws}」连着 {path}，这个工作区的项目都写在那里的 SPOOL.md 里。':
    'The workspace above, “{ws}”, is linked to {path}; the projects here are listed in the SPOOL.md there.',
  '主项目':
    'Main project',
  '单击打开工作区页面，双击重命名':
    'Click to open the workspace page, double-click to rename',
  '在「{ws}」里 · ':
    'In “{ws}” · ',
  '在工作区里管理':
    'Manage in the workspace',
  '在这个文件夹里工作的 AI 默认写回这个项目':
    'An AI working in this folder writes back into this project by default',
  '它所在的工作区连着 {path}。设成私密会把它从那里的 SPOOL.md 里拿掉。':
    'Its workspace is linked to {path}. Making it private takes it out of the SPOOL.md there.',
  '工作区「{ws}」连着':
    'Linked through the workspace “{ws}”',
  '已完成 {n} 个':
    '{n} finished',
  '所在工作区还没连文件夹 · 去连接':
    'Its workspace has no linked folder · link one',
  '把「{ws}」连到文件夹「{name}」':
    'Link “{ws}” to the folder “{name}”',
  '把工作区「{title}」连到这个文件夹。工作区里没完成、不私密的项目都算它的，以后新建的也算；子工作区跟着它，除非另连一个。':
    'Link the workspace “{title}” to this folder. Every unfinished, non-private project in it belongs to the folder, including ones added later; sub-workspaces follow it unless they link a folder of their own.',
  '把这个工作区连到电脑上的一个文件夹（代码仓库、论文文件夹都行）。Spool 会看那里的计划改了没有，并放一份 SPOOL.md 告诉在那里工作的 AI 这些项目是怎么回事。':
    'Link this workspace to a folder on your computer (a code repository, a thesis folder). Spool watches whether the plan there has changed, and puts a SPOOL.md there telling the AI working in it what these projects are.',
  '断开工作区「{title}」和 {path}':
    'Disconnect the workspace “{title}” from {path}',
  '没有进行中的项目。':
    'No projects in progress.',
  '私密项目不写进 SPOOL.md，连这个文件夹的 AI 不知道它。':
    'A private project is not written into SPOOL.md; the AI working in this folder does not know it exists.',
  '给这个工作区另连一个文件夹…':
    'Link this workspace to a folder of its own…',
  '还有别的工作区连着这个文件夹的话，SPOOL.md 留着，只把这个工作区从里面拿掉。':
    'If other workspaces are linked to this folder too, SPOOL.md stays and only this workspace is taken out of it.',
  '这个工作区已经不在了。':
    'This workspace no longer exists.',
  '这个工作区已经连着一个文件夹了':
    'This workspace is already linked to a folder',
  '这个工作区没有连文件夹':
    'This workspace is not linked to a folder',
  '这个工作区里还没有项目。':
    'No projects in this workspace yet.',
  '这个文件夹已经连着工作区{them}，「{title}」会加进同一份 SPOOL.md。':
    'This folder is already linked to the workspace {them}; “{title}” will be added to the same SPOOL.md.',
  '连着 {path}':
    'Linked to {path}',
  '连着 {path}，那里的现状文件在上次同步之后改了':
    'Linked to {path}; a state file there changed since the last sync',
  '项目':
    'Projects',
  '选择其他文件…': 'Choose another file…',
  '选择现状文件': 'Choose a state file',
  '正在选择…': 'Choosing…',
  '可以选这个文件夹内的任意文件。Markdown、TXT 可读正文；PDF、DOCX 需启用文件文字提取，其他格式只追踪改动，不向 AI 提供正文。':
    'Choose any file inside this folder. Markdown and TXT can be read directly; PDF and DOCX need file text extraction enabled. Other formats are tracked for changes without sharing their contents with AI.',
  '只追踪改动，不向 AI 提供正文。': 'Tracks changes without sharing its contents with AI.',
  '只能选择连接文件夹内的文件': 'Choose a file inside the linked folder',
  '这个文件已经不在了': 'This file is no longer there',
  '请选择一个文件': 'Please choose a file',
  // P10 · 周回顾二（结构化）
  '截止 {date}': 'Due {date}',
  '做了什么': 'What moved',
  '卡在哪': 'Stuck on',
  '看到的信号': 'Signals',
  '建议动作': 'Suggested',
  '截止日期设成 {date}': 'Set the deadline to {date}',
  '加一条跟进：{text}': 'Add a follow-up: {text}',
  '依据：': 'Based on: ',
  '旧的：': 'Old: ',
  '新的：': 'New: ',
  '它引的原话在发过去的材料里找不到。': 'The words it quoted are not in the material that was sent.',
  '它写的项目名对不上 Spool 里的项目（或者对上了不止一个）。':
    'The project name it wrote matches no project in Spool (or more than one).',
  '两句原话在那个项目里找不到对应的块。': 'The two quotes do not match blocks in that project.',
  '两句原话落在同一块里。': 'Both quotes are in the same block.',
  '这不是 Spool 有的那几种动作。': 'That is not one of the actions Spool has.',
  '日期写得不对。': 'The date is not a real date.',
  '少了要填的内容。': 'Something it had to fill in is missing.',
  'AI 还说了 {n} 条，没放上来。这是 AI 没说对，不是你的项目有问题。下面是它的原话：':
    'The AI said {n} more, which are not shown above. That is the AI getting it wrong, not a problem with your projects. Here is what it said:',
  '这个项目已标完成，不再出建议动作。': 'This project is marked done, so it gets no suggested actions.',
  '截止日期从 {a} 改成 {b}': 'Move the deadline from {a} to {b}',
  '提一次整条取代（进待审）': 'Propose replacing the old block (goes to Review)',
  '提一次更正（进待审）': 'Propose a correction (goes to Review)',
  '截止日期已经是这一天。': 'The deadline is already that day.',
  '跟进里已经有这一条。': 'Already in the follow-up list.',
  '在待审里等你。': 'Waiting for you in Review.',
  '这两块已经处理过了。': 'Those two blocks were already dealt with.',
  '那两块已经不在了。': 'Those two blocks are gone.',
  '这一步没做成': 'That step did not go through',
  '{key} 可以撤销。': '{key} undoes it.',
  '周回顾更新了': 'Weekly review updated',
  '{p} 个项目 · {a} 条建议动作 · 点一下打开': '{p} {p|project|projects} · {a} suggested {a|action|actions} · click to open',
  '已改好。': 'Done.',
  '已加进跟进。': 'Added to follow-ups.',
  '这个项目已经标完成了，周回顾不碰它。': 'This project is marked done; the weekly review leaves it alone.',
  '关掉这条跟进：{line}': 'Close this follow-up: {line}',
  '已关掉。': 'Closed.',
  '这条跟进已经关掉了。': 'This follow-up is already closed.',
  '这条跟进已经不在了。': 'This follow-up is no longer there.',
  '它说的那条跟进在这个项目里找不到（或者已经关了）。': 'The follow-up it named is not open in this project (or was already closed).',
  '那是一条永久跟进，周回顾不关它。': 'That is a standing follow-up; the weekly review does not close it.',
};
