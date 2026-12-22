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
  '打开 DevTools（右键 → 检查）→ Console 查看完整堆栈信息。':
    'Open DevTools (right-click → Inspect) → Console for the full stack trace.',

  // Input Monitoring onboarding banner (2026-07-07; stale-grant recovery 2026-07-08;
  // rewritten 2026-08-02 for DESIGN_FIRST_RUN 拍板点 3/4 — the resting line names what
  // still works, and the quit-and-reopen instruction waits until the user has gone for
  // the grant; 2026-10-30 DISCOVERED-20261030-5 — both switches, one button each)
  '在其他 App 里捕捉需要打开两个开关：': 'Capture in other apps needs two switches:',
  '重启 Spool': 'Restart Spool',
  '输入监控': 'Input Monitoring',
  '辅助功能': 'Accessibility',
  '打开「{name}」': 'Open {name}',
  '让 Spool 能在其他 App 里识别连按两下 ⌥。不会记录你输入的任何内容。':
    'Lets Spool notice a double-tap ⌥ in other apps. Nothing you type is kept.',
  '让捕捉卡片一弹出就能直接打字，不用先点一下。':
    'Lets the capture card take your typing the moment it appears, without a click first.',
  '不开也能用：直接在下面写内容，或者在 Spool 里复制后连按两下 ⌥。':
    'Works without them too: write notes below, or copy inside Spool and double-tap ⌥.',
  '两个都打开后，重启一次 Spool 即可生效。':
    'Once both are on, restart Spool once for them to take effect.',
  // WORKPLAN-2026-08-20 §2.3 — Settings → 通用. A fresh install seeds this project itself;
  // the row is for libraries older than the feature, and for getting the sample back.
  '加载示例项目': 'Load the sample project',
  '一个已经积累了几周内容的项目，方便你看看打包结果长什么样。看完后整个删掉就行。':
    'A project with a few weeks already in it, so you can see what a pack looks like. Delete the whole thing when you are done with it.',
  '加载': 'Load',
  '已加载': 'Loaded',
  // WORKPLAN-2026-08-20 §2.2 — the card shown BEFORE the macOS grant dialog. macOS's own
  // sentence is "Spool would like to monitor input from your keyboard", which for a
  // product that never goes online is the worst possible first sentence about itself.
  // ⚠️ Keep these three lines true to double_tap.rs: with the grant the tap watches
  // FlagsChanged + LeftMouseDown + KeyDown, and the KeyDown branch stores one timestamp
  // when the chord is ⌘C/⌘X. Nothing typed is retained.
  '捕捉需要在系统设置里打开两个开关': 'Capture needs two switches in System Settings',
  'Spool 用它来判断两件事：你有没有连按两下 ⌥，以及在此之前是不是刚按过 ⌘C。':
    'Spool uses it to tell two things apart: whether you tapped ⌥ twice, and whether you had just pressed ⌘C before you did.',
  '不会留存你输入的任何内容。按 ⌘C 只会留下一个时间戳；其他所有按键看过即弃。':
    'Nothing you type is kept. A ⌘C press leaves one timestamp behind; every other key is looked at and dropped.',
  '捕捉卡片一弹出就能直接打字，不用先点一下——而且用于捕捉的连按两下 ⌥ 也不会顺带呼出其他 App。':
    'The capture card takes your typing the moment it appears, without a click first — and the double-tap ⌥ that captures does not also bring up another app.',
  'Spool 不联网，这两个权限也不会改变这一点：没有服务器，没有账号，你存的一切都留在这台电脑上。':
    'Spool does not go online, and these two permissions do not change that: no server, no account, what you save stays on this computer.',
  // capture.rs `wait_for_consent` (DISCOVERED-20261030-2): the Automation dialog now stays up.
  '点「继续」会打开系统设置的对应页面，把 Spool 旁边的开关打开就行。首次开启时，macOS 还会弹出自己的确认框。':
    'Continue opens that page of System Settings: turn on the switch next to Spool. The first time, macOS also asks in a dialog of its own.',
  '之后你第一次从其他 App 捕捉时，macOS 会弹窗问你允不允许 Spool 控制「System Events」——请点允许，否则块里没法记录内容来自哪个 App。':
    'Later, the first time you capture from another app, macOS asks whether Spool may control “System Events” — say yes, or blocks cannot record which app they came from.',
  // McpIntroCard (2026-11-21): asks once to turn the MCP server on.
  '让你的 AI 读取项目': 'Let your AI read your projects',
  '就是靠它，把 Spool 和你的 AI 连起来。': 'This is what connects Spool to your AI.',
  '打开后，你平时在用的 AI 客户端——Claude、ChatGPT 里的 Codex、Cursor 等——就能直接读取你的项目，并把结论写回项目里，省得你来回复制粘贴。':
    'Turn it on and the AI apps you already use — Claude, Codex in ChatGPT, Cursor and others — can read your projects directly and save their conclusions back, so you stop copying and pasting.',
  'Spool 本身始终保持离线；AI 读到的内容会交由对应的 AI 客户端处理，和你手动复制粘贴进去一样。AI 写入的所有内容都会署上它自己的名字，而你写下的字，只有你能改。':
    'Spool itself stays offline; what an AI reads is handled by that AI app, as with anything you paste into it. Anything an AI writes carries its name, and only you can change what you wrote.',
  '点击「打开 MCP」会带你前往「设置 → MCP」，在那里连接你使用的 AI 客户端。之后你随时都能在那里把它关掉。':
    '“Turn on MCP” takes you to Settings → MCP, where you connect the AI app you use. You can switch it off there at any time.',
  '打开 MCP': 'Turn on MCP',
  '以后再说': 'Not now',
  '继续': 'Continue',
  '已授权——重启 Spool 后生效': 'Granted — takes effect after Spool restarts',
  '立即重启 Spool': 'Restart Spool now',
  '已经授权了还是看到这条提示？可能是旧的授权失效了：在系统设置列表里选中 Spool，点 − 把它移除，完全退出并重新打开 Spool，允许新弹出的提示，然后再退出重启一次。':
    'Granted but still seeing this? The old grant may be stale: select Spool in the System Settings list and press − to remove it, fully quit and reopen Spool, allow the new prompt, then quit and restart once more.',

  // Sidebar
  '进行中': 'Active',
  '已搁置': 'Parked',
  // P9S-4: the project row's dot while an AI has written something not yet looked at.
  'AI 在这里添加了新内容': 'An AI added something new here',
  '聚焦': 'Focus',
  '收件箱': 'Inbox',
  '未分类': 'Unsorted',
  '无标题': 'Untitled',
  '（无标题）': '(untitled)',
  '工作区': 'Workspace',
  '新建工作区': 'New workspace',
  '新建项目': 'New project',
  '新建子工作区': 'New workspace inside',
  '移到最外层': 'Move to top level',
  '移入工作区': 'Move into workspace',
  '删除工作区': 'Delete workspace',
  '删除工作区（含里面的子工作区）': 'Delete workspace (and the ones inside it)',
  '删除项目': 'Delete project',
  '删除项目@many': 'Delete projects',
  '已选 {n} 个项目': '{n} {n|project|projects} selected',
  '{n} 个项目': '{n} {n|project|projects}',
  '删除这 {n} 个项目': '{n|Delete this project|Delete these {n} projects}',
  // 归档 (Ocean 2026-09-30 #9) — the rail's bottom section, the right-click item and its
  // confirmation (Sidebar/ArchiveWorkspaceDialog).
  '归档': 'Archive',
  '归档「{name}」': 'Archive “{name}”',
  '这会把 {n} 个项目标为完成，结论留空。':
    'This marks {n} {n|project|projects} as done, with the conclusion left blank.',
  '这个工作区会移到侧边栏底部的「归档」里。按 ⌘Z 可撤销。':
    'The workspace moves to Archive at the bottom of the sidebar. Press ⌘Z to undo.',
  '捕捉目标将从「{from}」切换到「{to}」。': 'Capture moves from “{from}” to “{to}”.',
  // DISCOVERED-20261112-7: a finished project stops being the capture target.
  '〈{from}〉已完成，捕捉目标已切换到〈{to}〉。': '‹{from}› is done, so capture now goes to ‹{to}›.',
  '没有其他未完成的项目了，捕捉目标仍留在「{from}」。':
    'No other unfinished project is left, so capture stays on “{from}”.',
  '展开': 'Expand',
  '收起': 'Collapse',
  '+ 创建第一个项目': '+ Create the first project',
  '双击重命名': 'Double-click to rename',
  // P9-1: a name the user gave was taken there, so it got 「 2」.
  '这个工作区里已经有叫「{name}」的项目了，所以这个已改名为「{renamed}」。':
    'This workspace already has a project called “{name}”, so this one is now “{renamed}”.',
  '这里已经有叫「{name}」的工作区了，所以这个已改名为「{renamed}」。':
    'There is already a workspace called “{name}” here, so this one is now “{renamed}”.',
  '当前捕捉目标': 'Current capture target',
  '设为捕捉目标': 'Set as capture target',
  '最近': 'Recent',
  '捕捉中': 'Capturing',
  '设为捕捉目标@short': 'Set capture',
  '捕捉到此': 'Capture here',
  '之后按 ⌘C 再连按两下 ⌥ 捕捉的内容都会存进这个项目': 'Future ⌘C + double-tap ⌥ captures land in this project',
  '从现在起捕捉的所有内容都会存进这个项目': 'Anything captured from now on lands in this project',
  '移至工作区': 'Move to workspace',
  '没有其他工作区': 'No other workspaces',
  '搜索全部内容（⌘⇧F）': 'Search everything (⌘⇧F)',
  '设置（⌘,）': 'Settings (⌘,)',
  '点下方的「+ 工作区」开始使用': 'Click + Workspace below to start',

  // Thread header
  '打包': 'Pack',
  '打包上下文（⌘⇧P）': 'Pack context (⌘⇧P)',
  '完成项目': 'Complete project',
  '重新打开': 'Reopen',
  '重新打开（会清除完成时间和结论）': 'Reopen (clears completion time and conclusion)',
  '概览': 'Digest',
  '全记录': 'Full record',
  '清除截止日期': 'Clear deadline',
  '写一句话摘要…': 'Write a one-line summary…',
  '+ 写一句话摘要': '+ Write a one-line summary',
  '写一句话摘要': 'Write a one-line summary',
  '点击编辑摘要': 'Click to edit summary',

  // Composer / mention
  '写点草稿…（Enter 发送，Shift+Enter 换行，@ 引用项目）':
    'Write a draft… (Enter to send, Shift+Enter for newline, @ to reference a project)',

  // Block item / actions
  '显示全部': 'Show all',
  '批注（可选）': 'Note (optional)',
  '完成': 'Done',
  '双击编辑（含批注）': 'Double-click to edit (incl. note)',
  '双击编辑批注': 'Double-click to edit note',
  // v14 (DESIGN_CONTEXT_HYGIENE §9.3 拍板乙): the badge on a note an AI wrote. The pack's
  // own `ai note:` marker stays English in every locale — it is a contract with the
  // receiving model (交接 §6.4) — but this one is read by the user, so it follows the app.
  'AI 批注': 'AI note',
  '高亮？': 'Highlight?',
  '取消高亮？': 'Remove highlight?',
  '取消选择': 'Deselect',
  '按住 Shift 点击可连续多选': 'Shift-click for range select',
  '选中这个块': 'Select this block',
  '置顶': 'Pin',
  '取消置顶': 'Unpin',
  '编辑': 'Edit',
  '高亮': 'Highlight',
  '取消高亮': 'Remove highlight',
  '批注': 'Note',
  '添加批注': 'Add note',
  '编辑正文': 'Edit text',
  '复制': 'Copy',
  '删除': 'Delete',
  '请先选中要高亮的文字': 'Select text to highlight first',
  '取消高亮（去掉 ==…==）': 'Remove highlight (strip ==…==)',
  '高亮（加上 ==选中内容==）': 'Highlight (wrap ==selection==)',
  '引用的项目': 'Referenced project',
  '原项目已删除': 'Original project was deleted',
  // P22A (Ocean 第 396 条): these three used to be Chinese in every language.
  '（已删除）': '(deleted)',
  // ⭐ S4（2026-08-24）：关系行读得懂 —— `cites` 也给动词，被引的块在别的项目就显项目名。
  '引用了': 'cites',
  '在「{title}」中': 'in “{title}”',
  '在另一个项目中': 'in another project',
  // ⛔ 2026-08-30：被引的那一块已经退役 —— 这一行在此之前说不出这件事。
  // ⭐ 用词跟着退役块自己头上那一行走（「已标记『不作数了』」），⛔ 不另起名字。
  '已不作数': 'no longer valid',
  '引用的块已不存在': 'Cited block no longer exists',

  // ⭐⭐ F2（Ocean 2026-08-30）—— 块级「来龙去脉」：**谁引用了我**，以及待审的三个动作。
  // ⚠️ 入向的三个动词是**方向相反的同一组事**，⛔ 不是上面那三个的重复：
  // 上面站在引用方说「我引用了 / 我整条取代了」，这里站在被引方说「谁引用了我」。
  '有 {n} 个块引用了这一块': '{n} {n|block cites|blocks cite} this one',
  '引用了这一块': 'cites this',
  '更正了这里的一处内容': 'corrects a point here',
  '整条替换了这个块': 'replaces this whole block',
  // ⛔ 施工单原话：「没有就明确写『未记录为什么引用』」—— 留白读不出「是没人写」
  // 还是「界面没显示」，而真库 58 条边 `ref_note` 一条都没有。
  '未记录原因': 'no reason recorded',
  // 「移除引用」（块上那一个）。P9S-2（2026-10-23）起没有「关系待审」那三个动作了。
  '移除引用': 'Remove the citation',
  // ⭐⭐ 2026-08-30（Ocean）：不作数的块默认折到一行。
  '点击展开': 'Click to open',
  '点击收起': 'Click to fold',

  // DESIGN_CONTEXT_HYGIENE §3.1 — supersession. The wording carries the whole promise:
  // a retired block leaves the CONTEXT, not the library, and every string here has to say
  // so, or 「不作数了」 reads as 「删掉了」 and nobody presses it.
  '不作数了（移出上下文，仍保留在资料库中）': 'No longer holds (drops out of context, stays in your library)',
  '仍然作数（放回上下文中）': 'It holds after all (put it back into context)',
  '已标为不作数 · 自 {when} 起移出上下文（仍保留在资料库中，仍可搜索）':
    'Marked as no longer holding · out of context since {when} (still in your library, still searchable)',
  // ⭐ S1（2026-08-24）：屏幕上这件事只许有一个名字 —— E3 的按钮、这条引用行的动词，全是「整条取代」。
  '整条替换了': 'replaces in full',
  '已被整条替换：': 'replaced in full by',
  '已被整条替换（替换它的那一块已删除）': 'replaced in full (the block that replaced it has been deleted)',
  '更正了其中一处：': 'corrects one point in:',
  '其中一处已被更正：': 'one point in this was corrected:',
  '点击跳转到该块': 'Click to jump to that block',
  // 2026-10-15（P9C 验收第一轮）：周回顾一个按钮 + 先选类型（本机 CLI / API）。
  '使用': 'With',
  '本地 CLI': 'Local CLI',
  '需要先安装 Claude Code 或 Codex（无额外费用）': 'Needs Claude Code or Codex installed first (no extra cost)',
  '使用你配置的接口和模型运行（按 token 计费）':
    'Run it on the endpoint and model you configured (billed per token)',
  '周回顾已完成——就在下方': 'The weekly review is done — it is right below',
  '周回顾未运行': 'The weekly review did not run',
  // W 批（2026-08-26）：选得了模型、读得出「一周」。
  // ⚠️ 「这一周」在英文里是格子上的一个标签，不是句子 —— 'This week' 而不是 'this week'。
  '自动运行将使用 {engine}。': 'The automatic run uses {engine}.',
  'CLI': 'CLI',
  '距离下次自动回顾还有 {n} 天。': 'Next automatic review: {n} {n|day|days} away.',
  '还没有成功运行过周回顾——下次检查时会自动运行一次。': 'No review has succeeded yet — the next check will run one.',
  '已到运行时间——下次检查时就会运行（Spool 每 10 分钟检查一次）。':
    'Due now — the next check will run it (Spool looks every ten minutes).',
  // ⚠️ codex 没有模型单子是**测量结论**，不是漏了（engine.rs CLAUDE_MODELS 那段）。
  // Ocean 2026-08-26 选的是「继续不给选，但界面上说清楚」。
  'codex 的模型名称来自它自己的服务器，本地无法查询，所以 Spool 不提供模型列表——会直接使用你 codex 账号的默认模型运行。':
    "codex's model names come from its own server and cannot be checked locally, so Spool offers no list — it runs on whatever your codex account defaults to.",
  '本周': 'This week',
  '本周没有成功运行过周回顾。': 'No review ran successfully this week.',
  // P9S-5: a project's name on its weekly-review card.
  '打开这个项目': 'Open this project',
  '还有 {n} 个未运行': '{n} more did not run',
  '删除这条失败记录': 'Delete this failed record',
  '无法删除': 'Could not delete it',
  // X 批（2026-08-26）：API 余额。⚠️「这家不报余额」和「查不到余额」是**两句不同的话**,
  // ⛔ 两者都不许显示成 0 —— 用户会按着一个假余额去安排事情。
  '该服务商未提供余额信息': 'This provider reports no balance',
  '无法读取余额': 'Could not read the balance',
  '查询余额': 'Check balance',
  '向接口查询剩余额度（查询余额本身不产生费用）':
    'Ask the endpoint how much is left (the balance query itself costs nothing)',
  '接口返回的余额，查询于 {time}。':
    'The balance the endpoint reported, checked at {time}.',
  // Q4（§2.Q4）：「摘要」页签。⚠️ 那两句说明是这一页的一部分，⛔ 不是装饰 ——
  // 不说清分工的话，用户第一反应是「这不就是批注吗」。
  // ⚠️ 页签叫「**块**摘要」，⛔ 不是光「摘要」—— Ocean 说的是「摘要」，但那两个字在
  // **同一屏上**已经被占了两次：`ThreadHeader` 的「摘要 / 全记录」是项目完成后的结论，
  // 项目头上那句「＋ 写一句话摘要」是项目的一句话。再来第三个「摘要」，中文界面上
  // 分不出来（英文那边更硬：`'摘要'` 这个键已经是 'Digest' 了，一个键不能两个译法）。
  '块简述': 'Gist',
  '块简述（{n}）': 'Gist ({n})',
  '块简述是一句用来让 AI 在其他地方认出这个块的说明——比如在搜索结果旁或引用行里。它不会进入打包结果。':
    'A gist is one line that lets an AI recognise this block ELSEWHERE — beside a search hit, on a citation line. It never goes into a pack.',
  '批注是你自己对这个块写的话，显示在这一块的顶部。这两者不是一回事，都可以留空。':
    'An annotation is what YOU have to say about this block, drawn at the top of it. They are not the same thing, and either may be left empty.',
  '这个项目里还没有块。块简述是为单个块写的一句话说明，等有了块再来写吧。':
    'This project has no blocks yet. A gist is one line written for a block, so come back once there are some.',
  '暂无块简述': 'No gist yet',
  '用一句话概括这个块整体在讲什么': 'One line saying what this block is as a whole',
  '点击编辑这一行': 'Click to edit this line',
  '可能过期': 'may be out of date',
  '这个块后来更正过，而这一行是在更正之前写的':
    'This block was corrected later, and this line was written before that correction',
  // Q1（§2.Q1）：引用行上那一句是 AI 写的「为什么引它」，⛔ 不是被引块的原话。
  'AI 写的：为什么引用这一块': 'Written by AI: why this block is cited',
  // 2026-08-19 — the correction, shown under the sentence it is about rather than as a pointer
  // somewhere else. 「你写的」 is the whole author distinction on screen: an AI's correction
  // carries its client label instead.
  '更正': 'Correction',
  '你写的': 'yours',
  // ⭐ S5（2026-08-24）：更正卡指回它划的那一句。
  '针对：': 'Marks: ',
  '取消更正': 'Cancel correction',
  // 2026-08-25：取消更正现在把那一块一起删掉（Ocean:「直接消失」），提示也跟着改。
  '取消这条更正——对应的更正块也会一并删除（按 ⌘Z 可恢复）':
    'Cancel this correction — the correcting block is deleted with it (⌘Z brings it back)',
  '更正选中的句子': 'Correct the selected sentence',
  // The floating prompt, beside 「标为重点?」 — Ocean 2026-08-19:「点击工具栏摩擦太大了」.
  '更正此处？': 'Correct this?',
  '先选中写错的句子': 'Select the sentence that is wrong first',
  '正在更正：': 'Correcting:',
  '写下正确内容': 'Write what is right',
  '保存更正': 'Save correction',
  '无法保存更正。': 'The correction could not be saved.',
  '跳转到这个项目': 'Jump to this project',
  '点击编辑来源': 'Click to edit source',
  '添加来源标注': 'Add source label',
  '标注来源': 'Label source',
  '+ 来源': '+ source',
  '无法打开附件': 'Could not open attachment',
  '已完成': 'Done',
  '确认删除': 'Confirm delete',
  '取消': 'Cancel',

  // Merge toolbar / thread picker
  '已选': 'Selected',
  '个': '', // measure word — dropped in English (rendered by sentence-level keys below)
  '把 {n} 个块合并成一块？按 ⌘Z 可撤销': 'Merge {n} into one? ⌘Z to undo',
  '确认': 'Confirm',
  '暂不': 'Not yet',
  '合并': 'Merge',
  '（无来源）': '(no source)',
  '正在合并…': 'Merging…',
  '合并选中的块': 'Merge selected blocks',
  '至少选中 2 个块才能合并': 'Select at least two blocks to merge',
  '复制到…': 'Copy to…',
  '把选中的块复制到其他项目': 'Copy selected blocks to another project',
  '删除这 {n} 个块？按 ⌘Z 可逐条恢复': '{n|Delete this block? ⌘Z restores it|Delete {n} blocks? ⌘Z restores them one at a time}',
  '删除选中的块': 'Delete selected blocks',
  '正在删除…': 'Deleting…',
  '已删除 {n} 个块': 'Deleted {n} {n|block|blocks}',
  '复制到… 搜索项目': 'Copy to… search projects',
  '没有匹配的项目': 'No matching projects',

  // Pack dialog
  '打包上下文': 'Pack context',
  '本地生成 · 可直接粘贴给 AI': 'Assembled locally · paste straight into an AI',
  '打包范围？': 'Pack range?',
  // DESIGN_CONTEXT_HYGIENE §1.1 — on by default (Ocean 2026-08-08), so the row states what
  // unticking it drops, not just what it is.
  '附上「阅读说明」': 'Include the "how to read this" instructions',
  '告诉另一个 AI 哪些内容可以当作依据、哪些只是别的 AI 写的。增加 {n} 个字符':
    'Tells the other AI which parts are authoritative and which are just another AI’s writing. Adds {n} {n|character|characters}',
  '全部': 'All',
  '仅置顶': 'Pinned only',
  '最近 7 天': 'Last 7 days',
  '最近 30 天': 'Last 30 days',
  '打包整个项目': 'Pack the whole project',
  '只打包置顶的块': 'Pack only pinned blocks',
  '只打包最近 7 天的内容': 'Pack only the last 7 days',
  '只打包最近 30 天的内容': 'Pack only the last 30 days',
  '关闭': 'Close',
  '详情': 'Details',
  '导出 .md': 'Export .md',
  '已导出': 'Exported',
  '无法导出——换个位置保存试试': "Couldn't export — try saving it somewhere else",

  // P8 — the files and images that go along with an exported pack.
  '包含的文件和图片': 'Files and images to include',
  '未找到': 'Not found',
  '打开离它最近的上级文件夹': 'Open the nearest folder',
  // P9-4: a project file that is not where Spool recorded it — which way it is gone
  // (lib/files/fileStatus.ts LOST_LABEL, read through t() there, so i18n-check cannot see them).
  '在废纸篓中': 'In the Trash',
  '已删除': 'Deleted',
  '所在磁盘未连接': 'Its disk is not connected',
  '已移动——位置未知': 'Moved — not sure where',
  '已移入系统或隐藏文件夹': 'Moved into a system or hidden folder',
  '无法打开：{why}': 'Cannot open it: {why}',
  '{n} 个找不到': '{n} missing',
  // Short on purpose: it sits on the file's own row, beside the name (the hover says the rest).
  '新位置': 'New place',
  '已从 {from}\n移到 {to}\nSpool 已经找到它的新位置。点击这个标记即可隐藏。':
    'Moved from {from}\nto {to}\nSpool followed it. Click this mark to hide it.',
  '查找文件': 'Look for it',
  '就是这个': 'This one',
  '选择所在位置': 'Choose where it is',
  '正在查找…': 'Looking…',
  '没找到同名文件': 'No file with this name was found',
  '找到 {n} 个同名文件': 'Found {n} with this name',
  '那个文件已不在原处': 'That file is not there any more',
  '在此选择文件夹': 'Choose a folder here',
  '在此选择文件': 'Choose a file here',
  '操作没成功，再试一次': 'That did not work. Try again',
  '{n} 张图片，共 {size}': '{n} {n|image|images}, {size} in all',
  '共 {n} 个文件，{size}': '{n} {n|file|files} in all, {size}',
  '已导出到 {path}': 'Exported to {path}',
  '已导出到 {path}（文件夹内的 {n} 个替身未复制）':
    'Exported to {path} ({n} {n|alias inside a folder was|aliases inside folders were} not copied)',
  '这些文件刚才还在，现在找不到了，因此未导出任何内容：{names}':
    'These files were there a moment ago and can no longer be found, so nothing was exported: {names}',
  '有张图片已不在资料库中，因此未导出任何内容。请关闭此窗口后重新打开。':
    'An image is no longer in the library, so nothing was exported. Close this and open it again.',

  // Workspace pack — DESIGN_WORKSPACE_PACK §1. ⚠️ The subtitle deliberately does NOT say
  // 「直接粘贴」 like the single-project one: this produces a folder, and §2.3 says handing the
  // AI one file out of it walks past the rules in INDEX.md.
  '打包整个工作区': 'Pack this whole workspace',
  '打包「{name}」': 'Pack “{name}”',
  '本地生成 · 导出为文件夹——把整个文件夹交给 AI 即可':
    'Assembled locally · exported as a folder — give the AI the whole folder',
  '（子工作区）': '(sub-workspace)',
  '{projects} 个项目 / {files} 个文件 · {chars} 个字符':
    '{projects} {projects|project|projects} / {files} {files|file|files} · {chars} {chars|character|characters}',
  '导出文件夹': 'Export folder',
  '正在导出…': 'Exporting…',
  '导出到哪个文件夹？': 'Export into which folder?',
  '已导出 {n} 个文件': 'Exported {n} {n|file|files}',
  '打开文件夹': 'Open folder',
  '无法读取项目——已取消导出': 'Could not read the projects — export cancelled',
  '已复制': 'Copied',
  '{packed} / {total} 个块 · {chars} 个字符': '{packed} / {total} {total|block|blocks} · {chars} {chars|char|chars}',
  // P14 (H3): the Pack dialog's line about files whose text the copy does not carry in full (+ hover list).
  '有 {n} 个文件的正文未完整包含在此次打包中——复制时请把它们一并发送，或直接使用「导出文件夹」':
    "Files whose text isn't all in this pack: {n} — send them along when you copy it, or use Export folder",
  '{name}：未开启「纳入打包」': '{name}: “In packs” is off',
  '{name}：仅包含前 {n} 个字符': '{name}: only the first {n} characters are in',
  '{name}：Spool 无法读取其中的文字': "{name}: Spool couldn't read its text",
  '{name}：Spool 没有它的文本': '{name}: Spool has no text for it',
  // P14 hotfix: a capture over MAX_CAPTURE_CHARS is refused.
  '本次复制的文字太多（{n} 个字符），超过了单次捕捉 {max} 个字符的上限。内容未保存，请分段复制并分别捕捉。':
    'Too much text this time ({n} characters) — over the {max}-character limit for one capture. Nothing was saved; copy it in parts and capture each.',

  // Search
  '搜索所有工作区和项目…': 'Search all workspaces and projects…',
  '输入关键词，搜索任意项目中的内容和批注': 'Type keywords to search content and notes in any project',
  '没找到相关内容——换个关键词试试？': 'Nothing found — try other keywords?',
  // P32-8：搜了几个词，这一条里只有一部分。
  '没有找到：{terms}': 'Not found: {terms}',
  '搜索失败：{msg}': 'Search failed: {msg}',
  '{n} 条结果': '{n} {n|result|results}',
  '全文搜索 · 完全本地运行': 'Full-text search · fully local',
  '↑↓ 选择 · ↵ 跳转 · esc 关闭': '↑↓ select · ↵ jump · esc close',
  '上一个匹配项（⇧⌘G / ⇧↵）': 'Previous match (⇧⌘G / ⇧↵)',
  '上一个匹配项': 'Previous match',
  '下一个匹配项（⌘G / ↵）': 'Next match (⌘G / ↵)',
  '下一个匹配项': 'Next match',
  '关闭查找': 'Close find',
  '浏览器自动化访问': 'Browser automation access',

  // Complete / digest
  '这个项目已完成。': 'This project is done.',
  '补充一条结论？': 'Add a conclusion?',
  '用一句话写下结论…（可留空）': 'Write a one-line conclusion… (can be left empty)',
  '结论': 'Conclusion',
  // DESIGN_PROJECT_FILES §3.2 — 「项目文件」, the right rail panel that replaced the block
  // action bar's 📎 and 🔗.
  '项目文件': 'Project files',
  '添加文件': 'Add file',
  '通过文件选择器添加文件': 'Add a file through the file picker',
  // P5-4 (Ocean 2026-09-30): a file the user adds is readable by an AI by default now.
  '这个项目里还没有文件。添加到这里的文件，AI 默认可以读取其中的文本——每个文件都有独立开关可以关闭。打包时默认不包含文件文本，除非你手动勾选。':
    'No files in this project yet. An AI can read the text of any file you add here — each file has its own switch to turn that off. Packs leave the text out unless you tick it.',
  // P9H-4 (DISCOVERED-20261016-1): a private project's files are out of every AI's reach through Spool.
  '私密项目：任何通过 Spool 连接的 AI 都无法读取这里的文件。打包时默认不包含文件文本，除非你手动勾选。':
    'Private project: no AI connected through Spool can read the files here. Packs leave the text out unless you tick it.',
  '从这个项目中移除（原文件不受影响）': 'Remove from this project (the file itself is untouched)',
  // P5 (Ocean 2026-10-05:「改为打包可读和 AI 可读，并且只有鼠标悬浮才显示」).
  '纳入打包': 'In packs',
  // DESIGN_PROJECT_FILES §5.1 ① — the standing grant, shown where the file is listed
  // because that is the only place it can be taken back.
  '允许 AI 读取': 'AI can read',
  '关闭后，AI 必须再次征得你同意才能读取这个文件。':
    'Turn it off and an AI has to ask you again before it can read this file.',
  '无法添加文件：{msg}': 'Could not add the file: {msg}',
  // P5 — a file hung off one block: that block's number, and the way back onto the project.
  '附在第 {n} 块上': 'Attached to block {n}',
  '改为挂在项目上（不再挂在这一块上，文件仍在这个项目里）':
    'Move to the project (no longer attached to this block; the file stays in this project)',
  '为这一块添加文件': 'Add a file to this block',
  // P5-3 — deleting blocks that have project files hung off them asks first.
  '你要删除的内容附带有文件': 'Files are attached to what you are deleting',
  '要把这些文件也一并从项目中移除吗？Spool 只是不再追踪它们——你电脑上的原文件不会被改动。':
    'Remove these files from the project too? Spool just stops keeping track of them — the files on your computer are not touched.',
  '如果保留，它们会继续留在这个项目里，转为直接归属于项目本身。': 'If you keep them, they stay in the project, attached to the project itself.',
  '保留在项目中': 'Keep in project',
  '一并从项目中移除': 'Remove from project too',
  '本次更新移除了「添加链接」功能。你之前添加的 {n} 条链接已被删除。':
    'This update removed the \u201cattach link\u201d feature. The {n} {n|link you had added has|links you had added have} been deleted.',

  // Digest / feed / misc
  '这个项目里还没有标记的重点。浏览全记录？': 'No marked highlights in this project. Browse the full record?',
  '查看全记录': 'View full record',
  '重点': 'Highlights',
  '按 ⌘C 复制，然后连按两下': 'Copy with ⌘C, then double-tap',
  '先复制，再按': 'Copy, then press',
  '即可捕捉第一条内容': 'to capture your first piece',
  '每次捕捉后都可以顺手写一句批注；也可以直接在下方输入。':
    'Each capture invites a quick note; or write below.',
  // Empty state without the Input Monitoring grant (DESIGN_FIRST_RUN 拍板点 2) — the
  // draft box is the one path that works with no permission at all.
  '在下面试一条——输入文字，按 Enter 就能保存，无需任何权限。':
    "Try one below — type, press Enter, it's saved. No permission needed.",
  '想把在其他软件里复制的内容存进来？去「设置」里选一个捕捉快捷键。':
    'Want to save what you copy in other apps? Pick a capture shortcut in Settings.',
  '想在任意软件里复制都能直接存到这里？这一步需要开启「输入监控」权限。':
    'Want copying in any app to save here? That step needs the Input Monitoring permission.',
  '设置截止日期': 'Set deadline',
  '截止日期': 'Deadline',
  '显示更早的 {n} 个块': 'Show {n} earlier {n|block|blocks}',
  'Spool 渲染出错': 'Spool hit a rendering error',
  '在左侧选一个项目，或按 ⌘N 新建项目': 'Pick a project on the left, or press ⌘N to create one',
  '{n} 天后': 'in {n}d',
  // Thread content size footnote (2026-07-07)
  '{n} 个字符': '{n} {n|char|chars}',
  '{n} 个字符 · 内容偏长': '{n} {n|char|chars} · getting long',
  '内容太多可能会影响打包的准确度——点击按范围打包':
    'This much content can make packs less accurate — click to pack with a range',
  '打包时会包含所有块正文 + 批注 + 附件文本':
    'All block content + annotations + attachment text included in packs',
  '今天': 'today',
  '明天': 'tomorrow',
  // 首日价值: the one-time line the third capture earns under the sidebar card, in the feed.
  '现在内容够打包了——按 ⌘⇧P 打包，然后粘贴给任意 AI。':
    'Enough to pack now — press ⌘⇧P and paste it to any AI.',
  // V2 (WORKPLAN §2.V2) — the reading gestures: the one-time first-run line.
  '所有块均已完整展开。按 ↓ / ↑ 可逐条浏览；右侧的刻度显示你当前所在的位置。':
    'Blocks open in full. Press ↓ / ↑ to step through them one at a time; the ticks on the right show where you are.',
  '松开即可将文件添加到此项目': 'Drop to add the file to this project',
  '今日已专注 {n} 分钟': 'focused {n} min today',
  // ⑧ 手动排版三档（2026-08-27）
  '标题': 'Heading',
  '正文': 'Body',
  '斜体': 'Italic',
  '将这一行设为标题（字号比正文略大）': 'Make this line a heading (a little larger than body)',
  '将这一行设为正文（取消标题和斜体格式）': 'Make this line body text (drops heading and italic)',
  '斜体（仅选中文字，未选中时则作用于整行）': 'Italic (the selection, or the whole line)',
  // ③ 长按 ⌥ 直接写笔记（2026-08-27）
  '写点什么…（Enter 保存，Shift+Enter 换行，Esc 丢弃）':
    'Write something… (Enter saves, Shift+Enter for a new line, Esc discards)',
  // 查找条（P1B A3，2026-10-01）：在本项目里查找，只留一个数。⚠️ 「处」= occurrence ——
  // 按一次回车走一处，⛔ 别译成 block。
  '在当前项目中查找': 'Find in this project',
  '在当前项目中查找…': 'Find in this project…',
  '不在当前项目中': 'not in this project',
  '本项目第 {i} / {n} 处': 'this project {i} of {n}',
  '当前项目中匹配的块': 'Matching blocks in this project',
  '在所有工作区中搜索': 'Search all workspaces for this',
  // P32-7：正在编辑一块的时候，同一条查找条查的是这一块（编辑面板里现在的字）。
  '在这一块里查找': 'Find in this block',
  '在这一块里查找…': 'Find in this block…',
  '不在这一块里': 'not in this block',
  '这一块第 {i} / {n} 处': 'this block {i} of {n}',
  // 对上的是这个人自己写的那句批注，不是这一块的正文。
  '批注匹配': 'note match',
  // 滑槽目录（P32）：谁写的，写在一行的末尾（AI 写的那几行两种语言都写「AI」）；那一块连一个字
  // 都没有的时候（只有附件、或者刚建出来）。
  '你': 'You',
  '（这个块没有文字）': '(no text in this block)',
  // 长块读到中间，时间线顶上那一行（编号和批注）的提示。
  '回到这一块的开头': 'Back to the start of this block',
  // V3 二轮 (Ocean 2026-08-25 验收) — the block editing panel.
  '正在编辑这个块 · 按 Esc 丢弃': 'Editing this block · Esc to discard',
  // P9D-1: the panel reopened on text that was never saved (Spool quit before 完成).
  '上次你没点「完成」——点「完成」保存，按 Esc 丢弃':
    "You didn't press Done on this last time. Done saves it, Esc throws it away",
  '上次你没点「完成」，且这个块后来又有改动——点「完成」会用当前版本覆盖，按 Esc 丢弃':
    "You didn't press Done on this last time. The block has changed since — Done replaces it with this version; Esc throws it away",
  // P9D-3: said once at launch, until 去看 or × (Spool often starts hidden).
  '上次你在〈{title}〉#{seq} 里没点「完成」——你写的内容还在':
    "You didn't press Done on “{title}” #{seq} last time — what you wrote is still there",
  '上次你在〈{title}〉的一个块里没点「完成」——你写的内容还在':
    "You didn't press Done on a block in “{title}” last time — what you wrote is still there",
  '上次你有 {n} 个块没点「完成」——你写的内容还在':
    "You didn't press Done on {n} {n|block|blocks} last time — what you wrote is still there",
  '去看看': 'Show me',
  'AI 批注 · 你编辑过': 'AI note · you edited it',
  '编辑这条 AI 批注（仍署名 AI，不算你写的）': "Edit this AI note (it stays the AI's, not yours)",
  // 旧账 §5-3: dates found inside a block's own text (DateNotices).
  '跳到这个块': 'Go to this block',
  '暂时隐藏——每个日期都会在提前两个月、一个月和一周时提醒':
    'Hide for now — every date is raised at two months, one month and one week out',
  '当前项目中还有 {n} 个日期': '{n} more {n|date|dates} in this project',
  '已逾期 {n} 天': '{n}d overdue',
  '刚刚': 'just now',
  '{n} 分钟前': '{n} min ago',
  '{n} 小时前': '{n} h ago',
  '{n} 天前': '{n} d ago',

  // Settings
  '设置': 'Settings',
  '通用': 'General',
  '快捷键': 'Shortcuts',
  '高级': 'Advanced',
  '登录时启动': 'Launch at login',
  '登录系统时自动运行，确保捕捉快捷键随时可用': 'Runs at login so capture shortcuts are always ready',
  '自动提取附件文字': 'Auto-extract attachment text',
  '读取 PDF / Word / 纯文本附件中的文字，用于打包输出。全程本地处理，不会上传。':
    'Reads PDF / Word / plain-text attachments for pack output. Fully local, nothing uploaded.',
  // 2026-11-21 (Ocean): no longer experimental — it is how most people reach their AI.
  'MCP 服务器': 'MCP server',
  '让支持 MCP 的 AI 工具（Claude、Cursor、…）直接拉取项目打包结果，告别手动复制粘贴。全程留在本机，不会联网。':
    'Lets MCP-capable AI tools (Claude, Cursor, …) pull project packs directly — from paste to zero-paste. Stays on this machine, nothing goes online.',
  '获取': 'Get it',
  '装好后就能在这里一键连接': 'Once installed, one-click connect works here',
  '这是当前块的编号——AI 提到「#12」时指的就是它。点击可定位到此块':
    'This block\u2019s number — when an AI says \u201c#12\u201d, this is what it means. Click to locate it',
  // 2026-08-18 (Ocean, Windows 验收 #4): the MCP page's prose collapsed into one ▸.
  '详情：连好后去哪里提问，以及连接会改动哪些文件':
    'Details: where to ask once connected, and which files hooking up touches',
  '去哪里提问，以及怎么说': 'Where to ask, and what to say',
  '连接会改动哪些文件': 'Which files hooking up touches',
  '各自的配置文件（修改前会先备份为 .bak）。连接 Codex 或 Claude Code 时，还会在它们的指令文件（~/.codex/AGENTS.md、~/.claude/CLAUDE.md）末尾追加一段说明，让 AI 在编辑同名本地文档前先到 Spool 里查一下对应项目。如需移除，删掉 spool:begin 和 spool:end 之间的全部内容即可。':
    "Each client's own config file (backed up to .bak first). Hooking up Codex or Claude Code also appends a section to their instruction files (~/.codex/AGENTS.md, ~/.claude/CLAUDE.md) telling the AI to look a project name up in Spool before editing a local document of the same name. Delete everything between spool:begin and spool:end to remove it.",
  '这一份 Codex 配置同时适用于三处：ChatGPT 桌面端里的 Codex 对话、Codex CLI 以及编辑器插件。普通的 ChatGPT 对话运行在云端，无法访问这台电脑。':
    "That one Codex config serves three things: the Codex conversation in the ChatGPT desktop app, the Codex CLI, and the editor extensions. An ordinary ChatGPT conversation runs in the cloud and cannot reach this machine.",
  '普通的 ChatGPT 对话无法访问这台电脑——那里连不上 Spool':
    'An ordinary ChatGPT conversation cannot reach this machine — no Spool there',
  'Visual Studio Code 还需要多点两下': 'Visual Studio Code needs two more clicks',
  '你的 AI 工具不在列表里？': 'Your AI tool is not on the list?',
  '复制配置': 'Copy config',
  '复制这段内容，粘贴到对应工具的 MCP 设置页面里。': "Copy this and paste it into that tool's own MCP settings page.",
  '已有其他工具连接': 'Something else has connected',
  '去哪里提问：使用 Claude Desktop 或 ChatGPT 里的 Codex 对话时，直接在聊天框里问；使用 Claude Code 时，在终端里问；使用 Cursor / Visual Studio Code / Windsurf 时，在编辑器的 AI 面板里问。':
    'Where to ask: in the chat box for Claude Desktop and for a Codex conversation in ChatGPT; in the terminal for Claude Code; in the editor’s AI panel for Cursor / Visual Studio Code / Windsurf.',
  '之后不用再回 Spool 操作——连好之后，Spool 会直接把记下的内容交过去。':
    ' Nothing to do back in Spool — once connected, Spool just hands the notes over.',
  '「帮我回顾一下〈…〉项目，然后考考我」': '"Help me review the ⟨…⟩ project, then quiz me on it"',
  '——读取整个项目（get_pack）': ' — reads the whole project (get_pack)',
  '「我这周都在忙些什么？」': '"What have I been working on this week?"',
  '——跨项目简报（get_digest）': ' — cross-project digest (get_digest)',
  '「把这个结论存进〈…〉，并附上批注说明它为什么重要」':
    '"File this conclusion into ⟨…⟩, with a note on why it matters"',
  '——存入项目（add_block；需开启「允许 AI 写入」）': ' — archives it (add_block; needs AI writes on)',
  '「我把这个话题归到哪个项目里了？」': '"Which project did I file this topic under?"',
  '——全资料库搜索（search_blocks）': ' — library-wide search (search_blocks)',
  '「帮我查查有没有重复捕捉的内容」': '"Check whether I captured anything twice"',
  '——查重报告（find_similar_blocks）': ' — duplicate report (find_similar_blocks)',
  '「给我的资料库做个体检」': '"Give my library a checkup"',
  '——资料库体检报告（check_library）': ' — hygiene report (check_library)',
  '允许 AI 写入': 'Allow AI writes',
  'AI 可以新建项目和追加块。AI 写入的块都会带有来源标注（例如 Claude · MCP），绝不会冒充你写的内容。':
    'AI can create projects and append blocks. Written blocks always carry a source label (e.g. Claude · MCP) — never disguised as your own writing.',
  '正在查找可执行文件路径…': 'Resolving executable path…',
  '✓ 已连接': '✓ Connected',
  '已写入——请重启客户端': 'Written — restart the client',
  '路径已变更': 'Path changed',
  '从未连接': 'never connected',
  '跟进使用': 'Follow-up uses',
  'MCP 未开启': 'MCP is off',
  '还没有 AI 连上': 'No AI has connected yet',
  // 2026-08-12 — the one client row whose product name covers two different capabilities.
  // "Codex" alone is accurate and unfindable; this is what keeps the word ChatGPT on the row
  // while saying which half of it works.
  // 2026-08-17 (Ocean, Windows 验收): the badge said 已接入 and the AI panel still could not
  // see Spool — every client reads its config at launch, and VS Code additionally refuses to
  // start a server that appeared while it was not looking. These say what is left to do.
  '{name}：请打开一个新的终端窗口——新窗口才会连上。':
    '{name}: open a NEW terminal window — that is the one that will be connected.',
  '{name}：请彻底退出后再重新打开（是退出整个应用，不只是关掉窗口）。':
    '{name}: quit it completely and reopen (quit the app, not just the window).',
  '{name}：请彻底退出后再重新打开。如果 AI 面板里还是看不到 Spool——按 ⌘⇧P，输入 MCP: List Servers，选择 spool，点击 Start Server。':
    '{name}: quit it completely and reopen. If the AI panel still cannot see Spool — press ⌘⇧P, type MCP: List Servers, pick spool, click Start Server.',
  '彻底退出 Visual Studio Code，然后重新打开。': 'Quit Visual Studio Code completely, then reopen it.',
  '打开 AI 面板（Copilot Chat），切换到 Agent 模式。':
    'Open the AI panel (Copilot Chat) and switch it to Agent mode.',
  '问它「我在 Spool 里有哪些项目？」——如果它列出了你的项目，就大功告成了，后面的步骤不用看。':
    'Ask it “what projects do I have in spool?” — if it lists them you are done; skip the rest.',
  '如果它还不知道 Spool：按 ⌘⇧P，输入 MCP: List Servers，选择 spool，点击 Start Server。':
    'If it does not know Spool: press ⌘⇧P, type MCP: List Servers, pick spool, click Start Server.',
  '还是不行的话：再按一次 ⌘⇧P，运行 Developer: Reload Window。':
    'Still nothing: press ⌘⇧P again and run Developer: Reload Window.',
  '为什么要多点这几下：对于在后台新增的 MCP 服务器，VS Code 必须等你手动确认一次才会启动。这一步 Spool 没法替你做。':
    'Why the extra clicks: VS Code will not start an MCP server that appeared while it was not looking until you say so once. Spool cannot do that part for you.',
  '正在写入…': 'Writing…',
  '更新配置': 'Update config',
  '连接': 'Connect',
  '当前为开发版——安装正式版后请重新连接': 'This is a dev build — reconnect after installing the release app',
  '文件夹名称': 'Folder name',
  // 换机器 — 导出/导入整个库 (DESIGN_LIBRARY_TRANSFER)
  '迁移到另一台电脑': 'Moving to another machine',
  '导出整个资料库': 'Export the whole library',
  '将所有内容保存为一个文件——拷到另一台电脑上导入即可。':
    'Saves everything to one file — carry it to the other machine and import it there.',
  '导出': 'Export',
  '导入资料库': 'Import a library',
  '将从别处导出的资料库合并到当前资料库中。本机原有的内容不会被改动。':
    'Merges a library exported elsewhere into this one. Nothing already here is changed.',
  '正在导入…': 'Importing…',
  '导入': 'Import',
  '已导出，{size}': 'Exported, {size}',
  '已导入 {workspaces} 个工作区、{threads} 个项目、{blocks} 个块':
    'Brought in {workspaces} {workspaces|workspace|workspaces}, {threads} {threads|project|projects}, {blocks} {blocks|block|blocks}',
  '该文件里的所有内容本机都已经有了': 'Everything in that file was already on this machine',
  '有 {n} 条记录本机已有，已跳过': '{n} {n|row was|rows were} already here and {n|was|were} skipped',
  '有 {n} 个文件不在这台电脑上——其中的文字已导入，只是无法直接打开原文件':
    "{n} {n|file is|files are} not on this machine — {n|its|their} text came across; only opening the file will fail",
  '重新加载以查看导入的内容': 'Reload to see what arrived',
  '这个文件就是当前电脑正在使用的资料库': 'That is the library this machine is already using',
  '该文件不是 Spool 资料库': 'That file is not a Spool library',
  '该资料库来自更新版本的 Spool（v{theirs}），当前版本仅支持 v{ours}。请先更新 Spool。':
    'That library comes from a newer Spool (v{theirs}); this one only understands v{ours}. Update Spool first.',
  '导入未成功——本机资料库未作任何改动': "That didn't go through — the library on this machine is unchanged",
  'spool-library-{date}.db': 'spool-library-{date}.db',
  '清空所有数据': 'Clear all data',
  '删除所有工作区、项目和块。此操作不可撤销。': 'Deletes every workspace, project and block. Irreversible.',
  '确认清空': 'Confirm clear',
  '正在清空…': 'Clearing…',
  '清空': 'Clear',

  // 2026-08-18 (Ocean, Windows 验收 #1) — the one-time card on the first ✕. Windows only;
  // components/CloseToTrayHint has the reasoning, including why the drag is the user's step.
  'Spool 仍在后台运行': 'Spool is still running',
  '它会在后台继续运行——这样捕捉快捷键才能随时响应。':
    'It keeps running in the background — the capture shortcut needs it alive.',
  '它的图标在屏幕右下角的 ∧ 里面。把它拖到任务栏上，就能一直看得到。':
    'Its icon is under the ∧ at the bottom-right of your screen. Drag it onto the taskbar and it will stay in sight.',
  '重新打开窗口：点击该图标。彻底退出：右键点击该图标 → 退出。':
    'To bring it back: click that icon. To really quit: right-click it → Quit.',
  '知道了': 'Got it',
  // 撤销确认卡片上的动作名（overlay/CaptureOverlay UNDO_OP_LABEL）。2026-08-18 新增 'create'
  // —— 自己在输入框里写下的一块，跟「捕获」是两回事。
  '你写的那句话': 'the line you wrote',
  // 2026-10-01 新增 'workspace_archive'（右键工作区 →「归档」）。⚠️ i18n-check 看不见常量表，这一条是手加的。
  '归档工作区': 'Archive workspace',
  // P10-3 新增 'review_action'（周回顾卡片上点了一个建议动作）。同样是手加的。
  '周回顾中的一步': 'a step from the weekly review',
  '界面语言，更改后立即生效。': 'UI language. Takes effect immediately.',
  // 情人节限定版 (2026-08-19) — the appearance switch, and the break card the theme brings with
  // it. Ocean: 「中英文都支持」.
  '外观': 'Appearance',
  // P9B-1 深浅色
  '浅色或深色': 'Light or dark',
  '跟随系统': 'Match system',
  '浅色': 'Light',
  '深色': 'Dark',
  '跟随系统设置，或手动选一种，立即生效。': 'Follow your computer, or pick one. Takes effect at once.',
  '配色、标题字体和背景样式，立即生效，不会影响你保存的任何内容。':
    'Colours, title face and background. Takes effect immediately; nothing you saved is touched.',
  '经典': 'Classic',
  '情人节': "Valentine's",
  // 正文字号三档 (2026-08-27)。三个档位是一把尺子上的刻度，英文也保持一个词。
  '块内文字大小': 'Block text size',
  '仅调整块内正文和批注的字号，侧边栏和菜单保持不变，立即生效。':
    'Changes the text and notes inside blocks only — sidebar and menus stay as they are. Takes effect immediately.',
  '小': 'Small',
  '中': 'Medium',
  '大': 'Large',
  // 休息提醒 (2026-08-19 second pass) — the lock, the sidebar clock and the Settings section.
  // ⚠️ 「歇一会儿」 and not 「休息提醒」 on the lock itself: it speaks to the person, it does not
  // name a feature. The feature is named only in Settings, where a name is what you look for.
  '歇一会儿': 'Take a break',
  '你已经连续专注了 {n} 分钟。起来活动一下——走两步、倒杯水、看看窗外。':
    "You've been focused for {n} {n|minute|minutes} straight. Get up and move — walk a bit, get some water, look out a window.",
  // The one sentence out of the study that answers the objection people actually have.
  '「活动 5 分钟能改善心情、缓解疲劳——而且产出不会因此下降。」':
    '\u201cFive minutes of movement lifts your mood and eases fatigue \u2014 and your output does not drop for it.\u201d',
  '——《英国运动医学杂志》，2026 年；一项近 2 万名成年人参与的真实场景研究':
    '\u2014 British Journal of Sports Medicine, 2026; a real-world study of nearly 20,000 adults',
  '结束休息，继续工作': 'End the break, back to work',
  '倒计时结束会自动解锁': 'It unlocks itself when the countdown runs out',
  // 休息提醒的浮窗 (Ocean 2026-08-22) — it floats over whatever app the user is in, so it
  // says the number rather than 「时间到了」: a card that interrupts has to be worth the
  // interruption in its first line.
  '已经连续专注 {n} 分钟了——起来活动一下': "That's {n} {n|minute|minutes} straight — get up and move",
  '点击回到 Spool 开始休息': 'Click to go back to Spool and start the break',
  '跳过这次': 'Skip this one',
  '{n} 分钟后休息': 'Break in {n} min',
  '休息提醒': 'Break reminder',
  '连续工作一段时间后，窗口会锁定 5 分钟，提醒你起来活动一下。两种外观下均可用。':
    'After a stretch of unbroken work the window locks for 5 minutes to get you up and moving. Available in both appearances.',
  '连续工作多久后提醒': 'Remind me after',
  '每次休息固定为 5 分钟——研究里的三种节奏都是休息 5 分钟，变的只是工作间隔。':
    'The break is always 5 minutes — all three schedules in the study used 5; only the work interval changed.',
  '{n} 分钟': '{n} min',
  '（推荐）': ' (recommended)',
  '为什么是 60 分钟：一项近 2 万人的研究发现':
    'Why 60 minutes: what a study of nearly 20,000 people found',
  '《英国运动医学杂志》2026 年最新一期发表了一项研究，让近 2 万名成年人在真实工作环境中尝试了三种节奏：每隔 30、60 或 120 分钟起身活动 5 分钟。':
    'A study in the latest 2026 issue of the British Journal of Sports Medicine had nearly 20,000 adults try three rhythms in their real working environments: 5 minutes of movement every 30, 60 or 120 minutes.',
  '研究发现：每 30 分钟休息一次缓解疲劳的效果最明显，但在实际工作中太频繁，很难常年坚持。综合考量「心情更好、疲劳更少」和「效率不降」，每 60 分钟活动 5 分钟是「黄金频率」——大多数人既能接受，也能长期坚持。':
    'The finding: breaking every 30 minutes relieved fatigue most strongly, but in real work it felt too frequent for people to keep up year after year. Weighing both \u201cbetter mood, less fatigue\u201d and \u201cno drop in productivity\u201d, 5 minutes of movement every 60 minutes proved to be the \u201cgolden frequency\u201d — the one most people accept and can sustain.',

  // DESIGN_AI_ENGINE §1.4 / §3 / §7 — the on-machine engine slot (claude or codex).
  // 2026-08-18 (Ocean): the resting line names the product, not the executable — see
  // The local engine's status line (AiSetup/LocalEngine since P9T).
  '✓ 已连接 {name}': '✓ Connected to {name}',
  '✓ 已连接 {name}（另外已安装 {n} 个）': '✓ Connected to {name} ({n} more installed)',
  '获取 Claude Code': 'Get Claude Code',
  '获取 Codex': 'Get Codex',
  // DESIGN_AI_ENGINE §7.8 — measured, not hedged: 20 requests per model per day, and one
  // follow-up run spends all of them. Per §7.4 the word 免费 never stands alone.
  'Gemini 的免费额度按模型单独计算，每个每天大约能跑 20 次。一个用完了，切到别的模型就能继续。':
    "Gemini's free allowance is counted per model — about 20 runs a day each. When one is used up, switching model gets you going again.",
  'Gemini CLI 撑不住联网跟进——跑一次就会把全部免费额度耗光。这项操作请切换到 Claude Code 或 Codex。':
    'The Gemini CLI cannot carry a web follow-up — one run uses up its whole free allowance. Switch to Claude Code or Codex for this one.',
  '单次运行时长上限': 'Time limit per run',
  '超时会自动停止。已经写进去的块会保留——Spool 只会追加内容，绝不会回滚。最长 10 分钟。':
    'Stops when it runs over. Blocks already written stay — Spool only ever appends, it never rolls back. 10 minutes maximum.',
  '分钟': 'min',
  // Ocean 2026-08-06 深夜: 「让所有功能变得精明扼要」— the action names are one word each
  // now. They also read correctly inside the running pill ('{action}中' → 「压缩中」).
  // ⚠️ These are LABELS only. The MCP tool / prompt names (distill, thread_health,
  // weekly_review) and the `engine_runs.action` values are unchanged — those are contracts
  // other clients read, not words the user picked the action by.
  '压缩': 'Compress',
  '查重': 'Dedupe',
  '周回顾': 'Weekly review',
  // P9B-3 周回顾顶上的「活动」(Ocean 第 13 条：中文「活动」、英文 Activity)
  '动态': 'Activity',
  '日均专注时间': 'Average focus per day',
  '小时': 'h',
  '每日专注时间': 'Focus per day',
  '无记录': 'no record',
  '还没到': 'still to come',
  '捕捉的': 'Captured',
  '你写的@legend': 'Written by you',
  'AI 写回的': 'Written back by AI',
  '捕捉的 {a} · 你写的 {b} · AI 写回的 {c}': 'Captured {a} · Written by you {b} · Written back by AI {c}',
  '本周没有新增块。': 'No blocks added this week.',
  '另外 {n} 个项目': '{n} more {n|project|projects}',
  '截止日期：': 'Due: ',
  '专注时间 = 坐在电脑前的时间（15 分钟内有键盘或鼠标操作）——和休息提醒用的是同一个计时器，不是花在某个具体项目上的时间。':
    'Focus time = time at the computer (keyboard or mouse used within 15 minutes) — the same clock as the break reminder. It is not time spent on any one project.',
  // 织布（Ocean 2026-10-17 选的 B）—— 左栏那一小块、底部的柜子、周回顾里那一节。
  // ⚠️ No plural forms in this dictionary, so the English is written around the count
  // («Stitches today: 3») rather than in front of a noun that would need one.
  '打开柜子': 'Open the cupboard',
  '今日针数：{n}': 'Stitches today: {n}',
  // The left-rail card keeps each line on one line (KnitPanel `Fact`), so this has to fit
  // ~160px of Geist 13px: «{n} more stitches to a new patch» ran past the card's border.
  '距下一块织片还差：{n} 针': 'Stitches to next patch: {n}',
  '已攒织片：{n}': 'Patches put by: {n}',
  '下一件：{item}': 'Next: {item}',
  '柜子装满了': 'Cupboard is full',
  '柜子': 'Cupboard',
  '关上柜子': 'Close the cupboard',
  '手头织片：{n} · 累计织成：{m}': 'Patches in hand: {n} · knitted in all: {m}',
  '织于 {d}': 'made {d}',
  '需要 {n} 块织片': 'Takes {n} {n|patch|patches}',
  '还差 {n} 块织片': '{n} {n|patch|patches} short',
  '织{item}': 'Knit the {item}',
  '一针 = 你自己的一块内容（捕捉的或你亲手写的都算，AI 写的块不算）。每 {n} 针织成一块织片，攒够织片就能织下一件东西。':
    'One stitch = one block of your own (captured or written by you; blocks written by an AI do not count). {n} {n|stitch makes|stitches make} a patch. Put by enough patches and you can knit the next thing.',
  // 柜子里的东西，按难度四层（入门 / 简单 / 中级 / 熟练 —— 毛线行业通用的四档）。
  '入门': 'Beginner',
  '简单': 'Easy',
  '进阶': 'Intermediate',
  '高手': 'Experienced',
  '洗碗巾': 'dishcloth',
  '杯垫': 'coaster',
  '书签': 'bookmark',
  '发带': 'headband',
  '围巾': 'scarf',
  '抱枕套': 'cushion cover',
  '袖套': 'arm warmers',
  '脖套': 'cowl',
  '买菜袋': 'market bag',
  '婴儿毯': 'baby blanket',
  '茶壶套': 'tea cosy',
  '毛线帽': 'beanie',
  '连指手套': 'mittens',
  '袜子': 'socks',
  '麻花围巾': 'cable scarf',
  '拖鞋': 'slippers',
  '泰迪熊': 'teddy bear',
  '菱形格背心': 'argyle vest',
  '提花毛线帽': 'colourwork hat',
  '开衫': 'cardigan',
  '蕾丝披肩': 'lace shawl',
  '麻花毛衣': 'cable sweater',
  '费尔岛毛衣': 'Fair Isle sweater',
  '拼块毛毯': 'patchwork blanket',
  '织好了{item}，放进柜子里了。': 'Knitted the {item} and put it in the cupboard.',
  '未能保存——{item}没有织成。': 'Could not save — the {item} was not knitted.',
  '本周编织': 'Knitted this week',
  '本周编织：{n} 针，{m} 块织片': 'Knitted this week: {n} {n|stitch|stitches}, {m} {m|patch|patches}',
  '织成': 'made',
  // DESIGN_FOLLOW_UP §3.2/§3.3 — the follow-up brief and the one action that goes outside.
  '跟进': 'Follow up',
  // §11.2-E (Ocean 2026-08-11): it used to call itself 「起草跟进目标」, which reads like
  // paperwork. Same mechanism, named after what it is FOR — the AI reads the project and
  // says what is still open.
  '找出还没解决的事': 'Find what is still unresolved',
  '这个项目需要盯着什么？': 'What should this project watch?',
  '让 AI 看看还缺什么': 'Let the AI see what is missing',
  'AI 正在阅读这个项目…': 'The AI is reading this project…',
  '这一步只读取你的资料库，不会联网。': 'This step only reads your library. It does not go online.',
  // 2026-08-18 (Ocean, Windows 验收 #5): what replaces the drafting button when there is no
  // local CLI — the list is not an engine feature, so its absence needs naming, not hiding.
  '这台电脑上没有配置 AI 引擎，Spool 不会自己去检查这些跟进项。你通过 MCP 连接的 AI（Claude、ChatGPT 里的 Codex、…）可以读取、添加，也能帮你关掉。':
    'No AI engine on this machine, so Spool will not go and check these lines itself. The AI you connected over MCP (Claude, Codex inside ChatGPT, …) can read them, add one, and close one for you.',
  '未能保存：{msg}': 'Could not save: {msg}',
  '跟进：有 {n} 项等你处理': 'Follow up: {n} {n|item|items} waiting for you',
  '跟进：这次没有新发现': 'Follow up: nothing new this time',
  '跟进：有 {n} 项等你处理，另有 {m} 项待你拍板（在右侧）':
    'Follow up: {n} {n|item|items} waiting for you, and {m} for you to decide (on the right)',
  '跟进：有 {n} 项待你拍板，在右侧': 'Follow up: {n} for you to decide, on the right',

  // M2 §1.2 — the running pill, and what the queue behind it says.
  '正在{action}': '{action} running',
  '正在{action} · 还有 {n} 项排队': '{action} running · {n} waiting',
  '点击停止。已经写进去的块会保留——Spool 只会追加内容。':
    'Click to stop. Blocks already written stay — Spool only ever appends.',
  // 2026-08-25 —— 周回顾那一屏自己的停止键（它不挂右边栏,LiveRun 够不着）。
  '点击停止。回顾中断后无法接着跑——下次点击会从头开始。':
    'Click to stop. A stopped review cannot resume — the next click starts it over.',
  '这个项目已经在队列里了——等它跑完再说': 'This project is already in the queue — let it finish',
  // §1.3 — how a finished run reports itself.
  '{action}：AI 写入了 {n} 个块': '{action}: the AI filed {n} {n|block|blocks}',
  '{action}：已完成，没有写入新内容': '{action}: finished, nothing new was written',
  '已停止{action}': 'Stopped {action}',
  '已停止{action}。已经写进去的 {n} 个块会保留——Spool 只会追加，绝不会回滚。':
    'Stopped {action}. The {n} {n|block|blocks} already written {n|stays|stay} — Spool only appends, it never rolls back.',
  '{action}未能运行': '{action} did not run',
  '{action}未能完成，已经写进去的 {n} 个块会保留。':
    '{action} did not finish. The {n} {n|block|blocks} already written {n|stays|stay}.',
  // '详情' already has a key above (the permission banner's).
  '收起详情': 'Hide details',

  // DESIGN_AI_ENGINE M3 — the "AI 活动" fold.
  '{source} · {when} · {n} 个块': '{source} · {when} · {n} {n|block|blocks}',
  '写入了 {n} 个块': 'filed {n} {n|block|blocks}',
  '你手动停止了': 'you stopped it',
  '未能运行': 'did not run',
  '跳转到这个块': 'Jump to this block',

  // DESIGN_MCP_WRITE_ROLE §4.3 — the review screen for AI proposals.
  'AI 提议了 {n} 项内容，等你确认——尚未存入资料库':
    '{n} {n|item|items} an AI proposed, waiting for you — not in your library yet',
  'AI 提议的内容，等你确认': 'Proposed by an AI, waiting for you',
  '这些内容都还没进你的资料库。只有你点头同意才会存下来；点「不用了」就会直接丢弃，就像没发生过一样。':
    'None of this is in your library yet. It is stored only if you say yes; "No thanks" makes it as if it never happened.',
  '目前没有待确认的内容。': 'Nothing waiting for you.',
  '{client} 提议了 {n} 项内容': '{client} proposed {n} {n|item|items}',
  '{n} 天后失效': 'void in {n}d',
  '原文段落——已存入〈{title}〉，标注为「{source}」':
    'Original passage — stored in ‹{title}›, labelled “{source}”',
  // §4.4-bis: the second half of the passage block's source label. Not decoration — it is
  // what tells a model reading the pack that these are the user's words, not the AI's.
  '你自己的段落': "user's own passage",
  '下面每一项都会引用这段原文，这段原文自己也算作一个块。':
    'Each item below will cite this passage. The passage itself counts as one block too.',
  '存入〈{title}〉': 'into ‹{title}›',
  // v14 (§9.3 拍板甲): approving this item also marks one point in an existing block as
  // corrected. The old block keeps its text and stays in every pack — but the user is
  // agreeing to something beyond "store this", so the screen has to say so.
  // ⭐ S6（2026-08-24，Ocean 选乙）：审阅面上引文和更正正文并排摆。
  '将在旧块中标出这一段': 'Will mark this span in the older block',
  '这条更正的内容': 'What this correction says',
  '把两边对照着看：左边标出的范围，是不是正好对应右边要更正的那一点？要是标得太宽，没被更正的句子也会跟着被标出来。':
    'Read the two side by side: is the span on the left exactly the point being corrected on the right? Mark too wide, and sentences nobody corrected get flagged too.',
  '更正已有块': 'corrects an existing block',
  '全部存入（{n} 个块）': '{n|Store this block|Store all {n} blocks}',
  '存入这 {n} 个块': '{n|Store this block|Store these {n} blocks}',
  '不用了': 'No thanks',
  '直接丢掉，不留痕迹': 'Throws it away and leaves no trace',
  '有 {n} 批内容超过 7 天未确认，已自动失效。':
    '{n} {n|batch|batches} expired after 7 days without review, and {n|is|are} void.',
  '清除': 'Clear',
  '已存入 {n} 个块': 'Stored {n} {n|block|blocks}',
  '未能存入：{msg}': 'Could not store: {msg}',
  // DESIGN_PROJECT_FILES §3.4 — an AI asking to read files the user put in a project.
  '{client} 想要读取〈{title}〉中的 {n} 个文件': '{client} wants to read {n} {n|file|files} in ‹{title}›',
  '它说要拿来做什么': 'What it says it needs them for',
  '点同意即长期授权，之后它都能读取这些文件。如果想收回权限，到这个项目右侧的「项目文件」下取消勾选对应文件即可。':
    'Saying yes is standing permission: it can read these files from now on. To take it back, untick the file under “Project files” on the right of this project.',
  '允许读取': 'Let it read them',
  '不允许': 'No',
  '已允许 AI 读取这 {n} 个文件。你可以随时在「项目文件」下取消勾选。':
    '{n} {n|file is|files are} now readable by an AI. You can untick {n|it|them} under Project files at any time.',
  '未能授权：{msg}': 'Could not grant it: {msg}',
  // P6-3 — an AI proposing a file from the user's computer: attach it, or a newer version of one.
  '{client} 提议往〈{title}〉添加一个附件': '{client} proposes attaching a file to ‹{title}›',
  '{client} 提议用新版本替换〈{title}〉中的「{old}」':
    '{client} proposes a newer version to replace “{old}” in ‹{title}›',
  '它自己说的理由': 'Why, in its words',
  // P15-4 — the capture-target switcher (double-tap ⇧ / Shift).
  '连按两下 ⇧ 切换捕捉目标': 'Double-tap ⇧ to switch the capture target',
  '连按两下 Shift 切换捕捉目标': 'Double-tap Shift to switch the capture target',
  '打开后在任何软件里都能用：鼠标指针处会弹出项目列表——滚动切换，点选一个，或点列表外任意处确定。连着切两次大小写也会触发；PyCharm 等软件也会用连按两下 Shift 打开搜索。':
    'When on, it works in any app: a list of your projects opens at the mouse pointer — scroll to change, click one or click anywhere outside to settle. Tapping Shift twice in a row to switch case or input language opens it too, and apps like PyCharm open search on a double Shift.',
  '捕捉目标': 'Capture into',
  '还没有未完成的项目': 'No unfinished projects yet',
  '私密': 'Private',
  '当前': 'now',
  '滚动切换 · 点选一个，或点外部完成': 'Scroll to change · click one, or click outside to finish',
  // P15-2 — an AI proposing to link a workspace to a folder, or to swap a linked workspace's state files.
  '{client} 提议为工作区「{ws}」设置新的现状文件': '{client} proposes new state files for the workspace “{ws}”',
  '{client} 提议把工作区「{ws}」关联到文件夹': '{client} proposes linking the workspace “{ws}” to a folder',
  '当前读取：': 'Reads now: ',
  '（无）': '(none)',
  '改为：': 'Change to: ',
  '现状文件：': 'State files: ',
  '主项目：': 'Main project: ',
  '「{ws}」已不再关联这个文件夹，这条提议不再适用。':
    '“{ws}” is no longer linked to this folder, so this proposal no longer applies.',
  '「{ws}」现在已关联到 {path}，这条提议不再适用。':
    '“{ws}” is already linked to {path} now, so this proposal no longer applies.',
  '同意后，Spool 将改读这些文件，并同步更新该文件夹中 SPOOL.md 里的 Spool 专属部分。':
    'Approve and Spool reads these files instead; Spool’s own section of the folder’s SPOOL.md is updated to match.',
  '点击「关联…」会打开常规的文件夹关联步骤：Spool 会在该文件夹根目录创建 SPOOL.md；git 和 CLAUDE.md / AGENTS.md 的步骤可由你自选。现状文件会按提议默认勾选，你可以自行调整。直到最后一步完成前，都不会正式建立关联。':
    '“Link…” opens the usual steps for linking a folder: Spool puts a SPOOL.md at the top of this folder; the git and CLAUDE.md / AGENTS.md steps are your choice. The state files start ticked as it suggested, and you can change them. Nothing is linked until the last step.',
  '采用这些文件': 'Use these',
  '关联…': 'Link…',
  '「{ws}」已不再关联这个文件夹，未做任何改动。': '“{ws}” is no longer linked to this folder; nothing was changed.',
  '「{ws}」的现状文件已更改。': 'The state files of “{ws}” are changed.',
  '同意后，该文件会添加到当前项目，AI 也能读取其中的文字（你随时可以在右侧面板中关闭）。':
    'Approve and it is attached to this project, and an AI can read its text too (you can turn that off in the right panel at any time).',
  '同意后，该文件会添加到第 {n} 块，AI 也能读取其中的文字（你随时可以在右侧面板中关闭）。':
    'Approve and it is attached to block {n}, and an AI can read its text too (you can turn that off in the right panel at any time).',
  '原定要添加到的块已删除。同意后，该文件会改为添加到当前项目，AI 也能读取其中的文字（你随时可以在右侧面板中关闭）。':
    'The block it was meant for has been deleted. Approve and it is attached to this project instead, and an AI can read its text too (you can turn that off in the right panel at any time).',
  '同意后，新版本会替换旧版本，AI 也能读取其中的文字（你随时可以在右侧面板中关闭）。旧版本仍会保留，折叠收在新版本下方。':
    'Approve and the new version takes the old one’s place, and an AI can read its text too (you can turn that off in the right panel at any time). The old version is kept, folded under the new one.',
  '同意': 'Approve',
  '不同意': 'Decline',
  '已添加「{name}」。': 'Attached “{name}”.',
  '已添加「{name}」。原定要添加到的块已删除，已改为添加到当前项目。':
    'Attached “{name}”. The block it was meant for had been deleted, so it is on the project.',
  // P9H-3 (DISCOVERED-20261016-4): the block went to another project (a split, a move) — the file follows it.
  '该块已移至〈{title}〉。同意后，该文件会添加到〈{title}〉的第 {n} 块，AI 也能读取其中的文字（你随时可以在右侧面板中关闭）。':
    'That block has moved to ‹{title}›. Approve and it is attached to block {n} of ‹{title}›, and an AI can read its text too (you can turn that off in the right panel at any time).',
  '已在〈{title}〉中添加「{name}」——原定关联的块已移至该项目。': 'Attached “{name}” in ‹{title}› — the block it was meant for moved there.',
  '「{name}」已替换到位；旧版本「{old}」已折叠收在其下方。': '“{name}” is in place; the old “{old}” is folded under it.',
  '「{name}」已在这个项目中，未重复添加。': '“{name}” is already in this project, so it was not added twice.',
  '找不到「{name}」了（可能已移动，或所在硬盘未连接），未添加任何文件。':
    'Could not find “{name}” any more (moved, or on a drive that is not plugged in), so nothing was attached.',
  '这条提议涉及的内容已不存在，已自动清除。': 'What this proposal was about is no longer there, so it was cleared.',
  '添加失败：{msg}': 'Could not attach it: {msg}',
  // P6-4 — the right rail: a file an AI proposed and the user approved, and older versions.
  '由 {name} 提议，你已同意': '{name} proposed it, you approved',
  '早期版本（{n}）': 'Earlier versions ({n})',
  '替换于 {time}': 'Replaced {time}',
  // P9G-3 (Ocean 2026-10-16) — an AI proposing to split a long project into sub-projects.
  '{client} 提议把〈{title}〉拆分为 {n} 个子项目': '{client} proposes splitting ‹{title}› into {n} sub-projects',
  '子项目 {n}': 'Sub-project {n}',
  '子项目名称': 'Sub-project name',
  'AI 写的一句话摘要：{s}': 'The AI’s one line: {s}',
  '这一组里没有块——不会创建这个子项目。': 'No blocks in this group — this sub-project will not be created.',
  '留在〈{title}〉的块（{n}）': 'Blocks staying in ‹{title}› ({n})',
  '留在原项目': 'Stays in the original',
  '去向': 'Where it goes',
  '项目文件（未关联到具体块）': 'Project files (not on a block)',
  '项目跟进的事项': 'Things this project watches',
  '一旦 #{a} 和 #{b} 分开，#{b} 里被标出的那句话会失去更正标记（两个块都会保留）。':
    'Once #{a} and #{b} are apart, the highlighted sentence in #{b} loses its mark (both blocks stay).',
  '分开后，#{a} 和 #{b} 会分在两个项目里；「已被整条替换」那一行仍能带你跳过去。':
    'Once apart, #{a} and #{b} sit in two projects; the “Replaced by” line still takes you across.',
  '点击「拆分」后，每一组都会成为同一工作区下的子项目，组内的块会连同编号、文件和图片一并移过去。〈{title}〉会保留原名，并生成一个总览块，附上各子项目的链接。按 ⌘Z 可一次性撤销全部拆分操作。':
    'On Split, each group becomes a sub-project in the same workspace, and its blocks move there with their numbers, their files and their pictures. ‹{title}› keeps its name and gets one overview block linking to each sub-project. Press ⌘Z to undo it all at once.',
  '拆分（{n} 个子项目）': 'Split ({n} sub-projects)',
  '不拆分': 'Don’t split',
  '已拆分为 {n} 个子项目。按 ⌘Z 可一次性撤销全部操作。': 'Split into {n} sub-projects. Press ⌘Z to undo it all at once.',
  '这条提议涉及的项目已不存在，已自动清除。': 'The project this proposal was about is no longer there, so it was cleared.',
  '所有分组里都没有块，未执行拆分。': 'No group has any blocks, so nothing was split.',
  // P9G follow-up (Ocean 2026-10-16): a finished project is reopened before it is split.
  '〈{title}〉已完成。要拆分它，请先打开该项目，在项目顶部点击「重新打开」，然后再回来点击「拆分」。':
    '‹{title}› is finished. To split it, open it and press “Reopen” in the project header first, then come back and press Split.',
  '〈{title}〉已完成，未执行拆分。请先重新打开该项目再拆分。': '‹{title}› is finished, so nothing was split. Reopen it first to split it.',
  '拆分未完成：{msg}。按 ⌘Z 可撤销已移动的内容。': 'The split did not finish: {msg}. Press ⌘Z to undo what had already moved.',
  // The overview block the split leaves in the original project — user data once written, in the
  // language of the moment it was written (like the tutorial).
  '本项目已于 {date} 拆分为 {n} 个子项目：{list}': 'This project was split into {n} sub-projects on {date}: {list}',
  '〈{title}〉': '‹{title}›',
  '、': ', ',
  // P9H-1 (DISCOVERED-20261015-4): the composer keeps the words when the library write fails.
  '未能保存，你输入的文字还在框里。': 'That did not save. Your text is still in the box.',

  // DESIGN_FOLLOW_UP §8.4 — an AI proposing ONE line for a project's follow-up list. This is
  // approval of a line that will tell the NEXT conversation what to go looking for, so it is
  // read one at a time rather than as a rewrite of the whole list.
  '{client} 想为〈{title}〉添加一条跟进事项': '{client} wants to add something for ‹{title}› to watch',
  '添加后就会一直盯着——答过一次也不会关掉。以后想修改，到项目里打开「这个项目需要盯着什么？」即可。':
    'Once added, this is watched for good — answering it once does not retire it. To edit it later, open “What should this project watch?” inside the project.',
  '添加后，AI 一旦找到答案就可以把它关掉——关掉的事项仍可查看，也能随时重新打开。':
    'Once added, an AI can put it away as soon as it has an answer — put away is still visible, and can be reopened.',
  '添加@review': 'Add it',
  '已添加到跟进列表': 'Added to the follow-up list',

  // §8.2 / §8.7 — the follow-up list itself: one list, two kinds of line.
  '每行写一件事——跟进功能会按这些内容去搜索。单次跟进在得到答案后就会结束；永久跟进则会持续追踪，只有你能结束它。':
    'One thing per line — follow-ups search by these. A one-off ends once it is answered; a permanent one keeps being checked, and only you can end it.',
  '还没有跟进事项。写下一件要盯的事，AI 就知道该去帮你查什么了。':
    'Nothing yet. Write one thing to watch, so an AI knows what to go and check.',
  '再添一条。比如：我依赖的那个工具有没有发布新版本，以及新版本里有没有不兼容的改动。':
    'Add one more. For example: whether the tool I depend on has shipped a new version, and whether anything in it breaks.',
  '添加': 'Add',
  '按 Enter 添加；按 ⇧Enter 在同一条内换行。': 'Enter adds it; ⇧Enter breaks a line inside one.',
  'AI 添加了 {n} 条——可修改或删除任意一条': 'The AI added {n} {n|line|lines} — edit or delete {n|it|any of them}',
  // The kind picker. Both options are always on screen: a lone chip naming the current one
  // reads as a label rather than a control (Ocean 2026-08-17).
  '这条要跟进多久': 'How long to follow this one up',
  '单次跟进': 'One-off',
  '永久跟进': 'Permanent',
  '得到答案后即结束——AI 找到答案时可能会帮你结束它':
    'Ends once it is answered — an AI that finds the answer may end it for you',
  '长期持续追踪。AI 永远无法结束这条——只有你能结束':
    'Checked for good. An AI can never end this one — only you can',
  '已解决': 'Solved',
  '不再跟进': 'Stop following',
  '这条已有答案——归入「不再跟进」，你随时可以重新启用':
    'This one has its answer — files it under “no longer followed”, and you can pick it back up any time',
  '不值得再跟进了——归入「不再跟进」，你随时可以重新启用':
    'No longer worth following — files it under “no longer followed”, and you can pick it back up any time',
  '不再盯着这条——直接删除': 'Stop watching this — delete it',
  '隐藏不再跟进的事项': 'Hide the ones no longer followed',
  '不再跟进（{n}）': 'No longer followed ({n})',
  '重新跟进': 'Follow it again',


  // Capture overlay / undo card
  '剪贴板是空的——请先按 ⌘C 复制内容，再连按两下 ⌥': 'Clipboard is empty — copy something with ⌘C first, then double-tap ⌥',
  '剪贴板是空的——请先按 Ctrl+C 复制内容，再连按两下 Ctrl':
    'Clipboard is empty — copy something with Ctrl+C first, then double-tap Ctrl',
  '尚未设置捕捉目标——请打开 Spool，在任意项目顶部点击「捕捉到此」': 'No capture target — open Spool and click "Capture here" in a project header',
  '捕捉失败': 'Capture failed',
  '已撤销': 'Undone',
  '已重做': 'Redone',
  '没有可撤销的操作': 'Nothing to undo',
  '重做刚才撤销的操作': 'Redo what was just undone',
  '重做': 'Redo',
  '捕捉': 'capture',
  '高亮@inline': 'highlight',
  // 删除项目 / 删除工作区 的撤销标签与侧栏按钮共用同一个键（见上）。
  '关闭（Esc）': 'Close (Esc)',
  '保存并关闭': 'Save and close',
  '顺手写一句看法…（按 Enter 保存，按 Esc 跳过）': 'Leave a thought… (Enter saves, Esc skips)',
  '撤销此次捕捉 · ⌘Z': 'Undo this capture · ⌘Z',
  '撤销': 'Undo',
  '改存到其他项目': 'Redirect to another project',
  '转存': 'Redirect',
  // P3-2（2026-10-02）：两种捕捉卡同一套按钮。图钉管的是这一块，长按那张卡左下是「放弃」。
  '置顶这一块': 'Pin this block',
  '取消置顶这一块': 'Unpin this block',
  '丢弃': 'Discard',
  '丢弃这条批注 · Esc': 'Discard this note · Esc',
  // P3-3：每张卡单独「固定窗口」—— 管的是这张卡，不是块（那个是「置顶」）。
  '保持卡片打开': 'Keep this card open',
  '保持卡片打开：卡片不会自动关闭，点击外部也不会关闭': "Keep this card open: it won't close by itself or on a click outside",
  '取消保持卡片打开': 'Stop keeping this card open',

  // Tray
  '当前目标：（无）': 'Current target: (none)',
  '当前目标：': 'Current target:  ',
  '切换捕捉目标': 'Switch capture target',
  '（暂无项目）': '(no projects yet)',
  // 2026-08-22 的一键暂停。菜单栏那一项带着按键名 —— 点开它的人正在别的软件里，
  // 要一眼看出松开的是哪个键。
  '暂停捕捉（连按两下 ⌥）': 'Pause capture (double-tap ⌥)',
  '暂停捕捉（连按两下 Ctrl）': 'Pause capture (double-tap Ctrl)',
  '打开 Spool': 'Open Spool',
  '退出 Spool': 'Quit Spool',

  // Store / hook toasts
  '文本提取失败：{msg}': 'Text extraction failed: {msg}',
  '合并失败：所选内容跨了多个项目': 'Merge failed: selection spans projects',
  '合并失败：{msg}': 'Merge failed: {msg}',
  '复制失败：{msg}': 'Copy failed: {msg}',
  '添加附件失败：{msg}': 'Attach failed: {msg}',
  '捕捉失败：{msg}': 'Capture failed: {msg}',
  '连按两下 ⌥ 捕捉已停止——重启 Spool 可重新启用。':
    'Double-tap ⌥ capture stopped — restart Spool to re-enable.',
  '已把 {n} 个块复制到「{target}」': 'Copied {n} {n|block|blocks} to “{target}”',
  // P2 · B4 —— 复制到…之前查重、复制完可以变成移动
  '无法查重——未复制任何内容': "Couldn't check for duplicates — nothing was copied",
  '这 {n} 个块与「{target}」中已有的块相似。请逐个选择：':
    '{n|This block looks like one|These {n} blocks look like ones} already in “{target}”. Choose for each:',
  '另外 {k} 个与那里的块完全相同，将自动跳过。': '{k} more {k|is identical to a block|are identical to blocks} already there and will be skipped.',
  '与那里的 #{seq} 相似：': 'Looks like #{seq} there: ',
  '跳过': 'Skip',
  '仍然复制': 'Copy anyway',
  '未复制任何内容——已跳过这 {k} 个': 'Nothing copied — {k|it was skipped|all {k} were skipped}',
  '已复制 {n} 个块到「{target}」，跳过 {k} 个重复块': 'Copied {n} {n|block|blocks} to “{target}”, {k} {k|duplicate|duplicates} skipped',
  '从当前项目中删除这 {m} 个块？（删除即视为移动）':
    '{m|Delete this block|Delete these {m} blocks} from this project? (Deleting {m|it|them} makes it a move)',
  '其中 {r} 个有其他块在引用——删除后，这些引用会指向不存在的块。':
    '{r} of them are cited by other blocks — those citations would point at a block that no longer exists.',
  '删除原块': 'Delete originals',
  '只删没被引用的': 'Only delete the uncited ones',
  '两边都留': 'Keep both',
  '已将 {n} 个块移动到「{target}」': 'Moved {n} {n|block|blocks} to “{target}”',
  '已将 {n} 个块移动到「{target}」；已从当前项目删除 {d} 个重复块':
    'Moved {n} {n|block|blocks} to “{target}”; {d} {d|duplicate|duplicates} deleted from this project',
  '已从当前项目删除 {d} 个重复块': '{d} {d|duplicate|duplicates} deleted from this project',
  '移动失败：{msg}': 'Move failed: {msg}',
  // ⚠️ 撤销浮窗上的动作名，经 UNDO_OP_LABEL 现翻 —— i18n-check 看不见常量表，手加手核。
  '移动': 'Move',
  '拆分项目': 'Split project',

  // Settings sub-panels
  '按下 ⌘ / ⌃ / ⌥ 加一个普通键': 'Press ⌘ / ⌃ / ⌥ plus a regular key',
  '两个快捷键不能相同': 'The two shortcuts must differ',
  '系统不接受这个快捷键：{msg}': 'The system rejected this shortcut: {msg}',
  // 2026-08-18 (Ocean, Windows 验收 #20): the recorder used to take Ctrl+Z, which is a
  // global hotkey — Undo then stops working in every other program on the machine. The
  // nouns below are what each refused chord would cost; ⌘Z / ⌃Z already sit further down
  // this file (Undo / Redo / Copy), so only the missing ones are added here.
  '几乎所有软件都用 {chord} 来「{what}」——设为全局快捷键后，它在其他地方都会失效。试试加上 ⇧ 或 ⌥。':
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
  '请按键…': 'Press keys…',
  '捕捉快捷键': 'Capture shortcut',
  '内置手势：复制（⌘C）后 10 秒内连按两下 ⌥ 即可捕捉剪贴板内容——随后直接在弹窗里打字就能写批注。下方的快捷键可自定义。':
    'Built-in gesture: within 10 s of copying (⌘C), double-tap ⌥ to capture the clipboard — then just type in the popup to leave a note. The shortcuts below are customizable.',
  '可选——除连按两下 ⌥ 之外的备用捕捉快捷键': 'Optional — a fallback capture key besides double-tap ⌥',
  '内置手势：复制内容后，连按两下 Ctrl 即可捕捉剪贴板内容——随后直接在弹窗里打字就能写批注。下方的快捷键可自定义。':
    'Built-in gesture: copy something, then double-tap Ctrl to capture the clipboard — then just type in the popup to leave a note. The shortcuts below are customizable.',
  '除连按两下 Ctrl 之外的备用捕捉快捷键': 'A fallback capture key besides double-tap Ctrl',
  '暂停捕捉手势': 'Pause the capture gesture',
  '当其他软件也需要用 ⌥ 时，关掉这个开关，按键就会还给它。菜单栏的 Spool 图标里也有同一个开关，不用切出当前软件就能操作。':
    'When another app needs ⌥ too, turn this off and the key goes back to it. The same switch is in the Spool icon in the menu bar, so you can do it without leaving that app.',
  '当其他软件也需要用 Ctrl 时，关掉这个开关，按键就会还给它。通知区域的 Spool 图标里也有同一个开关，不用切出当前软件就能操作。':
    'When another app needs Ctrl too, turn this off and the key goes back to it. The same switch is in the Spool icon in the notification area, so you can do it without leaving that app.',
  '随上方开关一同暂停': 'Paused along with the switch above',
  '未设置': 'Not set',
  '清除捕捉快捷键': 'Clear the capture shortcut',
  '搜索快捷键': 'Search shortcut',
  '在任何其他软件里都能用——按下即可唤出 Spool 并打开搜索。如果 Spool 窗口已经在最前面，按 ⌘F 就行：先在当前项目里找，再按一次搜索全部项目。':
    'Works from any other app — it brings Spool up and opens search. When the Spool window is already in front, press ⌘F: it finds in the open project first, and searches every project if you press it again.',
  '请按新的组合键，或按 Esc 取消': 'Press a new combination, or Esc to cancel',
  '✓ 已授权': '✓ Granted',
  '✗ 已拒绝': '✗ Denied',
  '⚪ 未测试': '⚪ Untested',
  '首次从浏览器捕捉内容时，macOS 会请求「自动化」权限。授权后，捕捉内容会显示标签页标题作为来源；否则只显示浏览器名称。点击「测试」可重新触发授权弹窗。':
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
  '显示项目': 'Show projects',
  '显示 AI 面板': 'Show the AI panel',
  '拖动调整 AI 面板大小': 'Drag to resize the AI panel',

  // The engine bar (§9.3 #3).
  '未找到引擎': 'No engine found',
  'Spool 自身在最近 7 天运行产生的费用。你的套餐还剩多少额度，Spool 看不到。':
    'What Spool’s own runs have cost over the last 7 days. How much of your plan is left is something Spool cannot see.',
  '引擎': 'Engine',
  '模型': 'Model',
  '默认': 'Default',
  // §9.13 effort. Named 「想多久」 / "Thinking" rather than "effort": the word the CLI uses
  // internally is not a word the user has any way to interpret.
  '思考': 'Thinking',
  '思考越久，花费越高，耗时也越长': 'Thinking longer costs more, and takes longer',
  // 2026-08-08 (Ocean): the two notes that used to sit here explained why Codex has no
  // model picker and why no remaining-quota figure is shown. Both were developer voice —
  // they answered questions only someone building this would ask. What the user does need
  // to know is whose allowance a run spends.
  '使用你自己的 CLI 账号额度运行。': 'Runs on your own CLI account’s allowance.',

  // The live run (§9.3 #4).
  '停止': 'Stop',
  '思考中…': 'Thinking…',
  '还有 {n} 项在排队': '{n} more queued',
  '{action} · {project}': '{action} · {project}',
  '点击打开面板，实时查看写入过程': 'Click to open the panel and watch it write',
  '正在读取当前项目': 'Reading this project',
  '正在浏览所有项目': 'Looking across your projects',
  '正在搜索资料库': 'Searching your library',
  '正在盘点内容': 'Taking stock',
  '正在存入块': 'Storing a block',
  '正在加入待确认列表': 'Queuing something for you to review',
  '正在创建项目': 'Creating a project',
  '正在写摘要': 'Writing a summary',
  '正在搜索网页': 'Searching the web',
  '正在读取网页': 'Reading a web page',

  // 项目管理 — the pinned sidebar entry and its project matrix (§9.4).
  '项目': 'Projects',
  '{n} 个块': '{n} {n|block|blocks}',
  '今天截止': 'due today',
  '剩 {n} 天': '{n}d left',
  '完成于 {when}': 'done {when}',
  '还没有项目。按 ⌘N 新建一个。': 'No projects yet. Press ⌘N to make one.',

  // The project board (§9.4, rebuilt as expandable rows in §9.13).
  '{n} 个即将截止': '{n} due soon',
  '按截止日期': 'By deadline',
  '按创建时间': 'By date created',
  '逾期 {n} 天': '{n}d late',
  '{n} 个块 · {chars} 个字符': '{n} {n|block|blocks} · {chars} {chars|char|chars}',
  '{n} 个重复块': '{n} {n|duplicate|duplicates}',
  '这个项目里有完全相同的块。请打开自己决定如何处理——Spool 绝不会擅自帮你合并或删除。':
    'This project has byte-identical blocks. Open it and decide yourself — Spool never merges or deletes for you.',

  // 周回顾 as its own pinned view (components/ReviewBoard, 2026-08-11).
  '跨所有项目——不属于任何单个项目': 'Across every project — belonging to none of them',
  '回顾过去一周——会读取所有项目': 'Look back over the past week — reads every project',
  '回顾这一周': 'Review this week',
  '每周自动回顾一次': 'Review automatically once a week',
  '正在回顾…': 'Reviewing…',
  '还没有周回顾。点击上方按钮，AI 会读取所有项目，汇总本周有哪些进展、还有哪些事未完结。':
    'No reviews yet. Press the button above and the AI reads every project, then says what moved this week and what is still open.',
  // P9C — the review bar while no road is open, or the free one only needs a switch.
  '用 {engine} 回顾（无额外费用）——请先开启 AI 写入': 'Review with {engine} (no extra cost) — turn on writing first',
  '生成周回顾需要连接 AI：可使用这台 Mac 上的 Claude Code 或 Codex，或填入你自己的 API key。':
    'Writing a review takes an AI: Claude Code or Codex on this Mac, or your own API key.',
  '生成周回顾需要连接 AI：请填入你自己的 API key。': 'Writing a review takes an AI: your own API key.',
  '这次没有返回任何内容': 'nothing came back this time',

  // Run cards (§3.1) and the inbox (§3.3 / §9.2 R2).
  '提出了 {n} 条提议，等你确认': 'proposed {n} {n|item|items} for you to review',
  '已回复，等你查看': 'replied, waiting for you',
  '这次没有新内容': 'nothing new this time',
  '存为块': 'Store as a block',
  '从这里移除（运行记录和费用仍会保留）':
    'Remove from here (the record and its cost stay)',
  '已存入': 'Stored',
  '{action} · {engine}': '{action} · {engine}',
  '{n} 项等你处理': '{n} waiting for you',
  // The rail's third section heading. It is a heading now rather than a sentence, because
  // all three sections share one shape (RightRail/RailSection) — the count moved to the
  // right of the line, where 编辑 and 加文件 sit on the other two.
  'AI 写的': 'Written by AI',

  // Follow-up, first level (§9.3 #2).
  '跟进事项': 'Watching for',
  '去设置': 'Set one',
  '尚未设置。写几行需要盯着的事，AI 就能帮你去留意。':
    'Not set yet. Write a few lines of what to watch for, and the AI can go and look.',
  // P9T (2026-10-24): the local engine in three states, the same block on the settings page and in the
  // popover a locked AI button opens.
  '直接使用你在这台电脑上已登录的 Claude Code 或 Codex。走这条路，Spool 不会保存任何 key。':
    'Uses the Claude Code or Codex you are already signed in to on this computer. On this route Spool stores no key.',
  '未找到 Claude Code 或 Codex': 'No Claude Code or Codex found',
  '重新查找': 'Look again',
  '手动选择…': 'Choose by hand…',
  '你选择的文件不是 Claude Code 或 Codex，或者无法启动。': 'The file you chose is not Claude Code or Codex, or it would not start.',
  '安装好并在终端里登录过一次后，回到 Spool——它会自动显示出来。':
    'Once it is installed and you have signed in to it once in Terminal, come back to Spool — it will show up by itself.',
  '{engine}（ChatGPT 里的那个）': '{engine} (the one inside ChatGPT)',
  '已找到 {engine}': 'Found {engine}',
  '连接后，你接入的其他 AI 也能读写你的项目。': 'Once connected, the other AIs you have hooked up can read and write your projects too.',
  '已找到 {engine}，尚未连接。': 'Found {engine}, not connected yet.',
  '照着你写的跟进事项搜索网页': 'Search the web, following the lines you wrote',
  // P9S-6: searching moved into the follow-up editor, with a weekly switch; the rail keeps one quiet line.
  '上次搜索于 {day} · 带回 {n} 条，等你确认': 'Last searched {day} · brought back {n}, waiting for your review',
  '上次搜索于 {day} · 没有新内容': 'Last searched {day} · nothing new',
  '每周自动搜索一次': 'Search once a week by itself',
  '使用这台 Mac 上的 {engine}。只有发现新内容时才会放进「待确认」并标为跟进；没有新内容则不会有提示。':
    'Uses {engine} on this Mac. Only something new reaches your review, marked as a follow-up; otherwise it says nothing.',
  'AI 上次的回复': 'What the AI said last time',
  '来自网页跟进搜索': 'Brought back by a web follow-up search',
  '搜索网页': 'Search the web',
  // P9C — the two follow-up buttons while locked.
  // The brief editor's placeholder. Replaced 2026-08-06 (Ocean #10: the CMU example was too
  // niche) and never translated — the shape is the point, so the English keeps it concrete
  // enough to act as a search rule rather than becoming an abstraction.

  // The maintenance actions — a fixed row at the bottom of the rail since §9.13, where the
  // two sentences-pretending-to-be-controls that used to live here became one labelled
  // switch (Ocean: 「我自己都没看懂这个按钮，太有歧义了」).
  '周回顾已完成——可在左侧「周回顾」中查看': 'Weekly review done — it is under “Weekly review” on the left',
  '{action}：AI 已写好——就在右侧，等你查看':
    '{action}: the AI wrote it — it is on the right, waiting for you',

  // The AI engine settings tab (§9.2 R5).
  'AI 引擎': 'AI engine',
  // P9C — 「显示 AI 功能」 and the 「AI 引擎」 piece that opens where an AI entry is locked.
  '显示 AI 功能': 'Show AI features',
  '关闭后，所有调用 AI 的按钮——以及所有锁定图标——都会隐藏，每周自动回顾和每晚自动压缩也会停止运行。已生成的周回顾和 AI 写下的块都会原样保留。':
    'When off, every button that uses an AI — and every lock — is hidden, and the weekly auto-review and the nightly auto-compress do not run. Reviews already written and blocks an AI wrote stay as they are.',
  '如何开启': 'How to turn it on',
  // P9E-3 — an AI entry inside a private project.
  '私密项目：通过 Spool 连接的 AI 无法读取它，Spool 自带的 AI 也不会碰它。如需使用，请在侧边栏右键点击该项目，选择「取消私密」。':
    'Private project: AIs connected through Spool can\u2019t read it, and Spool\u2019s own AI leaves it alone. To use this, right-click the project in the sidebar and choose \u201cTurn off private\u201d.',
  '私密项目：Spool 自带的 AI 不会碰它': 'Private project: Spool\u2019s own AI leaves it alone',
  '私密项目，不会发送给 AI': 'private project, not sent to the AI',
  // P9E-4 — making a project private, and the mark it carries.
  '私密项目：通过 Spool 连接的 AI 读不到': 'Private project: AIs connected through Spool can\u2019t read it',
  '设为私密…': 'Make private…',
  '取消私密…': 'Turn off private…',
  '设为私密': 'Make private',
  '取消私密': 'Turn off private',
  '保持私密': 'Keep private',
  '通过 Spool 连接的 AI（Claude、Codex…）读不到私密项目，也不知道它存在——但依然可以往里写入。':
    'AIs connected through Spool (Claude, Codex…) can\u2019t read a private project or tell that it exists \u2014 but they can still write into it.',
  'Spool 自带的 AI 功能（周回顾、压缩、过期检测、跟进）也不会动它。对你来说，一切照常。':
    'Spool\u2019s own AI features (weekly review, compress, stale check, follow-up) leave it alone too. For you, it works as usual.',
  '有一点防不住：能直接读你电脑文件的 AI，依然可以绕过 Spool 读到它。':
    'One thing this can\u2019t stop: an AI that reads files on your computer directly can still read it by going around Spool.',
  '取消私密后，通过 Spool 连接的 AI 就能重新读取它，Spool 自带的 AI 功能也会重新对它生效。':
    'Once it\u2019s no longer private, AIs connected through Spool can read it again, and Spool\u2019s own AI features work on it again.',
  '使用这台 Mac 上的 Claude Code 或 Codex（无额外费用）': 'Use Claude Code or Codex on this Mac (no extra cost)',
  '使用这台 Mac 上的 {engine}（无额外费用）': 'Use {engine} on this Mac (no extra cost)',
  '使用自己的 API key（按字符计费）': 'Use your own API key (paid per character)',
  '正在检查有没有已保存的 key…': 'Checking whether a key is already saved…',
  // ---------------------------------------------------------------------------------------
  // 形态 C：Spool 自己调 API 压缩上下文（WORKPLAN-2026-08-20 §6.2 / §6.4.1）
  //
  // ⚠️ 这一组里有几句是**在改一句对外说了很久的话**（§6.3 把「永不联网」精确化）。
  // 英文这一侧不是意译：它跟中文一样,必须把「谁发的请求、用谁的额度、内容到了谁那里」
  // 三件事说全。少说一件,英文用户读到的就是一个比中文更宽的承诺。
  'Spool 本身不会发起任何网络请求。连上 key 后，请求由 Spool 在本机启动的一个小程序发出，消耗你自己的 key 和额度，你发送的内容会直接传给你选的模型服务商。':
    'Spool itself makes no network request. Once a key is connected, the request is sent by a small program Spool starts on this machine, using your own key and your own credit, and what you send reaches the model vendor you picked.',
  // P9U-3 — the API key block (AiSetup/ApiKey): any vendor's key, recognised when pasted.
  '通义千问': 'Qwen',
  '智谱 GLM': 'Zhipu GLM',
  '自定义接口': 'Custom endpoint',
  '正在连接 {vendor}…': 'Connecting to {vendor}…',
  '认不出这是哪家的 key——点选对应的服务商：': 'Can\u2019t tell whose key this is \u2014 click the vendor:',
  'DeepSeek、Qwen、Kimi 和早期的 OpenAI 都用「sk-」开头的 key，光看 key 分不出是哪家的——点选对应的服务商：':
    'Keys that start with \u201csk-\u201d are used by DeepSeek, Qwen, Kimi and older OpenAI keys alike, so the key alone does not say whose it is \u2014 click the vendor:',
  '{vendor} 不认这个 key。如果这是别家的，点选对应的服务商：':
    '{vendor} does not accept this key. If it is another vendor\u2019s, click which one:',
  '连不上 {vendor}。请检查网络，或点选服务商重试：': 'Could not reach {vendor}. Check the network, or click a vendor to try again:',
  '换一个 key': 'Use another key',
  '断开连接': 'Disconnect',
  '选择模型': 'Pick a model',
  '模型名称': 'Model name',
  '从 {vendor} 获取模型列表（免费）': 'Fetch the model list from {vendor} (free)',
  '先选一个模型——这个接口需要指定模型。': 'Pick a model first \u2014 this route needs one.',
  '已有保存的 key': 'A key is already saved',
  '粘贴你的 API key': 'Paste your API key',
  'OpenAI、Claude、Gemini、DeepSeek、Kimi、Qwen、智谱或 OpenRouter 的 key 都能用——粘贴进来，Spool 会自动识别是哪家的。key 存放在这台电脑的系统钥匙串里，绝不会写入设置文件或导出的资料库。':
    'A key from OpenAI, Claude, Gemini, DeepSeek, Kimi, Qwen, Zhipu or OpenRouter all work \u2014 paste it and Spool tells whose it is. The key is kept in this computer\u2019s system keychain, never in the settings file or an exported library.',
  'OpenAI、Claude、Gemini、DeepSeek、Kimi、Qwen、智谱或 OpenRouter 的 key 都能用——粘贴进来，Spool 会自动识别是哪家的。key 存放在这台电脑的 Windows 凭据管理器里，绝不会写入设置文件或导出的资料库。':
    'A key from OpenAI, Claude, Gemini, DeepSeek, Kimi, Qwen, Zhipu or OpenRouter all work \u2014 paste it and Spool tells whose it is. The key is kept in Windows Credential Manager on this computer, never in the settings file or an exported library.',
  '模型动笔前会先思考一会儿，这部分同样按字数计费。默认为低：少想一点，压缩效果一样好，还能省下大部分费用和等待时间。':
    'The model thinks for a while before it writes, and that is billed per word too. Low by default: thinking less compresses just as well and saves most of the money and the wait.',
  '模型动笔前会先思考一会儿，这部分同样按字数计费。如果接口不支持所选的值，请求会被拒收，拒收不扣费。':
    'The model thinks for a while before it writes, and that is billed per word too. A value the endpoint does not take is refused, and that refusal costs nothing.',
  '模型动笔前会先思考一会儿，这部分同样按字数计费。「默认」沿用服务商自己的设置。':
    'The model thinks for a while before it writes, and that is billed per word too. \u201cDefault\u201d is the vendor\u2019s own setting.',
  '需要这台 Mac 上装有 Claude Code 或 Codex，或者使用你自己的 API key。': 'Needs Claude Code or Codex on this Mac, or your own API key.',
  '需要使用你自己的 API key。': 'Needs your own API key.',
  // P9U-5 — the two equal cards on the AI engine page.
  '可以做：': 'Can do: ',
  '{vendor} 的 key 无法联网搜索': 'a {vendor} key cannot search the web',
  'Gemini CLI 无法联网搜索': 'Gemini CLI cannot search the web',
  // P9U-4 — 跟进 on the API road.
  '{vendor} 的 key 无法联网搜索。请改用支持联网的服务商 key（OpenAI、Claude、Gemini、Kimi、Qwen），或使用这台 Mac 上的 Claude Code / Codex。':
    'A {vendor} key cannot search the web. Use a key from a vendor that can (OpenAI, Claude, Gemini, Kimi, Qwen), or Claude Code / Codex on this Mac.',
  '联网搜索需要这台 Mac 上的 Claude Code 或 Codex，或者支持联网搜索的服务商 API key。':
    'Searching the web takes Claude Code or Codex on this Mac, or an API key from a vendor that can search.',
  '联网搜索需要支持联网的服务商 API key（OpenAI、Claude、Gemini、Kimi、Qwen）。':
    'Searching the web takes an API key from a vendor that can search (OpenAI, Claude, Gemini, Kimi, Qwen).',
  '使用 {vendor} 的联网搜索（按字数计费）。只有查到新内容才会送到「待确认」并标为「跟进」；没有新内容则不会提示。':
    'Uses {vendor}\u2019s web search (paid per word). Only something new goes to review, marked \u201cFollow-up\u201d; otherwise it says nothing.',
  '关掉了一条：{why}': 'Retired a line: {why}',
  '建议新增一条：{text}': 'Suggested a new line: {text}',
  '这次没有新内容。': 'Nothing new this time.',
  // P16-3: a follow-up's list for the user, on its run card.
  '{n} 项待你决定': '{n} for you to decide',
  // P16-8: a correction / a batch written in one go, drawn as one line in the timeline.
  '#{n} 更正了 #{m} 中的一句话': '#{n} corrects a sentence in #{m}',
  '{n} 处更正': '{n} {n|correction|corrections}',
  '跟进带回了 {n} 个块': 'Follow-up brought back {n} {n|block|blocks}',
  '建议关掉：{line}': 'Suggested closing: {line}',
  '这一条只有你能回答：{line}': 'Only you can answer this one: {line}',
  '#{n} 复查过了，仍然成立：{head}': '#{n} rechecked, still holds: {head}',
  '#{n} 有变化：{head}': '#{n} has changed: {head}',
  '#{n} 这次没法复查：{head}': '#{n} could not be rechecked this time: {head}',
  '依据：{basis}': 'Based on: {basis}',
  '新版本已在「待确认」里等你处理。': 'The new version is waiting for you on the review screen.',
  '标为已查（{date} 再查）': 'Mark as checked (again on {date})',
  '已关掉那条跟进。按 ⌘Z 撤销': 'Closed that follow-up line. ⌘Z to undo',
  '已标为已查。按 ⌘Z 撤销': 'Marked as checked. ⌘Z to undo',
  // P16-4: checking a project against its linked repository (the 过期检测 tab, the folder card).
  '它提到的那个块已经不在了': 'the block it names is not there',
  '它引用的内容不在旧块里': 'its quote is not in the old block',
  '仓库里没有这个文件': 'the repository has no such file',
  '它引用的内容不在那个仓库文件里': 'its quote is not in that repository file',
  '那一条不在跟进列表里': 'that line is not on the follow-up list',
  '摘要是你自己写的，所以保持原样': 'you wrote the summary yourself, so it stays',
  '未说明原因': 'no reason given',
  '提交记录': 'commit history',
  // P16-7: the repository check folded into the stale check.
  '〈{name}〉的跟进：{line}': '‹{name}› follows up: {line}',
  '〈{name}〉的摘要可改为：{text}': '‹{name}›’s summary could become: {text}',
  '新旧两块都会保留，只记录一条「新块更正了旧块」的说明。仓库里的这句话会先存成这个项目的一个块。': 'Both stay; only a note that the new one corrects the old one is recorded. A sentence from the repository is first saved as a block of this project.',
  '它依然算作 AI 写的摘要，之后 AI 还可以再改；你自己写的摘要，Spool 绝不会提议替换。': 'It still counts as an AI-written summary, so an AI can change it again later; Spool never proposes replacing a summary you wrote.',
  '仓库（{from}）': 'Repository ({from})',
  '仓库（{from}）：': 'Repository ({from}): ',
  '之后打包时只带入新块，旧块不再纳入（不会被删掉，依然可以搜索到）。仓库里的这句话会先存成这个项目的一个块。': 'From now on packs carry only the new one; the old one is left out (not deleted, still searchable). A sentence from the repository is first saved as a block of this project.',
  '前提已失效的跟进（{n}）': 'Follow-ups whose premise is gone ({n})',
  '已关掉（按 ⌘Z 可撤销）。': 'Closed (⌘Z takes it back).',
  '已替换。': 'Replaced.',
  '已替换：仓库里的这句话已存成一个块；之后打包会带入它，不再包含 {old}。': 'Replaced: the repository’s sentence was saved as a block; packs now carry it and leave {old} out.',
  '已整条替换': 'Replaced whole',
  '已更正一处：仓库里的这句话已存成一个块，用来更正 {old}。': 'Corrected in one place: the repository’s sentence was saved as a block that corrects {old}.',
  '打开「过期检测」并对照仓库检查；结果会显示在那个页面上，在你点击确认前不会改动任何内容': 'Open “Stale check” and check against the repository; results land on that page and change nothing until you click',
  '把仓库里的这句话存成这个项目的一个块；之后打包会带入它，不再包含 {old}（不会被删掉，依然可以搜索到）。': 'Save the repository’s sentence as a block of this project; packs then carry it and leave {old} out (not deleted, still searchable).',
  '把仓库里的这句话存成这个项目的一个块，用来更正 {old}。{old} 会保留下来，打包时也会继续带入。': 'Save the repository’s sentence as a block of this project that corrects {old}. {old} stays, and stays in packs.',
  '摘要保持原样。': 'The summary stays as it is.',
  '可能需要调整的摘要（{n}）': 'Summaries that could change ({n})',
  '把整个〈{ws}〉和它关联的文件夹（{folder}）放在一起检查：哪些旧块被后来的块或仓库内容推翻了、哪些项目看起来已经完成、哪些跟进的前提已经失效，以及各项目的摘要还对不对得上。在你点击确认前，资料库里的任何东西都不会被改动。': 'Check all of ‹{ws}› together with its linked folder ({folder}): which old blocks a later block or the repository overturned, which projects look finished, which follow-ups lost their premise, and whether the summaries still match. Nothing in your library changes until you click.',
  '把这个项目和它关联的文件夹（{folder}）放在一起检查：哪些旧块被后来的块或仓库内容推翻了、哪些跟进的前提已经失效，以及摘要还对不对得上。在你点击确认前，资料库里的任何东西都不会被改动。': 'Check this project together with its linked folder ({folder}): which old blocks a later block or the repository overturned, which follow-ups lost their premise, and whether the summary still matches. Nothing in your library changes until you click.',
  '未替换。': 'Not replaced.',
  '点右下角的按钮开始。这一步会产生费用。': 'Start with the button at the bottom right. This step costs money.',
  '继续跟进这一条；此项会从列表中移除。': 'Keep following it up; this item comes off the list.',
  '已保留。': 'Kept.',
  '被仓库内容推翻的旧块（{n}）': 'Old blocks the repository overturned ({n})',
  '这个块保持原样，资料库不做任何改动，此项会从列表中移除。': 'This block stays as it is, nothing in the library changes, and this item comes off the list.',
  '不再跟进这一条；关掉的条目会留在跟进编辑器里，点一下就能重新打开。': 'Stop following this line up; closed lines stay in the follow-up editor and reopen with one click.',
  '这个工作区关联了一个文件夹（{folder}）：仓库的当前状态（现状文件、提交记录，以及上次检查以来的改动）会一并送检，每个项目未关闭的跟进和摘要也都会一起检查。': 'This workspace is linked to a folder ({folder}): the repository as it is now (state files, commits and changes since the last check) goes along, and every project’s open follow-ups and summary are checked too.',
  '已全部处理——已记录为对照仓库检查完毕。': 'All handled — recorded as checked against the repository.',
  '改动过的文件': 'changed files',
  '对照仓库检查': 'Check against the repository',
  '未能运行：{msg}': 'It did not run: {msg}',
  '仓库与 Spool 内容一致——已记录为同步。': 'The repository and Spool agree — recorded as in sync.',
  '已更正一处': 'Corrected one point',
  '已保持原样': 'Left as it was',
  '这条跟进的前提已经失效：{line}': 'This follow-up’s premise is gone: {line}',
  '已关掉': 'Closed',
  '已保留': 'Kept',
  '摘要可改为：{text}': 'The summary could read: {text}',
  '已替换': 'Replaced',
  '未替换': 'Not replaced',
  '用这一版': 'Use this',
  '另有 {n} 条因引用内容不匹配未显示': '{n} more whose quotes did not match, not shown',
  // A quote tacked onto the end of a line; {q} already carries its quote marks (useQuote).
  '（{q}）': ' ({q})',
  '已全部处理——已记录为同步。': 'All dealt with — recorded as in sync.',
  '「{folder}」最近的一次提交中写道：\n\n{quote}': 'A recent commit in “{folder}” says:\n\n{quote}',
  '「{folder}」自上次检查以来改动过的文件：\n\n{quote}': 'Files changed in “{folder}” since the last check:\n\n{quote}',
  '「{folder}」中的 {name} 现在写的是：\n\n{quote}': '{name} in “{folder}” now says:\n\n{quote}',
  '{folder} 仓库 · {name}': '{folder} repository · {name}',
  '关联的文件夹': 'the linked folder',
  '仓库 · {name}': 'Repository · {name}',
  '块 #{n} 已经不在了，所以这一条没法处理。': 'Block #{n} is no longer there, so this one cannot be done.',
  '块 {from} 已经不在了，所以这一条没法处理。': 'Block {from} is no longer there, so this one cannot be done.',
  '这家服务商的 key 无法联网搜索——请换用其他服务商或本地 CLI。': 'This vendor\u2019s key cannot search the web \u2014 use another vendor or the local CLI.',
  '它会在夜间自动运行——不用守在电脑前，明早来看草稿就行。': 'It runs overnight \u2014 no need to sit there; check the drafts in the morning.',
  '接口地址': 'Endpoint',
  '思考深度': 'How hard it thinks',
  // '默认' 上面第 930 行已经有了，不重复。
  '关闭@off': 'Off',
  // The button that closes a follow-up line (the weekly / follow-up run card, the repository check):
  // not the setting above. DISCOVERED-20261111-1 — it read "Off" next to "Keep it".
  '关掉@followup': 'Close it',
  '单次最长等待时间（秒）': 'Longest wait per run (seconds)',
  '必须以 https:// 开头——走明文 http 的话，你的 key 会明文发出去。':
    'This must start with https:// — over plain http your key would go out in the clear.',
  '负责联网的程序（spool-ai）不见了。重装一下 Spool 应该就能解决。':
    'The program that does the networking (spool-ai) is missing. Reinstalling Spool should fix it.',

  // 并排核对
  // '压缩' / '停下' 上面已经有了（第 679 / 942 行），这里不重复。
  '压缩力度': 'How hard?',
  '只删重复': 'Only drop repeats',
  '保留结论和数字': 'Keep conclusions and numbers',
  '压到最短': 'As short as it goes',
  '只有别处已经说过的内容才会合并。通常能保留 73–100%——如果项目里没有重复，几乎不会变短。':
    'Merges a thing only once it has been said elsewhere. Usually 73–100% is left — with no repeats in the project, it barely shortens anything.',
  '删掉冗余废话，但结论、日期、数字、金额和名称一字不改。通常能保留 60–100%，具体看项目里重复的内容多不多。':
    'Removes redundancy, but conclusions, dates, numbers, sums and names stay word for word. Usually 60–100% is left, depending on how much this project repeats itself.',
  '保留结论、数字，以及你自己写的内容。通常能保留 68–81%——不会比上一档更短。':
    'Keeps conclusions, numbers and what you wrote yourself. Usually 68–81% is left — no shorter than the level above.',
  '重新压缩': 'Compress again',
  '正在启动联网程序…': 'Starting the program that does the networking…',
  '请求已发出——正在等它开始…': 'The request is out — waiting for it to start…',
  '思考中… 已推理 {n} 个字符，还没开始写': 'Thinking… {n} {n|character|characters} of reasoning so far, nothing written yet',
  '正在生成压缩稿… 已写 {n} 个字符': 'Writing the briefing… {n} {n|character|characters} so far',
  '压缩稿写到一半断了，没能拿到完整版本。⚠️ 写了一半的压缩稿看起来和重度压缩后的版本一模一样，所以这里不会显示。你可以在「设置」里调高「单次最长等待时间」，或者选小一点的打包范围。':
    'The briefing was cut off partway, so no complete version came back. ⚠️ A half-written briefing looks exactly like an aggressively compressed one, so it is not shown. Raise “Longest wait per run” in Settings, or pack a smaller range.',
  '已等待 {n} 秒（超过 {max} 秒会放弃）': 'Waited {n}s so far (it gives up after {max}s)',
  '停止（{n} 秒）': 'Stop ({n}s)',
  '这个模型全程都在思考，完全没写出压缩稿。把思考深度调低一档、换一个非推理模型，或者选小一点的打包范围。':
    'This model spent the whole reply thinking and wrote no briefing at all. Turn the thinking effort down a step, try a model that does not reason, or pack a smaller range.',
  '模型拒绝了这个请求（触发了服务商的安全规则），所以没有返回任何内容。换个模型试试。':
    'The model declined this request (that vendor\u2019s safety rules), so nothing came back. Try another model.',
  '压缩稿还没写完，回复就被截断了。试试缩小打包范围。':
    'The reply was cut off before a complete briefing came back. Try a smaller pack range.',
  '点右下角的按钮开始。': 'Press the button at the bottom right to start.',
  '已压缩': 'Compressed',
  '复制压缩版本': 'Copy the compressed version',
  // D4-a：结论行。⚠️ D5-b：整块屏幕上只有这一句里允许出现 ⚠️。
  // D4-b：改写是第三类 —— 同一条被改写,不是「丢了一条」加「编了一条」。
  '改写了 {n} 条批注——下面逐块列出了改写前后的内容。':
    '{n} {n|annotation was|annotations were} rewritten — before and after are listed block by block below.',
  '它改写了一条批注：': 'It rewrote an annotation:',
  '改写前：{s}': 'Before: {s}',
  '改写后：{s}': 'After: {s}',
  // 「少了 {n} 条批注」/「少了 {n} 条你自己写的内容」/「少了 {n} 处你划的重点」下面证据那一段
  // 已经有了，同一个键复用，不重复写。
  '缩短 {d}%': '{d}% shorter',
  '变长 {d}%': '{d}% longer',
  '未缩短': 'no shorter',
  '整整一节都不见了：{s}': 'A whole section is gone: {s}',
  '你自己写的 {n} 条内容不见了': '{n} {n|thing you wrote yourself is|things you wrote yourself are} gone',
  '你标的 {n} 处高亮不见了': '{n|1 of your highlights is|{n} of your highlights are} gone',
  '你的批注、你自己写的内容，还有你标的高亮全都保留下来了——也没有凭空编造任何内容。':
    'Your annotations, the things you wrote and your highlights all survived — and nothing was invented.',
  '它凭空编造了 {n} 条你根本没写过的批注：{s}':
    'It invented {n} {n|annotation|annotations} you never wrote: {s}',
  // ⛔ 「停下」不是一个错误 —— ⚠️ 而且不许写成「没花钱」：已经吐出来的那一段照样算。
  '已停止。模型已经生成的部分，服务商可能仍会计费。':
    'Stopped. Whatever the model had already produced may still be billed by the vendor.',
  '你停止了这次运行。': 'You stopped this run.',
  '这里没有这个模型的价格表，所以算不出这次运行花了多少钱。':
    'The price list for this model is not known here, so this run’s cost cannot be worked out.',

  // 失败的每一类各说各的（§6.2 约束 4）。⛔ 不许塌成一句 "It failed."
  'key 被拒绝了。检查一下是不是没复制完整，或者 key 已经被吊销了。':
    'The key was rejected. Check whether it was copied in full, or whether it has been revoked.',
  '账户余额不足，这次运行没有执行。去服务商那边充值后再试。':
    'The account is out of credit, so this run did not happen. Top it up with the vendor and try again.',
  '触发了限流——刚才请求太频繁了。稍等一会儿再点一次。':
    'Rate limited — too many requests just now. Wait a little and press it again.',
  '模型响应太慢，已经自动停止。去「设置」里调高超时时间，或者选小一点的打包范围。':
    'The model took too long and was stopped. Raise the timeout in Settings, or pack a smaller range.',
  '连不上这个地址。检查一下你的网络连接，或者「设置」里的接口地址。':
    'Could not reach that address. Check your connection, or the endpoint in Settings.',
  '服务商那边服务器出错了——不是你的问题。过一会儿再试。':
    'The vendor had a server-side error — nothing you did. Try again shortly.',
  '「设置」里有地方填错了：接口地址必须以 https:// 开头，而且 key 不能为空。':
    'Something is wrong in Settings: the endpoint must start with https:// and the key must not be empty.',
  '返回的内容完全不对劲——这可能不是一个兼容 OpenAI 的接口地址。':
    'The reply made no sense — this may not be an OpenAI-compatible endpoint.',
  '接口返回了错误。': 'The endpoint returned an error.',
  'Spool 自身出了点错。': 'Spool itself hit an error.',

  // WORKPLAN-2026-08-20 §9.6 —— 压缩搬进右侧栏 + 按块核对（2026-08-21）。
  '压短这一块（结果由你先确认，不会直接写入）':
    'Shorten this one block (you check the result; nothing is written)',
  // D9：为什么没有「用这一份」——把沉默的缺口写出来。D-b：数字硬闸门也写在这儿。
  // R1（2026-08-22）：写回库解锁。⚠️ 「关掉留原文 = 改不回去」必须写在按下按钮的那一刻。
  '使用这个版本': 'Use this version',
  // E3 · 作废检测的核对面（2026-08-23）。⛔ 这一面上不许出现「作废」两个字 ——
  // 实测 39 条提议里 35 条是「同一件事、旧块还剩很多」，问「要不要作废」会让一个
  // 内容仍然有效的块退出以后每一份 pack。所以问的是三件事。
  '检查': 'Check',
  // ⭐ 2026-08-23 第二轮：这一页改成和压缩页同一个骨架（顶上一句 · 中间一格 · 右下角一个动作）。
  '检查这里有没有哪个旧块已经被后面的新块整条替换了。在你点下面三个按钮里的任意一个之前，资料库里的内容不会有任何改动。':
    'Checks whether any older block here has been replaced outright by a later one. Nothing in your library changes until you press one of the three buttons.',
  '它会把这个项目的上下文发给 AI 一次，让 AI 判断有没有哪个块已经被后面的新块整条替换了。这一步会产生费用。':
    'It sends this project\u2019s context to the AI once and asks whether any block has been replaced outright by a later one. This step costs money.',
  'AI 给出的每一条判断都必须和你的块一字不差地对上；对不上的，Spool 绝不会动你的资料库。':
    'Every claim the AI makes has to match your blocks word for word; Spool will not change your library on one that does not.',
  '这个页面只会把块关联起来——绝不会改动任何一个块的正文。': 'This page only links blocks together \u2014 it never edits the text of any of them.',
  '正在检查…': 'Checking\u2026',
  '已找到': 'Found',
  '待决定': 'Undecided',
  '{n} 条': '{n}',
  // ⭐ Ocean 第 2 条：**查完什么都没找到是一个结果，不是没有结果** —— ⛔ 别让它变回一片空白。
  '检查完成——这里没有哪个块被后面的新块整条替换。':
    'Done \u2014 no block here has been replaced outright by a later one.',
  '检查完成——没有返回任何可以展示的结果。': 'Done \u2014 nothing came back that can be shown to you.',
  '资料库里的内容没有任何改动。': 'Nothing in your library was changed.',
  '重新检查': 'Check again',
  '（引文里的标点符号重新输入过）': '(the quote’s punctuation was retyped)',
  '在较旧的 #{n} 中：': 'In the older #{n}:',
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
  '资料库里已经记录了 #{n} 更正 #{m}。再点一次「更正一处」只会重写引文；如果想在打包时排除 #{m}，请点「整条替换」。':
    'The library already records #{n} correcting #{m}. Clicking “Correct one point” again only rewrites the quote; to keep #{m} out of packs, click “Replace in full”.',
  '整条替换': 'Replace in full',
  '保持原样': 'Leave alone',
  '两个块都会保留。#{n} 只会多一行说明：它更正了 #{m}。打包结果里依然同时带着这两块，所以内容不会变短。':
    'Both blocks stay. #{n} simply gets a note saying it corrects #{m}. Packs still carry both, so nothing gets shorter.',
  '从今往后，打包结果里只保留 #{n}，不再带上 #{m}（并没有删除——它还留在项目里，照样能搜到）。':
    'From now on packs carry #{n} only; #{m} is left out (it is not deleted \u2014 it stays in the project and is still searchable).',
  '从今往后，打包结果里只保留 #{n}，不再带上 #{m}（并没有删除——它还留在项目里，照样能搜到）。⚠️ #{m} 本身很短：把它排除掉反而会让打包结果变长一点，因为用来占位的那行「已替换」说明比这个块本身还要长。':
    'From now on packs carry #{n} only; #{m} is left out (it is not deleted \u2014 it stays in the project and is still searchable). \u26a0\ufe0f #{m} is short: leaving it out actually makes the pack a little longer, because the \u201creplaced\u201d line that stands in for it is longer than the block itself.',
  '两个块都保持原样，资料库里不会有任何改动，这一行会划掉。':
    'Both blocks stay as they are, nothing in your library changes, and this line is struck off.',
  '已更正一处：两个块都保留，#{n} 现在多了一行说明：它更正了 #{m}。':
    'Corrected one point: both blocks stay, and #{n} now carries a note saying it corrects #{m}.',
  '已整条替换：现在打包结果里只保留 #{n}，不再带上 #{m}。':
    'Replaced: packs now carry #{n} only; #{m} is left out.',
  // ⭐⭐ 2026-08-23（Ocean 第 8 条「不允许」Spool 知道而不告诉他）：没过闸的那几条也要摆出来。
  'AI 还提到了另外 {n} 处，但引用的原文和你的块对不上，所以 Spool 没有采纳。这是 AI 记串了——你的项目本身没有任何问题。下面是它的原话，你可以自己判断：':
    'The AI said {n} more {n|thing|things}, but the wording it quoted does not match your blocks, so Spool did not act on {n|it|them}. That is the AI misremembering \u2014 nothing is wrong with your project. Here is what it said, so you can judge for yourself:',
  '它的理由：{s}': 'Its reason: {s}',
  '它没说具体指的是哪两个块。': 'It did not say which two blocks it meant.',
  '它提到了 #{m} 和 #{n} 这两个块，但这个项目里根本没有这个编号。':
    'It named blocks #{m} and #{n}, and this project has no such number.',
  '它说 #{n} 这个块替换了它自己。': 'It said block #{n} replaced itself.',
  '它说 #{n} 这个块里有这句话：「{s}」——但那个块里并没有这句话。':
    'It said block #{n} contains this sentence: \u201c{s}\u201d \u2014 that block does not contain it.',
  '在较新的 #{n} 中：': 'In the newer #{n}:',
  // T4/T6（2026-08-23，第五轮实测）
  '还有 {n} 处已经处理过了——你的资料库里已经有记录，所以这里不再重复询问。':
    '{n} more {n|is|are} already settled — your library records {n|it|them}, so {n|it is|they are} not asked again here.',
  '#{n} 这个块已经指向了另一个块，而每个块只能有一条这样的关联。如果要改，请先清除那个块上现有的关联。':
    'Block #{n} already points at a different block, and a block only holds one relation like this. To change it, clear the existing one on that block first.',
  '已保持原样。': 'Left alone.',
  '这两个块里有一个已经不见了，所以没法执行这个操作。':
    'One of these two blocks is gone, so this cannot be done.',
  '已逐块核对完毕。在你点「使用这个版本」之前，资料库里的内容不会有任何改动。':
    'Checked block by block. Nothing in your library changes until you press “Use this version”.',
  '块的对应关系对不上（有的块漏掉了，或者编出了不存在的编号），所以不能写入资料库。请重新运行一次压缩。':
    'The blocks do not line up (some are missing, or numbers were invented), so this may not enter your library. Run the compression again.',
  '没有任何一个块真的变短——资料库里的内容没有改动。':
    'No block actually got shorter — nothing in your library was changed.',
  '写入失败：{msg}': 'Could not write: {msg}',
  '较新的那个块已经指向了另一个块，而每个块只能更正一个块。': 'The newer block already points at another block, and a block can correct only one.',
  '{client} 建议：用「{title}」中的块 {n} 整条替换块 {m}': '{client} suggests: block {n} replaces block {m} of “{title}” in full',
  '{client} 建议：用「{title}」中的块 {n} 更正块 {m} 中的一处': '{client} suggests: block {n} corrects one point in block {m} of “{title}”',
  '旧': 'Old',
  '新': 'New',
  '不作数了：「{q}」': 'No longer holds: “{q}”',
  '（建议）': '(suggested)',
  '块 {n} 已经更正了块 {k}，而每个块只能更正一个块。想更正这一块，请让 AI 另写一个新块。': 'Block {n} already corrects block {k}, and a block can correct only one. To correct this one, ask the AI for a new block.',
  '块 {n} 已经指向了块 {k}，而每个块只能指向一个块。想更正这一块，请让 AI 另写一个新块。': 'Block {n} already points at block {k}, and a block can point at only one. To correct this one, ask the AI for a new block.',
  '块 {n} 已经指向了另一个块，而每个块只能指向一个块。想更正这一块，请让 AI 另写一个新块。': 'Block {n} already points at another block, and a block can point at only one. To correct this one, ask the AI for a new block.',
  '更正一处：两个块都保留，新块会记下它更正了哪句话。整条替换：旧块不再进入打包结果，但仍留在资料库里，随时可以恢复。保持原样：这条建议直接作废。': 'Correct one point: both blocks stay, and the new one records which sentence it corrects. Replace in full: the old block leaves your packs, but stays in the library and can be taken back. Leave alone: the suggestion is dropped.',
  '这条建议涉及的两个块里有一个已经没了，所以已清除。': 'One of the two blocks this suggestion was about is gone, so it was cleared.',
  '无法读取这张图片': 'This image could not be read',
  '图片': 'image',
  '{n} 张图片无法放回原位——仍留在块里，位于正文后面。': '{n} {n|image|images} could not be put back in place — {n|it is|they are} still in the block, after the text.',
  '单击查看，双击编辑': 'Click to view, double-click to edit',
  '上一张': 'Previous',
  '下一张': 'Next',
  '这张图片已不存在': 'This image is no longer here',
  '图片说明（选填）': 'Caption for this image (optional)',
  '从块中删除这张图片（点「完成」后生效；按 Esc 取消）': 'Delete this image from the block (takes effect on Done; Esc cancels)',
  '删除这张图片': 'Delete this image',
  '在图片上方输入…': 'Write above the image…',
  '在图片下方输入…': 'Write below the image…',
  '在图片之间输入…': 'Write between the images…',
  '+ 图片说明': '+ Image caption',
  '这张图片太大了（{n} MB），单张图片不能超过 {max} MB。': 'This image is too large ({n} MB). One image can be at most {max} MB.',
  '块不支持这种图片格式（支持 PNG、JPEG、GIF、WebP 或 TIFF）。': 'That is not an image a block can hold (PNG, JPEG, GIF, WebP or TIFF).',
  '那个块已经没了，所以图片未添加。': 'That block is gone, so the image was not added.',
  '无法保存图片：{msg}': 'The image could not be stored: {msg}',
  '移除这一项': 'Remove this one',
  '一张图片（{w}×{h}）': 'An image ({w}×{h})',
  '正在等待截图保存…角落里的缩略图消失后就会显示': 'Waiting for the screenshot to be saved… it appears once the thumbnail in the corner goes away',
  '正在等待截图保存…角落里的缩略图消失后就会显示。想跳过等待，可在 ⌘⇧5 的「选项」中关闭「显示浮动缩略图」':
    'Waiting for the screenshot to be saved… it appears once the thumbnail in the corner goes away. To skip the wait, turn off “Show Floating Thumbnail” under Options in ⌘⇧5',
  '没有收到截图——等角落里的缩略图消失后，再连按两下 ⌥；或者在 ⌘⇧5 的「选项」中关闭「显示浮动缩略图」': 'The screenshot did not arrive — wait for the thumbnail in the corner to go away, then double-tap ⌥ again; or turn off “Show Floating Thumbnail” under Options in ⌘⇧5',
  'Spool 无法读取桌面上的截图——请在「系统设置」→「隐私与安全性」→「文件和文件夹」中为 Spool 开启「桌面文件夹」': 'Spool cannot read screenshots on the Desktop — turn on “Desktop Folder” for Spool in System Settings → Privacy & Security → Files and Folders',
  '这一版漏掉了数字或日期，不能存入资料库——请先使用上方的「补回」。':
    'This version has dropped a number or a date, so it may not enter your library \u2014 use \u201cAdd back\u201d above first.',
  '已将 {n} 个块替换为压缩版本。每个块都保留了压缩前的原文：在块的工具栏里可以打开查看，也可以切回原文。':
    '{n} {n|block|blocks} replaced with the compressed version. Each keeps its pre-compression original: the block\u2019s toolbar can open it, and switch back to it.',
  '已将 {n} 个块替换为压缩版本。⚠️ 你关闭了「保留压缩前的原文」，因此原来的文字已经没了。':
    '{n} {n|block|blocks} replaced with the compressed version. \u26a0\ufe0f You turned off \u201ckeep the pre-compression original\u201d, so the original words are gone.',
  // S7①（2026-08-24）：压缩稿把 Spool 自己印的骨架行抄进了块正文 —— 真库里发生过两次。
  '压缩版本中有 {n} 行是 Spool 自带的说明，不是你写的内容——未写入资料库。':
    '{n} {n|line|lines} in the compressed version {n|was|were} Spool\u2019s own printed {n|note|notes} rather than your words \u2014 {n|it was|they were} not written to your library.',
  // ⭐ S3（2026-08-24）：⛔ 这两句是「不许无声」那条的全部落点。
  '#{c} 更正了 #{b} 中的一句话——压缩 #{b} 后，已经找不到那句话了。这条更正仍会保留，只是不再标出具体针对哪一句。':
    '#{c} corrects one sentence inside #{b} \u2014 after compressing #{b}, that sentence can no longer be found. The correction stays; it just no longer marks which sentence.',
  '有 {n} 条更正所指的句子在压缩后已找不到。更正仍会保留，只是不再标出具体针对哪一句。':
    '{n} {n|correction points|corrections point} at a sentence that can no longer be found after compression. {n|It stays; it just no longer marks|They all stay; they just no longer mark} which sentence.',
  '已恢复为压缩前的原文': 'Restored to the pre-compression original',
  '压缩这个块时没有保留原文，无法恢复。': 'No original was kept when this block was compressed, so it cannot be restored.',
  '保留压缩前的原文': 'Keep the pre-compression original',
  '压缩会用更简短的版本替换块的文字。保留原文后，你可以随时通过块的工具栏打开查看或切回原文；关闭此项能省一点硬盘空间，但原来的文字就会彻底消失。':
    'Compression replaces a block\u2019s text with a shorter version. Keep the original and the block\u2019s toolbar gets a way to open it and to switch back at any time; turn this off to save a little disk, but the original words are then gone for good.',
  // ⭐ 2026-08-23（Ocean 第 5 条）：看压缩前的原文是一个**来回**的动作，不是一次单程的写库。
  '显示压缩前的文字': 'Show the text before compression',
  '隐藏压缩前的文字': 'Hide the text before compression',
  '压缩前的文字（仅供阅读——资料库中保存的仍是上面的版本）':
    'The text before compression (shown for reading only \u2014 your library still holds the version above)',
  '切回这一版': 'Switch back to this',
  '用这份原文替换上面的文字。之后这个块会视作从未压缩过，下次压缩时仍会纳入其中。':
    'Replaces the text above with this original. The block then counts as never compressed, so it goes back into future compression runs.',
  '这里有 {n} 个块之前已经压缩过，本次已跳过——同一个块不会重复计费。':
    '{n} {n|block|blocks} here {n|has|have} already been compressed and {n|is|are} skipped this time — no second charge for the same block.',
  '这里的块都已经压缩过了，没有新内容需要压缩。': 'Every block here has already been compressed; there is nothing new to compress.',
  '漏掉数字或日期的压缩版本绝不能存入资料库——即使解锁了写入权限也一样。':
    'A compressed version that has dropped a number or a date may never enter your library — that holds even once writing is unlocked.',
  '这一条正是卡在这里——请先使用上方的「补回」。':
    'This one is stuck on exactly that \u2014 use \u201cAdd back\u201d above first.',
  '每个块都会保留压缩前的原文：你可以随时打开阅读，也能随时切回原文。':
    'Each block keeps its pre-compression original: you can open it to read at any time, and switch back to it at any time.',
  '⚠️ 你在设置中关闭了「保留压缩前的原文」——一旦替换进来，原来的文字就没了。':
    '\u26a0\ufe0f You turned off \u201ckeep the pre-compression original\u201d in settings \u2014 once this is swapped in, the original words are gone.',
  // D7：丢掉的数字给一个「加回去」。⚠️ 纯本地动作，不问模型、不花钱。
  // R4：整理是项目里的一个页签，不是一个会盖住一切的窗口。
  '块': 'Blocks',
  // ⭐ 2026-08-23（Ocean 真手指验收）：「整理」那一个页签拆成了「压缩」和「查旧块」两个。
  // ⚠️ 「压缩」这个词本身在右栏那一格已经有了，⛔ 别在这儿再写一遍（同名键编译不过）。
  '压缩（进行中）': 'Compress (running)',
  '压缩（1）': 'Compress (1)',
  // ⭐ 2026-08-23 Ocean 改的名：「『查旧块』名字改成『过期检测』，更加贴切」。
  '过期检测': 'Out-of-date check',
  // P9C — the 「压缩」 / 「过期检测」 tabs while DeepSeek is off.
  '压缩：让 AI 把这个项目改写得更精简，并合并重复内容。在你逐块检查确认前，资料库里的内容不会有任何改动。使用本机上的 Claude Code / Codex，或你自己的 API key。':
    'Compress: an AI writes this project shorter and merges what repeats. Nothing in your library changes until you have checked it block by block. Uses Claude Code / Codex on this computer, or your own API key.',
  '过期检测：让 AI 通读这个项目，找出已被后来的块整条替换的旧块。每一个都由你来定；在你点击前，资料库里的内容不会有任何改动。使用本机上的 Claude Code / Codex，或你自己的 API key。':
    'Out-of-date check: an AI reads this project and finds old blocks that a later block replaces outright. You decide each one; until you click, nothing in your library changes. Uses Claude Code / Codex on this computer, or your own API key.',
  '过期检测（{n}）': 'Out-of-date check ({n})',
  '过期检测（进行中）': 'Out-of-date check (running)',
  '检测过期中': 'Checking dates',
  '正在检查这个项目中是否有已过期的块': 'Checking this project for blocks that have gone out of date',
  '正在读取这个项目…': 'Reading this project\u2026',
  '重试': 'Try again',
  '这个项目有一份压缩草稿等待检查——打开查看':
    'A compressed draft for this project is waiting to be checked \u2014 open it',
  // ⑥ 睡前排队，2026-08-23 从右栏搬进「压缩」页签（Ocean 第 4 条）。
  // ⭐ 2026-08-24 改的词（Ocean 第 3 条）：「一起压」→「自动压缩」，并把夜里跑的好处写出来。
  '今晚 {at} 起自动压缩（已排队 {n} 个）':
    'Compressed automatically tonight, starting {at} ({n} queued)',
  '加入今晚自动压缩（已排队 {n} 个）':
    'Add to tonight\u2019s automatic compression ({n} queued)',
  '夜间运行更省钱——DeepSeek 在北京时间 00:30 至 08:30 期间半价计费（如使用其他服务商，请查看对应的价格表）。而且你不用干坐着等：早上起来再检查草稿就行。':
    'Nights cost less \u2014 DeepSeek charges half price between 00:30 and 08:30 Beijing time (on another provider, check that provider\u2019s price list). And you do not have to sit there waiting: check the drafts in the morning.',
  '正在按队列逐个压缩项目——每份完成的草稿都会留在对应项目的「压缩」标签页里。':
    'Working through the queue one project at a time \u2014 each finished draft waits on that project\u2019s Compress tab.',
  // 项目管理那一行上的同一个开关 —— 多个项目一次勾完（Ocean 第 4 条后半句）。
  '加入今晚运行': 'Add to tonight\u2019s run',
  '已加入今晚运行': 'In tonight\u2019s run',
  '今晚 {at} 自动开始：队列中的项目会逐个压缩，每份草稿都会留在对应项目的「压缩」标签页里。开始时间也在那里设置。':
    'Starts automatically tonight at {at}: the queued projects are compressed one at a time, and each draft waits on that project\u2019s Compress tab. The start time is set there too.',
  '已加入队列，点击「立即运行」或设置开始时间后才会启动。每份完成的草稿都会留在对应项目的「压缩」标签页里。':
    'Queued until you press \u201cRun now\u201d or set a start time. Each finished draft waits on that project\u2019s Compress tab.',
  // 左侧边栏：正在压缩的那个项目（Ocean 2026-08-22）。
  '压缩中': 'Compressing',
  '正在压缩这个项目': 'This project is being compressed right now',
  '仅压缩块 #{n}，不会改动资料库里的任何内容。':
    'Compressing block #{n} only. Nothing in your library is touched.',
  '丢弃这份草稿': 'Discard this draft',
  '块数': 'Blocks',
  '长度': 'Length',
  '耗时': 'Time',
  '费用': 'Cost',
  // Ocean 2026-08-22 第 6 条：模型自述折起来，「报告写简略一点」。
  '声称删减的内容（{n}）': 'What it says it cut ({n})',
  // 同一天第 1 条：整理页上要指一句「去右边栏」。
  // D-c：坏结果自动重跑一次 —— 重压过必须说，不然那个钱数会莫名其妙翻倍。
  '第一次结果不可用，所以又跑了一次。这是第二次的结果，费用包含两次。':
    'The first attempt was unusable, so it ran once more. This is the second; the cost covers both.',
  '第一次结果不可用，重试也失败了。当前显示的仍是第一次的结果，费用包含两次。':
    'The first attempt was unusable and the retry did not go through. This is still the first; the cost covers both.',
  // D-a：压之前先在本地数一遍这个项目有多少重复。
  '这个项目里没有发现重复内容。压缩主要就是用来合并重复内容的——这次运行也精简不了多少，这笔钱你可以省下来。':
    'No repeated content found in this project. Merging repeats is what compression mainly does — this run would not make it much shorter, so you can keep the money.',
  '这里有 {n} 组重复内容，共有 {b} 个块可以合并——压缩合并的就是这些内容。':
    '{n} {n|group|groups} of repeated content here, {b} {b|block|blocks} that could be merged away — that is what compression merges.',
  '你已从原文补回 {n} 个数字/日期——这些行都是你自己的原话，一字未改。':
    'You added back {n} {n|number/date|numbers/dates} from the original — those lines are your own words, verbatim.',
  '已从原文补回 {n} 个数字/日期': 'Added back {n} {n|number/date|numbers/dates} from the original',
  '已从原文补回 {n} 个数字/日期；其中 {m} 行放到了原本所在小节的末尾，未放入块内':
    'Added back {n} {n|number/date|numbers/dates} from the original; {m} {m|line|lines} went to the end of the section they came from, not inside a block',
  '这些内容已经包含在压缩版本中——无需补回。': 'These are already in the compressed version — nothing to add back.',
  '这 {n} 项无法补回：压缩版本里没有合适的位置可放。请重新运行压缩。':
    'These {n} cannot be added back: there is nowhere in the compressed version to put them. Run the compression again.',
  '「只删重复」在单个块上几乎派不上用场：合并重复才是主要工作，而重复内容是跨块存在的——单个块看不到其他块。想要去除重复，请压缩整个项目。':
    '\u201cOnly drop repeats\u201d has almost nothing to do on a single block: merging repeats is the main job, and repeats live ACROSS blocks — one block on its own cannot see the others. To drop repeats, compress the whole project.',
  '单独压缩一个块时，只能把表述改得更简短——它看不到其他块，所以无法跨块去除重复。当某个块特别长时（比如一整张网页），就值得单独压缩。':
    'On its own, a block can only be said more briefly — it cannot see the other blocks, so it cannot drop repeats across them. Worth it when one block is very long (a whole web page, say).',

  // 四带的名字和悬停说明（band.ts）。⚠️ 以前这八条根本没进过 EN —— 英文界面上显示的是中文。
  // D6（2026-08-22）改名字的时候一起补上。
  '你自己写的': 'Written by you',
  '原始材料': 'Source material',
  'AI 写的说明': 'Write-up by an AI',
  '与 AI 的对话': 'A conversation with an AI',
  '没有来源标注 = 你自己在 Spool 里写下的内容。这是打包结果里最权威的一档。':
    'No source label = you typed it into Spool yourself. The most authoritative band in a pack.',
  '来自邮件、机构网页或文件。打包结果会把这类内容当作客观事实。':
    'From email, an institutional page, a file. A pack treats these as ground truth.',
  '其他 AI 写下的解释说明。适合用来搭框架，不能当作事实。':
    "Another AI's written-up explanation. Useful as framing, not as fact.",
  '与其他 AI 的来回对话。里面的回答并不可靠，你反复追问的问题才是重点。':
    'A back-and-forth with another AI. The answers in it are not reliable; what you kept asking is.',

  // §9.6.5 ④：按块配对，配不上要明说。
  '有 {n} 个块在压缩版本里完全没出现——已在下方逐块标出。':
    '{n} {n|block is|blocks are} nowhere in the compressed version — marked block by block below.',
  '有 {n} 个块出现了原文里根本没有的数字。': '{n} {n|block carries|blocks carry} numbers the original never had.',
  '有 {n} 个块出现了不止一次（#{s}）——同样的内容写了两遍。':
    '{n} {n|block appears|blocks appear} more than once (#{s}) — it wrote the same content twice.',
  '你的批注、高亮和引用链接绝不会发送给 AI——Spool 事后会把它们原封不动地放回原处。':
    'Your annotations, highlights and citation links are never sent to the AI — Spool puts them back verbatim afterwards.',
  // R5（2026-08-22）：摘下来的批注/高亮没能原样放回去。⛔ 必须报，不能静默。
  '{n} 条批注/关联行无法放回——它们所属的块在压缩版里找不到了。':
    '{n} annotation/relation {n|line|lines} could not be put back — the block {n|it belongs|they belong} to is nowhere in the compressed version.',
  '{n} 处高亮无法放回——包含高亮的句子改写了。':
    '{n} {n|highlight|highlights} could not be put back — the sentence holding {n|it|them} was rewritten.',
  '必须逐字保留的内容没能完整留下来——已在下方逐块标出：':
    'Something that had to survive word for word did not — marked block by block below:',
  '{n} 条批注丢失': '{n} {n|annotation is|annotations are} gone',
  '{n} 条引用/替换关联丢失——这一块引用或替换了哪一块，已经没有记录了。':
    '{n} citation/supersession {n|link is|links are} gone — which block this one cites or replaces is no longer recorded',
  '有 {n} 处的弯引号变成了直引号——内容没变，但严格来说不再「逐字一致」。':
    'Curly quotes swapped for straight ones in {n} {n|place|places} — content unchanged, but \u201cword for word\u201d is broken.',
  '这次无法逐块对比——压缩版里没有打包条目行（模型没有保留 #编号 格式），已退回全文对比。':
    'This one cannot be compared block by block — the compressed version has no pack entry lines (the model did not keep the #number format). Falling back to whole-text comparison.',
  '原文': 'Original',
  '（带删除线的字没有留下来）': '(struck-through characters did not make it in)',
  '（带底色的字是它写的）': '(shaded characters are what it wrote)',
  '你已补回这段内容': 'you added this back',
  '（原文里没有这一块）': '(the original has no such block)',
  '压缩版里找不到这一块': 'This block is nowhere in the compressed version',
  '原文里没有这一块——这个编号是它编出来的':
    'The original has no such block — it invented this number',
  '它把这一块整条删掉了，或是合并进了别的块。左边的内容已经没有对应归处——请自己核对一下。':
    'It dropped this block entirely, or merged it into another one. Nothing on the left has a home any more — check for yourself.',
  '丢了一条批注：{s}': 'An annotation is gone: {s}',
  '丢了一处你的高亮：{s}': 'A highlight of yours is gone: {s}',
  '丢了一条引用/替换关联：{s}': 'A citation/supersession link is gone: {s}',
  '丢了 {n} 个数字/日期——它们所在的句子已在下方逐块标出。':
    '{n} {n|number/date is|numbers/dates are} gone — the {n|sentence it was in is|sentences they were in are} marked block by block below.',
  '全部补回': 'Add all back',
  '这些句子里的数字/日期在压缩版里丢了：':
    'The numbers/dates in these sentences are gone from the compressed version:',
  '补回': 'Add back',
  '它写了一条你根本没写过的批注：{s}': 'It wrote an annotation you never wrote: {s}',

  // §9.6.4 ⑥：睡前排队、起床核对。
  '开始时间': 'Start at',
  '开始时间（分钟）': 'Start at (minutes)',
  '24 小时制': '24-hour clock',
  '取消定时': 'Cancel the schedule',
  '立即运行': 'Run now',
  '统计中…': 'measuring…',
  '{k}k 字符': '{k}k characters',
  '总计': 'Total',
  // D2/D3（2026-08-22）：右栏分两段 —— 这个项目的结果不写项目名（就在它自己的栏里），
  // 别的项目的写清楚点了会切过去。
  '其他项目中已压缩（{n}）': 'Compressed in other projects ({n})',
  '{name}——切过去查看': '{name} — switch over and check it',
  '先切换到 {name}，再打开它的核对表': 'Switches to {name} first, then opens its check table',
  '{name} 未完成压缩：{why}': '{name} did not compress: {why}',
  '已核对——从列表中移除': 'Checked — take it off the list',
  '那个项目已不存在': 'that project is gone',
  '无法整理这个项目的上下文：{msg}': 'Could not assemble this project\u2019s context: {msg}',
  // P9V-2（10-24 第 192、196 – 202 条）：过期检测查整个工作区。⚠️ 三个按钮的名字和只查一个项目那一页一样。
  '整个「{ws}」（{n} 个项目）': 'All of “{ws}” ({n} {n|project|projects})',
  '仅当前项目': 'Just this project',
  '〈{name}〉#{n}': '“{name}” #{n}',
  '〈{name}〉': '“{name}”',
  '（已删除的项目）': '(deleted project)',
  '检查整个「{ws}」：看看哪些旧块已经被别的块整条替换（跨项目也算），以及哪些项目看起来已经完成。只要你不点按钮，资料库里的任何东西都不会改动。':
    'Checks all of “{ws}”: which old blocks another block has replaced outright (across projects too), and which projects look finished. Nothing in your library changes unless you press a button.',
  '已发送': 'Sent',
  '每月自动检查（{d}）': 'Monthly automatic check ({d})',
  '已替换的块（{n}）': 'Replaced blocks ({n})',
  '资料库里已经记录了 {by} 更正 {old}。再次点击「更正一处」只会重写引文；如果想让打包时不再带上 {old}，请点击「整条替换」。':
    'The library already records {by} correcting {old}. Clicking “Correct one point” again only rewrites the quote; to keep {old} out of packs, click “Replace in full”.',
  '在较旧的 {b} 中：': 'In the older {b}: ',
  '在较新的 {b} 中：': 'In the newer {b}: ',
  '已更正一处：两个块都会保留，且 {by} 上会附带一条说明，注明它更正了 {old}。':
    'Corrected one point: both blocks stay, and {by} now carries a note saying it corrects {old}.',
  '已替换：之后打包只带 {by}，不再包含 {old}。': 'Replaced: packs now carry {by} only; {old} is left out.',
  '两个块都会保留，只是在 {by} 上加一条说明，注明它更正了 {old}。打包时依然两个都带，所以内容不会变短。':
    'Both blocks stay. {by} simply gets a note saying it corrects {old}. Packs still carry both, so nothing gets shorter.',
  '从现在起，打包时只带 {by}，不再包含 {old}（它不会删掉——依然留在原项目中，也照样能搜到）。⚠️ {old} 本身很短：把它排除掉反而会让打包结果略微变长，因为用来占位的「已替换」说明行比这个块本身还要长。':
    'From now on packs carry {by} only; {old} is left out (it is not deleted — it stays in its project and is still searchable). ⚠️ {old} is short: leaving it out actually makes the pack a little longer, because the “replaced” line that stands in for it is longer than the block itself.',
  '从现在起，打包时只带 {by}，不再包含 {old}（它不会删掉——依然留在原项目中，也照样能搜到）。':
    'From now on packs carry {by} only; {old} is left out (it is not deleted — it stays in its project and is still searchable).',
  '可能已完成的项目（{n}）': 'Projects that may be finished ({n})',
  '「{name}」看起来已经完成': '“{name}” looks finished',
  '项目原文写道：': 'In its own words: ',
  '在 {b} 中：': 'In {b}: ',
  '那个项目已不存在。': 'That project is gone.',
  '已标为完成。': 'Marked done.',
  '标为完成': 'Mark done',
  '会打开与项目顶部「完成」按钮相同的面板，你可以在里面顺手写一句结论。以后想继续做，重新打开就行；当工作区里的所有项目都完成后，整个工作区会自动移入归档。':
    'Opens the same panel as “Done” at the top of the project, where you can jot a one-line conclusion. To pick it up again later, just reopen it; when every project in a workspace is done, the workspace moves to the archive by itself.',
  '项目保持原样，这一行会划掉。': 'The project stays as it is, and this line is struck off.',
  '这个工作区大约有 {a} 万字——超过了单次检查 {b} 万字的上限——所以这次没有发送。':
    'This workspace comes to about {ac} characters — more than the {bc} one check can send — so nothing was sent this time.',
  '你可以先只检查当前项目，或者把已经完成的项目先标为完成。':
    'You can check just this project first, or mark the projects that are finished as done.',
  '检查完成——这个工作区里没有被整条替换的块，也没有看起来已完成的项目。':
    'Done — no block in this workspace has been replaced outright, and no project looks finished.',
  '这会把当前工作区里 {n} 个未完成的项目一起发给 AI，让它判断两件事：有没有哪个旧块已经被别的块整条替换（跨项目也算），以及有没有哪个项目看起来已经完成。这一步会产生费用。':
    'It sends the {n} unfinished {n|project|projects} in this workspace to the AI together and asks two things: has any old block been replaced outright by another block (across projects too), and does any project look finished. This step costs money.',
  '有 {n} 个私密项目未发送。': '{n} private {n|project is|projects are} not sent.',
  '这个页面只会建立块之间的关联或把项目标为完成，绝不会改动任何块的正文。': 'This page only links blocks and marks projects done; it never changes any block’s text.',
  '它写了「{a}」和「{b}」，但这不是 Spool 发送时用的编号格式，没法判断它指的是哪几个块。':
    'It wrote “{a}” and “{b}”, which are not numbers in the form Spool sent, so there is no telling which blocks it meant.',
  '「{a}」或「{b}」里有一个项目这次并没有发送。': 'One of the projects in “{a}” / “{b}” was not sent this time.',
  '它提到了 {old} 和 {by}，但那个项目里并没有这个编号。': 'It named {old} and {by}, and that project has no such number.',
  '它说 {by} 替换了它自己。': 'It said {by} replaced itself.',
  '它说 {old} 里包含「{s}」——但那个项目里根本没有这句话。':
    'It said {old} contains “{s}” — that sentence is not in that project.',
  '它说 {old} 里包含「{s}」——但那个块里根本没有这句话。':
    'It said {old} contains “{s}” — that sentence is not in that block.',
  // P9V-4（第 198 条）：每月自动查一次。
  '每月检查一次整个「{ws}」': 'Check all of “{ws}” once a month',
  '使用 {vendor} API（按长度计费）。仅在 Spool 打开时运行；检查结果会显示在这个页面，并在标签页上显示数量，不会进入「待确认」。':
    'Uses the {vendor} API (charged by length). Only while Spool is open; what it finds lands on this page with a count on the tab, not in Review.',
  '使用这台 Mac 上的 {engine}。仅在 Spool 打开时运行；检查结果会显示在这个页面，并在标签页上显示数量，不会进入「待确认」。':
    'Uses {engine} on this Mac. Only while Spool is open; what it finds lands on this page with a count on the tab, not in Review.',
  '下次大约在 {d}。': 'Next around {d}.',
  '下次检查在 10 分钟内开始。': 'Next check within 10 minutes.',
  // P9V-5（第 197 条后半）：右栏看得出开没开每周自动跟进。
  '每周搜索一次 · 尚未连接支持联网搜索的 AI，正在等待': 'Searches weekly · no AI that can search the web is connected, so it is waiting',
  '每周搜索一次 · 下次搜索在 10 分钟内开始': 'Searches weekly · next search within 10 minutes',
  '每周搜索一次 · 下次大约在 {day}': 'Searches weekly · next around {day}',
  // P9Y（第 206、208 条）：项目连文件夹 + SPOOL.md。
  '关联文件夹':
    'Linked folder',
  '关联文件夹…':
    'Connect a folder…',
  '上次同步于 {day} · 尚未选择现状文件':
    'Last synced {day} · no state files picked yet',
  '上次同步于 {day} · 此后有 {n} 份现状文件发生变化':
    'Last synced {day} · {n} state {n|file|files} changed since',
  '上次同步于 {day} · 现状文件无变化':
    'Last synced {day} · state files unchanged',
  '更多':
    'More',
  '文件夹换了位置，Spool 已经找到它。':
    'The folder moved; Spool followed it.',
  '已修改':
    'changed',
  '已缺失':
    'gone',
  '现状':
    'state',
  '同步':
    'Sync',
  '位置':
    'Location',
  '现状文件':
    'State files',
  '尚未选择':
    'None chosen yet',
  '无变化':
    'unchanged',
  '其他变化':
    'Other changes',
  '无':
    'None',
  '另有 {n} 个文件发生变化':
    '{n} other {n|file|files} changed',
  '{n} 次提交':
    '{n} {n|commit|commits}',
  '新增':
    'new',
  '还有 {n} 项':
    '{n} more',
  '让 AI 读取它':
    'Let AI read it',
  '你手动改过 SPOOL.md 里属于 Spool 的部分，因此项目有变动时，Spool 不会覆盖它。':
    'You edited Spool’s section of SPOOL.md, so Spool will not overwrite it when the project changes.',
  '查看差异':
    'See the difference',
  '文件夹里已找不到 SPOOL.md。':
    'SPOOL.md is no longer in the folder.',
  'SPOOL.md 里已找不到属于 Spool 的部分。':
    'Spool’s section is no longer in SPOOL.md.',
  '重新写入':
    'Write it again',
  '更改现状文件':
    'Change state files',
  '设为主项目':
    'Make main project',
  '更改文件夹':
    'Change folder',
  '这个文件夹所在的磁盘未连接':
    'This folder is on a disk that is not connected',
  '这个文件夹在废纸篓里':
    'This folder is in the Trash',
  '这个文件夹已删除':
    'This folder has been deleted',
  'Spool 找不到这个文件夹':
    'Spool cannot find this folder',
  '勾选 1–3 个能说明当前进展和做到哪一步的文件——比如计划表、交接文档或 README。AI 会通过它们了解现状；一旦其中有文件更新，Spool 也就知道文件夹里的工作往前推进了。':
    'Tick 1 – 3 files that say what is being done now and how far it has got — a plan, a hand-off, a README. An AI reads these to know where things stand, and when one changes Spool knows the folder has moved ahead.',
  '这个文件夹里没有找到写给人看的文档。你可以先跳过这一步，稍后再从卡片里选择。':
    'No documents written for people were found in this folder. You can skip this and pick later from the card.',
  '推荐':
    'Suggested',
  '按日期命名的系列文件：之后会自动读取日期最新的那一份':
    'A dated series: from now on the newest by date is read',
  '最多选 {n} 个。':
    '{n} at most.',
  '在这个文件夹里干活的 AI 不会主动去读 SPOOL.md。选一种或几种方式让它看到——也可以都不选，稍后随时能在卡片里改。':
    'An AI working in this folder will not read SPOOL.md on its own. Pick one or more ways for it to see it — or none; you can change this later from the card.',
  '在这个文件夹的 CLAUDE.md 里加上一行 @SPOOL.md':
    'Add the line @SPOOL.md to this folder’s CLAUDE.md',
  '这样 Claude Code（在 VS Code 或终端里）启动时就会一并读取 SPOOL.md。':
    'Claude Code (in VS Code or the terminal) then reads SPOOL.md along with it when it starts.',
  '这个文件夹里没有 CLAUDE.md，Spool 也不会主动创建。':
    'This folder has no CLAUDE.md, and Spool will not create one.',
  '在这个文件夹的 AGENTS.md 中添加「开始前先读取 SPOOL.md」':
    'Add “read SPOOL.md before starting” to this folder’s AGENTS.md',
  'Codex（命令行和桌面端）会读取 AGENTS.md。它没法直接引入其他文件，所以得靠这句话。':
    'Codex (command line and desktop) reads AGENTS.md. It has no way to import a file, so it relies on this sentence.',
  '这个文件夹里没有 AGENTS.md，Spool 也不会自动创建。':
    'This folder has no AGENTS.md, and Spool will not create one.',
  '在全局指令中添加「如果工作文件夹里有 SPOOL.md，先读取它」':
    'Add “read SPOOL.md if the working folder has one” to the global instructions',
  '这会修改一键配置写入 ~/.claude/CLAUDE.md 和 ~/.codex/AGENTS.md 的段落。之后关联的所有文件夹都会生效；仅对通过一键配置设置好的客户端有效。':
    'Changes the section one-click setup wrote into ~/.claude/CLAUDE.md and ~/.codex/AGENTS.md. Covers every folder you link from now on; only works for clients set up with one-click setup.',
  '如果用的 AI 不读这些文件（比如 Claude 桌面端的普通对话或 ChatGPT），开始时粘贴这句话：':
    'For an AI that reads none of these files (a regular chat in the Claude desktop app, ChatGPT), paste this when you start:',
  '这个文件夹已关联到 Spool。开始前先读取根目录下的 SPOOL.md。':
    'This folder is linked to Spool. Read SPOOL.md at its top level before starting.',
  '已关联：SPOOL.md 已放在「{name}」的根目录':
    'Linked: SPOOL.md is at the top of “{name}”',
  '关联后，Spool 会：':
    'Once linked, Spool will:',
  '列出里面的文件，检查自上次以来有哪些变化——只看文件名、大小和修改时间。':
    'List the files in it and see what changed since last time — names, sizes and modified times only.',
  '读取你在下一步中勾选的现状文件。':
    'Read the state files you tick in the next step.',
  '在这个文件夹的根目录生成一份 SPOOL.md，告诉在此工作的 AI 它对应哪个 Spool 项目、两边不一致时以哪边为准，以及何时写回。你可以随时打开编辑。':
    'Put a SPOOL.md at the top of this folder that tells an AI working here which Spool project it belongs to, which side is the authority when they disagree, and when to write back. You can open it and edit it.',
  '它不会读取代码，不会在后台监控，也不会运行 git。':
    'It does not read code, does not watch in the background, and does not run git.',
  '上层的 {path} 已经关联到 Spool 了。这个文件夹会生成自己的 SPOOL.md；在这个子文件夹里工作的 AI 会优先读取离它更近的这一份。':
    '{path} above is already linked to Spool. This folder gets a SPOOL.md of its own; an AI working in this subfolder reads the nearer one.',
  '下层的 {path} 已经关联到 Spool 了；它的 SPOOL.md 不会受影响。':
    '{path} below is already linked to Spool; its SPOOL.md is not affected.',
  '这个文件夹里已经有 SPOOL.md 了。Spool 会先备份它，然后把自己的部分放在最前面，你原来写的内容保留在下面。':
    'The folder already has a SPOOL.md. Spool backs it up first, then puts its own section at the top and keeps what you wrote below.',
  '{dirs} 已被 .gitignore 忽略，而且里面文件太多，所以没有列出来。':
    '{dirs} is ignored by .gitignore and holds too many files, so it is not listed.',
  '文件太多：Spool 只会检查前 20,000 个。':
    'Too many files: Spool looks at the first 20,000.',
  '这是一个 git 仓库。要把 SPOOL.md 一起提交吗？':
    'This is a git repository. Should SPOOL.md be committed with it?',
  '仅保留在这台电脑上（推荐）':
    'Keep it on this computer only (suggested)',
  '就算在公开仓库里，你的 Spool 项目名也绝不会传到 GitHub；同时不会改动 .gitignore。':
    'Even in a public repository your Spool project names never reach GitHub; .gitignore is untouched.',
  '在另一台电脑上克隆仓库时不会有这个文件；到那台电脑的 Spool 里重新关联即可。':
    'A clone on another computer has no such file; link it again in Spool on that computer.',
  '一起提交':
    'Commit it',
  '其他电脑和协作者在克隆仓库时会一并拿到这个文件。':
    'Other computers and collaborators get it when they clone.',
  '项目名会进入 git 历史记录，而且对没装 Spool 的人来说这个文件没什么用。':
    'Project names go into the git history, and the file means nothing to anyone without Spool.',
  '好处：{x}':
    'Good: {x}',
  '代价：{x}':
    'Cost: {x}',
  '选择「仅保留在这台电脑上」会在 .git/info/exclude 中添加一行 SPOOL.md——这是 git 自带的本地忽略列表，只对当前电脑生效。':
    '“On this computer only” adds a SPOOL.md line to .git/info/exclude — git’s own ignore list that applies to this computer alone.',
  '哪些文件记录了当前进展':
    'Which files say where things stand',
  'SPOOL.md 和 git':
    'SPOOL.md and git',
  '第 {i} 步，共 {n} 步':
    'Step {i} of {n}',
  '上一步':
    'Back',
  '下一步':
    'Next',
  '更换文件夹':
    'Change the folder',
  '断开并重新选择':
    'Disconnect and choose',
  '会先断开当前关联的文件夹（{path}），然后再让你选择新的。':
    'First the current one ({path}) is disconnected, then you choose the new one.',
  '{path} 里的 SPOOL.md 要怎么处理？':
    'What should happen to the SPOOL.md in {path}?',
  '移除 Spool 的部分':
    'Remove Spool’s section',
  '如果文件里只剩下 Spool 放进去的标题，整个文件都会被删掉；Spool 添加到 CLAUDE.md、AGENTS.md 和 .git/info/exclude 里的行也会一并移除（你改过的部分会保留）。':
    'If only the heading Spool put there is left, the whole file goes; the lines Spool added to CLAUDE.md, AGENTS.md and .git/info/exclude go too (any you changed stay).',
  '保留':
    'Keep it',
  '文件夹里的任何东西都不会改动，只是不再更新 SPOOL.md。':
    'Nothing in the folder changes. SPOOL.md is no longer updated.',
  'SPOOL.md 里的 Spool 部分':
    'Spool’s section of SPOOL.md',
  '保留我的修改':
    'Keep my edit',
  '使用新内容':
    'Use the new one',
  '带 − 的行是文件现在的样子（你的修改）；带 + 的行是 Spool 准备写入的内容。替换前会先备份旧版本。':
    'Lines with − are what the file says now (your edit); lines with + are what Spool would write. The old version is backed up before it is replaced.',
  '这个文件在添加后发生过修改，Spool 已经重新读取了它的文本。打开一次这个文件，这个标记就会消失。':
    'This file changed after it was attached; Spool has read its text again. Once you open the file, this mark goes away.',
  '那个文件夹已经不存在了':
    'That folder is no longer there',
  '最多只能选 {n} 个现状文件':
    'Pick {n} state {n|file|files} at most',
  'Spool 现在找不到这个文件夹':
    'Spool cannot find this folder right now',
  '未更改：{msg}':
    'Not changed: {msg}',
  // P9Y 第二轮（第 210 条）：工作区连文件夹 + 工作区页面。
  'SPOOL.md 未更新：{msg}':
    'SPOOL.md was not updated: {msg}',
  '上层工作区「{ws}」已关联到 {path}；这里的项目都列在那里的 SPOOL.md 中。':
    'The workspace above, “{ws}”, is linked to {path}; the projects here are listed in the SPOOL.md there.',
  '主项目':
    'Main project',
  '单击打开工作区页面，双击重命名':
    'Click to open the workspace page, double-click to rename',
  '位于「{ws}」· ':
    'In “{ws}” · ',
  '在工作区中管理':
    'Manage in the workspace',
  '在此文件夹中工作的 AI 默认会写回到这个项目':
    'An AI working in this folder writes back into this project by default',
  '它所属的工作区已关联到 {path}。设为私密后，它会从那里的 SPOOL.md 中移除。':
    'Its workspace is linked to {path}. Making it private takes it out of the SPOOL.md there.',
  '通过工作区「{ws}」关联':
    'Linked through the workspace “{ws}”',
  '{n} 个已完成':
    '{n} finished',
  '所属工作区尚未关联文件夹 · 去关联':
    'Its workspace has no linked folder · link one',
  '将「{ws}」关联到文件夹「{name}」':
    'Link “{ws}” to the folder “{name}”',
  '将工作区「{title}」关联到此文件夹。其中所有未完成且非私密的项目都归属该文件夹，之后新增的也算；除非子工作区单独关联了其他文件夹，否则也会跟着关联到这里。':
    'Link the workspace “{title}” to this folder. Every unfinished, non-private project in it belongs to the folder, including ones added later; sub-workspaces follow it unless they link a folder of their own.',
  '将这个工作区关联到电脑上的某个文件夹（比如代码仓库或论文文件夹）。Spool 会留意那里的计划有没有变化，并在里面放一份 SPOOL.md，告诉在此工作的 AI 这些项目是什么。':
    'Link this workspace to a folder on your computer (a code repository, a thesis folder). Spool watches whether the plan there has changed, and puts a SPOOL.md there telling the AI working in it what these projects are.',
  '断开工作区「{title}」与 {path} 的关联':
    'Disconnect the workspace “{title}” from {path}',
  '没有正在进行的项目。':
    'No projects in progress.',
  '私密项目不会写入 SPOOL.md；在这个文件夹里工作的 AI 不会知道它的存在。':
    'A private project is not written into SPOOL.md; the AI working in this folder does not know it exists.',
  '为这个工作区单独关联一个文件夹…':
    'Link this workspace to a folder of its own…',
  '如果还有其他工作区也关联着这个文件夹，SPOOL.md 会保留，只会把当前工作区从中移除。':
    'If other workspaces are linked to this folder too, SPOOL.md stays and only this workspace is taken out of it.',
  '这个工作区已经不存在了。':
    'This workspace no longer exists.',
  '这个工作区已经关联过文件夹了':
    'This workspace is already linked to a folder',
  '这个工作区尚未关联文件夹':
    'This workspace is not linked to a folder',
  '这个工作区里还没有项目。':
    'No projects in this workspace yet.',
  '这个文件夹已经关联到工作区 {them}；「{title}」也会一并写入同一份 SPOOL.md。':
    'This folder is already linked to the workspace {them}; “{title}” will be added to the same SPOOL.md.',
  '已关联到 {path}':
    'Linked to {path}',
  '已关联到 {path}；自上次同步后，那里的某个现状文件有变动':
    'Linked to {path}; a state file there changed since the last sync',
  '选择其他文件…': 'Choose another file…',
  '选择现状文件': 'Choose a state file',
  '正在选择…': 'Choosing…',
  '选择此文件夹内的任意文件。Markdown 和 TXT 可直接读取；PDF 和 DOCX 需要开启「自动提取附件文字」。其他格式只会追踪文件变动，不会把内容分享给 AI。':
    'Choose any file inside this folder. Markdown and TXT can be read directly; PDF and DOCX need file text extraction enabled. Other formats are tracked for changes without sharing their contents with AI.',
  '仅追踪变动，不会把内容分享给 AI。': 'Tracks changes without sharing its contents with AI.',
  '请选择已关联文件夹内的文件': 'Choose a file inside the linked folder',
  '这个文件已经不存在了': 'This file is no longer there',
  '请选择一个文件': 'Please choose a file',
  // P10 · 周回顾二（结构化）
  '截止于 {date}': 'Due {date}',
  '新进展': 'What moved',
  '卡点': 'Stuck on',
  '信号': 'Signals',
  '建议': 'Suggested',
  '将截止日期设为 {date}': 'Set the deadline to {date}',
  '添加跟进：{text}': 'Add a follow-up: {text}',
  '依据：': 'Based on: ',
  '原内容：': 'Old: ',
  '新内容：': 'New: ',
  '它引用的这句话并不在发送给它的材料里。': 'The words it quoted are not in the material that was sent.',
  '它写的项目名在 Spool 里找不到匹配项（或者匹配到了多个）。':
    'The project name it wrote matches no project in Spool (or more than one).',
  '这两处引用与该项目里的块对不上。': 'The two quotes do not match blocks in that project.',
  '这两处引用都在同一个块里。': 'Both quotes are in the same block.',
  'Spool 没有这个操作。': 'That is not one of the actions Spool has.',
  '这个日期不存在。': 'The date is not a real date.',
  '漏掉了它本该填写的内容。': 'Something it had to fill in is missing.',
  'AI 还多说了 {n} 条，上面没有显示。这是 AI 搞错了，不是你项目的问题。以下是它的原话：':
    'The AI said {n} more, which are not shown above. That is the AI getting it wrong, not a problem with your projects. Here is what it said:',
  '这个项目已标为完成，因此不会生成建议操作。': 'This project is marked done, so it gets no suggested actions.',
  '将截止日期从 {a} 改到 {b}': 'Move the deadline from {a} to {b}',
  '提议替换旧块（将进入待确认）': 'Propose replacing the old block (goes to Review)',
  '提议更正（将进入待确认）': 'Propose a correction (goes to Review)',
  '截止日期已经是这一天了。': 'The deadline is already that day.',
  '已经在跟进列表里了。': 'Already in the follow-up list.',
  '已放入待确认，等你处理。': 'Waiting for you in Review.',
  '那两个块已经处理过了。': 'Those two blocks were already dealt with.',
  '那两个块已经不在了。': 'Those two blocks are gone.',
  '这一步没成功': 'That step did not go through',
  '按 {key} 可撤销。': '{key} undoes it.',
  '周回顾已更新': 'Weekly review updated',
  '{p} 个项目 · {a} 条建议操作 · 点击打开': '{p} {p|project|projects} · {a} suggested {a|action|actions} · click to open',
  '已完成。': 'Done.',
  '已添加到跟进。': 'Added to follow-ups.',
  '这个项目已标为完成，周回顾不会动它。': 'This project is marked done; the weekly review leaves it alone.',
  '关掉这条跟进：{line}': 'Close this follow-up: {line}',
  '已关掉。': 'Closed.',
  '这条跟进已经关掉了。': 'This follow-up is already closed.',
  '这条跟进已经不在了。': 'This follow-up is no longer there.',
  '它提到的这条跟进在该项目中并未开启（或者已经关掉了）。': 'The follow-up it named is not open in this project (or was already closed).',
  '这是一条永久跟进，周回顾不会关掉它。': 'That is a standing follow-up; the weekly review does not close it.',
};
