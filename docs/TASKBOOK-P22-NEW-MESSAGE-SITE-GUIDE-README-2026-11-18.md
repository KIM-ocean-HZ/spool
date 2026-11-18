# 产品任务书 P22 —— 换讲法：官网首屏、教程开头、README 第一段（中英两版）

> **状态：ACTIVE**（2026-11-14 写成草稿，2026-11-18 下发）。下发时照 HANDOFF 附录 H 第 6 条核过现状（§0.2 已按 11-18 重写），`DISCOVERED-20261113-1` 原文已从 HANDOFF 附录 I 搬进附录 A。
>
> **唯一交付**：官网首屏（标题和下面那段）、教程开头、README 第一段，换成「想清楚了，再问 AI」的讲法，中英两版；Ocean 点头后上线。
>
> **来历**：`DISCOVERED-20261113-1`；方向见 HANDOFF 第 352、358 条和 `docs/STRATEGY-2026-11-13.md` 第一、二节。HANDOFF §5.0 第 2 件，排在 P21 之后。
>
> **边界**：只改上面三处的字。不重拍截图，不重做宣传片，不改产品界面。

---

## 0. 下发时先做

### 0.1 先读

- `docs/EXECUTION_POLICY.md` v1.1 §4.3（说法闸门：每一批 Ocean 点头；不说任何效果数字）。
- `docs/STRATEGY-2026-11-13.md` 第一节（一句话、给谁用、不是给谁用的、「对外不自称笔记」、三样长处）和第二节（为什么不用原来的讲法）。
- HANDOFF 附录 B 红线（真实外部用户 = 0、作废的旧比例不许再用、渲染图后面跟真截图、文案大白话）。
- 记忆：`next-stage-goals-website-portfolio`（官网文案「大白话」铁律）、`write-plainly-for-ocean`、`stat-95-5-is-void`、`demo-project-two-copies`（改示例项目要两份一起改）。
- P21 的回执：新报名表的表头怎么写的，首屏要和它说同一件事。

### 0.2 现状（11-18 下发时重核；11-14 草稿写的那张表有三处不全，已并进来）

| 地方 | 现在 |
|---|---|
| 官网首屏标题 | 英文 `site/index.html` 73 行 `hero-h1`「Never explain your project twice.」。**中文页是生成的**（`site/zh/index.html` 首行写着不许手改）：中文字在 `scripts/site-zh-strings.mjs` 的 `ZH['hero-h1']`（68 行「同一个项目，不必解释第二遍。」），改完跑 `node scripts/build-site-zh.mjs`；`npx vitest run scripts/build-site-zh.test.mjs` 会重新生成再比，忘了跑就红 |
| 首屏下面那段 | `hero-sub`：英文 `site/index.html` 84 – 86 行，中文 `ZH['hero-sub']` 69 行。讲的是：复制、连按两下 ⌥、存进项目、附上想法、几周后一次打包交给任何 AI |
| `<title>`、description、分享卡片 | 英文在 `site/index.html` 6 – 31 行：`<title>`「local context capture … one paste into any AI」；`og:title`、`twitter:title`「never explain your project twice」；三处 description 讲「长期项目的背景、一键交给 AI」，并写着「anything it writes back waits for your yes」——**这句不准**，见下面「写字时要守的两条事实」第 1 条。中文的这几样在 `site-zh-strings.mjs` 的 `HEAD['index.html']`（33 – 45 行；ogTitle「项目背景，只需解释一次」）。分享卡片的图 `og-cover.png` 是一张主窗口截图，图上没有标语，不动 |
| `story.html`、`guide.html`、`privacy.html` | 中英都搜过，没有旧标语 |
| README 开头 | 7 行「思簿 — a context hub for long-running projects.」；正文第一段在 22 行（「At the moment you naturally produce a fragment of information…」）；24 – 28 行「Why it exists」（「LLMs do not remember your project…」「Spool compresses "re-explaining" into "a single paste."」） |
| 教程开头 | `guide-{en,zh}.md` 里 `## start` 那一节的第一段（英文「Spool is a small app for Mac and Windows that keeps what each of your projects needs…」；中文「替你把每个项目要用的东西放在一起……你自己写的笔记……」）；frontmatter 的 `lede` 讲的是求职这个例子，不讲 Spool 是什么，不动。源文件在仓库外 `~/Desktop/Spool/P19-guide-20261111/text/`，`scripts/build_guide.py` 也在那个文件夹里，输出直接写进仓库的 `site/guide.html`、`site/zh/guide.html` |
| 官网首屏宣传片 | 11-05 上线的中英配音版，讲的是旧卖点；这一份不动它（§4 第 2 问） |
| 报名表表头（P21，11-18 上线） | 中文「一句话解释Spool在帮你做什么: 想清楚了，再问 AI」；英文「In one line, what Spool helps you do: think it through, then ask the AI.」首屏要和它说同一件事 |

**写字时要守的两条事实**（11-18 查代码核的）：

1. **AI 写回不是都要点头。** 用户在设置里开了写入以后，`add_block` 当场存进去（`src-tauri/src/mcp.rs` 路由文字：「Your block is stored at once」）；要等用户点的是更正 / 取代的关系和所有 `propose_*`（拆分、挂文件、换新版、连文件夹、跟进行）。AI 改不了用户写的块，用户自己写的项目摘要和一句话简介它也改不了。所以对外能说「AI 能往里添，你写的不经你点头不会变」，不能说「AI 写回的都要等你点头」。
2. **批注不是「排在最前」。** 打包里 `note:` 印在它那一块下面，带 💭，表头告诉收件的 AI 这是用户自己的话、按最高信号来读（`src/lib/pack/templates.ts`）。对外能说「标明是你写的」，不能说「排在最前」。`docs/STRATEGY-2026-11-13.md` 第一节第 1 条写的「排在最前」和代码对不上，记在 HANDOFF，这一份不改方向文档。

---

## 1. 要做的

### P22-1 · 起草，给 Ocean 挑

- 首屏标题和下面那段，**先写英文**（第 358 条：英文和美区先行），再写中文；中文不是英文的翻译，按国内的说法写。
- 每样给 Ocean 两三组候选，每组写一句「它强调的是什么」。
- 都要压在三样长处上：跨所有软件的逐段批注、不绑定哪一家 AI、东西在自己手里。
- 不自称「笔记」；不说「不用再解释一遍」这类旧卖点当主句；**不出现任何效果数字**（「更准」「省多少时间」都不行）；不写「很多人在用」。

### P22-2 · 改三处

Ocean 挑定以后：

1. 官网首屏：`hero-h1`、`hero-sub`，中英两页；连同首页的 `<title>`、三处 description、`og:title` / `twitter:title`（验收要它们和首屏说同一件事；英文在 `site/index.html` 的 head，中文在 `HEAD['index.html']`），改完重新生成中文页。
2. 教程开头：`guide-{en,zh}.md` 的开头那段，重出两页（`--strict` 要过：缺图 0）。
3. README：第 7 行那句和正文第一段；「Why it exists」那一节改不改看 §4 第 3 问。

- **验收**：两页本地打开逐字核过；`build_guide.py --strict` 通过；全仓库搜不到新加的「笔记」自称和效果数字；`<title>`、`meta description` 和首屏说的是同一件事。

---

## 2. 收尾

- 大白话；少用 emoji，一屏最多一个 ⚠️；给 Ocean 的选项写「好处 / 代价」。
- 提交只带自己改的文件（不用 `git stash`，提交前看 `git diff --stat`）；提交说明不加任何署名、不写执行用的工具名；每次提交后跑 `CLAUDE.md` §5 那条自查。
- 做完按 HANDOFF 附录 H 第 4 条：回执、首屏 COMPLETE、移进 archive、HANDOFF §2 和 §5.0 跟着改。

## 3. 不做

- 不重拍截图、不改截图里的字。
- 不重做、不剪宣传片。
- 不改官网功能说明、隐私说明、教程正文（第 5 章是 P26 的事）。
- 不改产品界面里的字。
- 不写商店页面（还没有商店）。

## 4. 开工前要 Ocean 定的

1. **首屏用哪一组**（P22-1 交出来以后挑）。
2. **首屏宣传片讲的还是旧卖点，怎么办**：
   - 甲（推荐）：先留着，等以后有新片再换。好处：这一份不多出工作量。代价：首屏的字和片子说的不完全一样。
   - 乙：先把片子撤下，只留封面图或什么都不放。好处：首屏只说一件事。代价：首屏少了「看一眼就懂」的东西。
3. **README「Why it exists」那一节改不改**：
   - 改：好处是 README 前后一致。代价：比清单多一节，要你多看一段。
   - 不改：好处是只动清单上的第一段。代价：第一段讲新方向，下一节还在讲旧卖点。

## 5. 什么时候停下来问

- 凡是碰到下面这些，先问 Ocean，不直接做：改产品红线、推送、发版、换装、花钱、**对外发布内容**（这一份上线就是一批推广，按方针 §4.3 要 Ocean 点头）、往 Spool 正式库里写。
- 推送会重新部署官网：推之前问。
- 想改清单以外的页面或段落：记 HANDOFF，问。

## 6. 验收单（给 Ocean）

1. 打开官网英文首页，读标题和下面那段：像不像「想清楚了，再问 AI」。
2. 换到中文首页，同样读一遍。
3. 打开教程，读开头那段。
4. 打开 GitHub 上的 README，读第一段。
5. 四处都没有「笔记」自称，没有任何数字。

## 7. 回执（执行窗填）

- 改了什么（commit）：
- 怎么核的：
- 还差什么：
- 新发现记在哪：

## 附录 A · 搬来的原文（2026-11-18 下发时从 HANDOFF 附录 I 搬走，那里只留「已下发到 P22」）

#### DISCOVERED-20261113-1 · 对外的讲法换成「想清楚了，再问 AI」

- 路线：P / MKT
- 类型：战略候选
- 来源：Ocean 11-13 定的方向（第 352 条）；规划 `04` 第六节
- 证据：官网主标语「Never explain your project twice」对应的两个卖点（不用再解释、打包粘贴）已经被各家自带的记忆追平（规划 `03`；各家官方说明的链接在 `docs/STRATEGY-2026-11-13.md` 第二节）；开发者本人库里 66% 的捕捉带他自己的批注（一个人的样本，规划 `04` 6.2）
- 影响：官网首屏、教程开头、README 第一段、以后的商店页面
- 与当前任务关系：是重构问卷（P21）的前提：问卷要按新讲法招人
- 依赖：`POLICY-PROPOSAL-20261113-1`（11-14 已进方针 v1.1）
- 建议：需要用户决定
- 验收标准：中英两版上线；不出现「笔记」这个自称；不出现任何效果数字
- 严重度：P1
- 建议位置：重构问卷之前或同一窗
- 状态：approved（第 352、361 条；排在 P21 之后）· 11-18 下发成 P22，active

## 附录 B · P22-1 首屏候选（11-18 写，交 Ocean 挑）

三组的标题都是报名表表头那一句（中文「想清楚了，再问 AI」，英文「think it through, then ask the AI」），差别在下面那段压在哪一样长处上。都没有「笔记」，没有任何数字，没有「很多人在用」。写的每件事都核过（§0.2 两条事实）。`<title>`、description、教程开头、README 第一段等 Ocean 挑定以后照选中的那组写，推送前一起给他看。

### 甲 · 讲怎么用：先攒、写一句、想清楚了再交

- 它强调的是：第一次来的人读完就知道手上做哪几个动作，而且和报名表表头几乎是同一段话。
- 好处：从首屏点「报名」过去的人，听到的是同一套说法。
- 代价：「哪家 AI 都行」「东西在自己电脑上」没进这一段，只靠下面那排小标签（免费、离线）和页面后面几节；担心隐私的人在首屏找不到答案。

英文：

> **Think it through.<br>Then ask the AI.**
>
> For work that takes weeks — an application, a dissertation, a decision you keep weighing up. When you find something worth keeping, copy it and tap ⌥ twice (Ctrl on Windows), then write a line on what you make of it. It goes into that project, along with where it came from. Once you've thought it through, hand it all to the AI you use, with your own words marked as yours.

中文：

> **想清楚了，<br>再问 AI。**
>
> 一份申请、一篇论文、一个要反复掂量的决定，这种要做上几周的事，先把材料和自己的想法攒起来。看到有用的，复制，连按两下 ⌥（Windows 上是 Ctrl），写一句你怎么看，它就连同出处存进这个项目。等你想清楚了，再把这些连同你写的话，一起交给你用的 AI。

### 乙 · 讲逐段批注：在哪个软件里都能一段一段写看法

- 它强调的是：第一样长处，也是各家 AI 自带的记忆做不到的那个动作。
- 好处：最能说清 Spool 和「AI 自己记得你」不是一回事。
- 代价：没说给谁用、什么样的事（申请、论文都没出现），第一次来的人要自己想「这跟我有什么关系」；「一段一段写看法」没见过的人有点抽象，要靠下面的视频，而视频讲的还是旧卖点（§4 第 2 问）。

英文：

> **Think it through.<br>Then ask the AI.**
>
> Comment on anything, in any app, one passage at a time. Copy a paragraph from a web page, a PDF or an email, tap ⌥ twice (Ctrl on Windows), and write what you make of it — or what you want the AI to do with it. When you hand the project to an AI, every line you wrote goes with it, marked as yours.

中文：

> **想清楚了，<br>再问 AI。**
>
> 在任何软件里，都能一段一段写下你的看法。网页、PDF、邮件里的一段话，复制，连按两下 ⌥（Windows 上是 Ctrl），写一句你的理解，或者你想让 AI 怎么处理它。把项目交给 AI 的时候，你写的每一句都跟着过去，标明是你写的。

### 丙 · 讲东西在自己手里：存在自己电脑上，哪家 AI 都行

- 它强调的是：第二、三样长处——不绑定哪一家 AI、东西在自己手里、AI 改不了你写的。
- 好处：对已经天天用 AI、怕被一家绑住或者怕隐私出问题的人最有说服力。
- 代价：离「想清楚了」最远，读起来更像在讲安全；复制、连按两下这个动作没出现，第一次来的人不知道具体怎么用。英文标题多一个 any，和报名表差一个词。

英文：

> **Think it through.<br>Then ask any AI.**
>
> Collect what you find for a long piece of work and write down what you make of each part — on your own computer, with no account. When you're ready, paste it into any AI, or let the AI app you already use read it directly. If you let it, the AI can add to your project, but nothing you wrote changes unless you say yes.

中文：

> **想清楚了，<br>再问 AI。**
>
> 一件要做上几周的事，找到的材料和你对每一段的想法，都存在你自己的电脑上，不用注册账号。准备好了，粘贴给哪一家 AI 都行，也可以让你平时用的 AI 直接来读。你同意的话，AI 可以往里添东西；你写的，不经你点头，一个字也不会变。

**推荐甲**：首屏和报名表说同一段话，读的人马上知道怎么用；「东西在自己手里」下面那排小标签和后面几节已经在讲。
