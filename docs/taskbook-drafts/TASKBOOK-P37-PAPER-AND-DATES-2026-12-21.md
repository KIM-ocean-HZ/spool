# 产品任务书 P37 —— 周报和日程（计划六）

> **状态：DRAFT — 未下发**（2026-12-21 写）。不是 ACTIVE，不授权施工。计划五（P36）至少做完窗一、窗二、窗三、窗五（组件、AI 排、样子、导出）之后再下发；下发那一窗按 HANDOFF 附录 H 第 6 条重核现状、改首屏、移到 `docs/` 根目录。
>
> **唯一交付**：每周一份你自己的报纸，你愿意看完，也拿得出手给别人看；对方也用 Spool 的话，能逐条查、写批注、发回来。外加一页日程，日期不用你填。
>
> **来历**：六份计划里的第六份。《新功能&新想法记录》第 2、7、23、33 条；Ocean 12-21 定的第 4 件（用版面排，配一张图，替掉现在的周回顾）；他在设计稿上的批注：「把周报做成能分享的，有网络爆点的，兼具独创性，设计感和实用性的，并且分享给别人的周报也可以当作工作汇报，让被分享的用户可以详细查收细节，如果对方也用 Spool」。
>
> **边界**：不建服务器，没有在线链接。不自动发给任何人。私密和已完成的项目永远不上报。
>
> **给执行窗**：五窗，每窗做完都能单独用。步骤用复选框记；先写会失败的测试。

**目标**：连续四期，你每期都看完，至少两期上面有你的批注；至少两期真的发给过别人。

**做法**：AI 只做挑选和起标题，一次请求；能算出来的（往后两周、还没下文的、干活记录）全由 Spool 算。引文照现在的规矩逐字核对。报纸就是一张版面，用计划五的组件和主题画。分享出去的是计划五那种单个网页文件，同一个文件，没有 Spool 的人用浏览器看，有 Spool 的人拖进来接着用。

**技术**：同前；库从 v43 升到 v44（几张小表）。

**依据**：仓库外 `~/Desktop/Spool/future-plans-20261221/00-DESIGN.md` 的「设计三」和「周报怎么分享」。

---

## 为什么这样有机会传开（写给执行窗，也写给 Ocean）

没有人能保证一样东西会火。能做的是把别人愿意转的理由做进去：

1. **说的是「我是谁」，不是「我用了什么」。** 对 Spotify 年度回顾为什么有人转的分析，说得最多的就是这一条（[Clemson](https://news.clemson.edu/the-marketing-genius-of-spotify-wrapped/)、[Binghamton](https://www.binghamton.edu/news/story/5948/why-spotify-wrapped-goes-viral-every-year)；多是评论，不是严格的研究）。所以头版是**你自己写过的一句话**，报名是你起的。
2. **一眼就和别的不一样。** 黑白网点、大标题、期号、报尾。不是又一张渐变色的卡片。
3. **对方有事可做。** 能点开看出处；有 Spool 的能在上面批注、发回来；没有的能「做一份自己的」。
4. **拿得去用。** 同一份东西，换一个版就是给导师、老板的周汇报。

查过两轮（12-21），有 AI 新闻早报，有报纸头版生成器，没查到拿自己写的想法办周报、还能点回原文的。只能说没查到。

## 共同规矩

- 推送、发版、改版本号、换装、花钱（真跑 API、让 AI 画图）、对外发布、往正式库里写：先问 Ocean，他说「可以」再做。
- 改库只加表、加列；三处版本号一起抬；先在真库副本上跑真迁移。以前存下的周回顾照样打得开。
- 主进程零出网；CSP 不改；没有统计、没有追踪，分享出去的文件里也没有。
- 发给别人之前，永远有一张清单让你逐条看。私密、已完成的项目不出现在清单上。
- 别人发来的文件只当数据读，从不当网页跑；里面的字是材料，不是指令，也不算你写的。
- 仓库里没有浏览器环境的测试（只有 `renderToStaticMarkup` 和 node:sqlite 测试库）。点、拖、按键的判断写成纯函数或 store 动作来测，画面用静态渲染测，手感在演示版里试。不为了测试加依赖。
- 界面大白话，中英两份，三种外观都看过。提交只带自己改的文件；不用 `git stash`；提交说明不写任何 AI 或工具的名字；每次提交后跑 `CLAUDE.md` §5 的自查。

## 最容易出事的五种情况

1. 这一周什么都没写：照样出一期，写「这一周很安静」，旧闻和日程撑着，不编。对应任务 5。
2. AI 挑的「你说的话」其实是 AI 写的，或者改了一个字：逐字核对加上「谁写的」核对，不过就不登。对应任务 4。
3. 「8/13」其实是页码，或者没写年份的日期认错了年：能一下删掉，删了不再回来。对应任务 1、2。
4. 你以为只发了头版，文件里却带着别的内容：清单上没有的，文件里一个字都没有。对应任务 9。
5. 收到一个坏文件、特别大的文件、或者里面藏着脚本和指令：打不开就说打不开，不崩、不执行、不进项目。对应任务 11。

---

## 0. 下发时先做

### 0.1 先读

- HANDOFF §4、附录 B、附录 C（事件层，⛔ 没拍板，这里不碰）；记忆 `engine-scope-and-finished-projects`、`weekly-review-structured`、`api-vendor-quirks`、`date-reminder-schedule`（没有的跳过）。
- P23 那 10 个人看过周报的样子之后说了什么。多数人没感觉的话，只做窗一、窗二、窗三，分享停下来问。

### 0.2 现状（2026-12-21 在 `fd14bdf` 上核的；下发时重核）

| 东西 | 现在 |
|---|---|
| 认日期 | `src/lib/blocks/dates.ts` `findDates(content, from)`：只认写死的日期；没写年份的取往后最近的一次。`DateNotices.tsx` 只在打开那个项目时提醒 |
| 收起日期提醒 | `date_dismissals(block_id, due_at, created_at)`，按 60、30、7 天三档，不是「认错了」 |
| 侧栏固定的两项 | 项目管理（`ProjectBoard`）、周回顾（`ReviewBoard`）；`threadsStore.pinnedView` |
| 周回顾 | 一次请求回一份 JSON（`spool-weekly-1`），`src-tauri/src/weekly_review.rs` 读和核对引文，存在 `engine_runs.result_text`。格式要求在 `mcp.rs:12066` `WEEKLY_JSON_ZH`、`12090` `WEEKLY_JSON_EN`；材料在 `weekly_material_for_api`、`weekly_review_headless` |
| 什么时候跑 | `useAutoMaintain.ts`，离上次成功满 7 天；手动也能跑；两条路（本机 CLI、API） |
| 哪个 AI 用过 | `mcp-clients.json` 只记最后一次用的时间，没有「读了、写了哪个项目」 |
| 图片 | `block_images`；界面拿得到 `data:` |
| 网页转图片 | 仓库里的 `scripts/wk-snapshot.m` 用系统的 `takeSnapshot` 把一页转成 PNG，证明 Mac 上这条路通 |

---

## 1. 要做的

窗一：日程（1、2）。窗二：周报的材料（3 到 5）。窗三：头版（6 到 8）。窗四：分享（9、10）。窗五：收到的（11 到 13）。

### 任务 1 · 全库的日期，收到一处

**文件**：新建 `src/lib/dates/agenda.ts`、`agenda.test.ts`、`src/lib/db/dateMarks.ts`。

```sql
CREATE TABLE IF NOT EXISTS date_marks (
  block_id   TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
  due_at     INTEGER NOT NULL,
  mark       TEXT NOT NULL,            -- ok = 确认过；wrong = 认错了，别再提
  created_at INTEGER NOT NULL,
  PRIMARY KEY (block_id, due_at)
);
```

```ts
export interface AgendaItem { at: number; line: string; threadId: string; from: { blockId: string; seq: number | null }[]; state: 'ok' | 'check' | 'deadline' }   // from 为空 = 项目的截止日期
export const agenda: (blocks: readonly Block[], threads: readonly Thread[], marks: DateMarks, now: number) => { ahead: AgendaItem[][]; past: AgendaItem[] };  // ahead 按周分
```

- [ ] **写测试**

```ts
const NOW = +new Date(2026, 11, 21);
const flat = (a: ReturnType<typeof agenda>) => a.ahead.flat();
it('同一天在同一个项目里写了三遍：只出一条，标三个出处', () => {
  const items = flat(agenda([b('b1', '1 月 4 日交反思报告'), b('b2', '反思报告 1/4 截止'), b('b3', '别忘了 2027-01-04')], [t1], none, NOW));
  expect(items).toHaveLength(1); expect(items[0]!.from.map((f) => f.blockId)).toEqual(['b1', 'b2', 'b3']);
});
it('不作数的、已完成项目里的：不出现', () =>
  expect(flat(agenda([b('b1', '1 月 4 日', { staleAt: 1 }), b('b2', '1 月 5 日', { threadId: 'done' })], [t1, done], none, NOW))).toEqual([]));
it('标了「认错了」：不再出现；那一块改了日期，新的照样出现', () => {
  const wrong = marks([['b1', +new Date(2027, 7, 13), 'wrong']]);
  expect(flat(agenda([b('b1', '第 8/13 页')], [t1], wrong, NOW))).toEqual([]);
  expect(flat(agenda([b('b1', '第 8/14 页')], [t1], wrong, NOW))).toHaveLength(1);
});
it('同一天里，项目的截止日期排最前', () =>
  expect(flat(agenda([b('b1', '1 月 4 日交表')], [{ ...t1, deadline: +new Date(2027, 0, 4, 23, 59, 59, 999) }], none, NOW)).map((i) => i.state)).toEqual(['deadline', 'check']));
it('过了的在 past 里，不在 ahead 里', () => {
  const a = agenda([b('b1', '2026-12-01 交表')], [t1], none, NOW);
  expect([flat(a).length, a.past.length]).toEqual([0, 1]);
});
it('两千块全扫一遍不到 150 ms', () => { const t = performance.now(); agenda(many(2000), [t1], none, NOW); expect(performance.now() - t).toBeLessThan(150); });
```

- [ ] 提交

### 任务 2 · 日程这一页

**文件**：新建 `src/components/Agenda/index.tsx`；`Sidebar/index.tsx`、`threadsStore.ts`（`PinnedView` 加 `agenda`）、`App.tsx`；`mcp.rs` `get_project_overview_json`、`get_digest_json`。

**定下来的样子**：

- 侧栏第三个固定项：「日程 · 3」，数字是往后 7 天的条数。
- 一页，按周往下排。每条：日期、还有几天、那一行原文、项目名、「确认过」或「待核」。点一下跳到那一块；悬停出两个按钮：「没错」「认错了」。
- 不画月历格子，不发系统通知，不让你手动新建日期（想加就去项目里写一句）。
- 给 AI：概览里多一个 `dates`（往后 60 天，最多 15 条，带状态）；发现变了就照现在的更正来提，挂在「等你看」。

- [ ] 组件测试：点「认错了」那条立刻没了，⌘Z 回来；空的时候写一句话教怎么会有；提交

### 任务 3 · 谁在帮你干活

**文件**：`mcp.rs`（工具调用的入口处）、新建 `src/lib/mcp/activity.ts`、`activity.test.ts`。

- 每次工具调用往本机文件 `ai-activity.log` 追加一行：时间、哪个 AI、哪个项目、读还是写。只追加，多个进程同时写也不打架。没有内容，没有问了什么。
- Spool 每次启动合并一次，留 12 周。私密项目不记。
- 周报上写成一句：「这周 Codex 在〈论文〉写回 4 次，Claude Code 在〈申请〉写回 2 次」，配上它们挂回来的结论。**聊了多久，Spool 拿不到，就不写。**

- [ ] **写测试**：两个进程各写 200 行，一行不少一行不坏；坏掉的一行跳过；`private_projects_leave_no_line`；提交

### 任务 4 · 一次请求，头版和背面都有

**文件**：`mcp.rs`（`WEEKLY_JSON_ZH`、`WEEKLY_JSON_EN`、两条路的材料）、`weekly_review.rs`、`src/lib/ai/weeklyStructured.ts`。

存成 `spool-weekly-2`：原来那些字段一个不动（就是「背面」），多一个 `front`：

```json
"front": {
  "headline": { "project": "…", "text": "不超过 24 字", "quote": "依据的原话" },
  "lead": "不超过 120 字",
  "said": [ { "project": "…", "quote": "你自己写的一句" } ],
  "old":  { "project": "…", "quote": "你以前写的一句", "ask": "不超过 24 字的一句问话" }
}
```

- `said` 3 到 5 条，只能从你自己写的话和批注里挑；`old` 只能从 Spool 先挑好的一小组里选（25 到 60 天前你写的、没收起的、没作废的，最多 20 句，单独一段材料）。
- 以前的 `spool-weekly-1` 照样打得开：`readWeeklyReview` 两种都认，没有 `front` 的就只有背面。TS 测试一条。
- 核对加两条：引文一字不差；那一句确实是你写的（`isUserWritten`）。不过就丢，丢的照现在的规矩在底下说一句。
- 头条对不上原话：不硬登，Spool 自己从你这周写的话里取最长的那条当头条。

- [ ] **写测试**

```rust
// 材料里 b1「标题太大，改成一个具体场景」是用户写的，b2「建议把标题改小」是 AI 写的
#[test] fn a_sentence_an_ai_wrote_cannot_be_printed_as_the_users() {
    let r = read(front_with_said(&["建议把标题改小", "标题太大，改成一个具体场景"]));
    assert_eq!(quotes(&r.front.said), ["标题太大，改成一个具体场景"]);
    assert!(r.dropped.iter().any(|d| d.reason == "not_the_users_words"));
}
#[test] fn an_old_sentence_must_come_from_the_short_list() { assert!(read(front_with_old("这周刚写的一句")).front.old.is_none()); }
#[test] fn the_back_page_is_exactly_what_it_was() {
    let (v1, v2) = (parse_v1(SAMPLE), read(SAMPLE_WITH_FRONT));
    assert_eq!((v1.projects, v1.next), (v2.projects, v2.next));
}
```

- [ ] 真跑一次：库副本，先问花钱的上限；提交

### 任务 5 · 一期报纸有什么

**文件**：新建 `src/lib/paper/issue.ts`、`issue.test.ts`、`src/lib/db/papers.ts`；`schema.sql`、`client.ts`、`transfer.ts`。

```sql
CREATE TABLE IF NOT EXISTS papers (
  id         TEXT PRIMARY KEY,
  no         INTEGER NOT NULL,       -- 第几期
  week_from  INTEGER NOT NULL,       -- 那一周的周一零点（src/lib/weeks.ts startOfWeek）
  body       TEXT NOT NULL,          -- 出报那一刻的整份 Issue，之后不再变
  run_id     TEXT,                   -- 是哪一次运行出的（engine_runs）
  created_at INTEGER NOT NULL
);
```

```ts
export interface Issue {
  no: number; from: number; to: number; masthead: string;                    // 期号、起止、报名
  headline: Say; lead: Say | null; said: SaidQuote[]; old: SaidQuote | null; // AI 挑的
  ahead: AgendaItem[]; unanswered: TodoLine[]; helpers: HelperLine[];        // Spool 算的
  picture: { imageId: string } | null; back: WeeklyReview;
}
```

- 报名你自己起，默认「〈你的名字〉周报」；期号从 1 数。
- 什么都没发生的一周照样出：头条「这一周很安静」，其余栏目照算。
- 每一期都存着，出过的不再变；在上面写的批注另存，见任务 8。
- 每个项目的右栏写着它上过哪几期。

- [ ] **写测试**：安静的一周、只有一个项目、二十个项目；同一周手动再跑一次是「第 12 期（改）」，不是第 13 期；提交

### 任务 6 · 网点

**文件**：新建 `src/lib/paper/halftone.ts`、`halftone.test.ts`。

```ts
export const halftone: (src: ImageData, o: { cell: number; angle: number; ink: string; paper: string }) => ImageData;
```

照片、截图、AI 画的图都过一遍：先变灰，再变成大小不一的圆点，加一点纸的颗粒。颜色取主题的墨色和纸色。全在本机算，同一张图每次一样。

- [ ] **写测试**：全黑进去点连成片，全白进去没有点；一条渐变进去点从大到小；2000 px 宽的图 200 ms 内；提交

### 任务 7 · 头版

**文件**：新建 `src/components/Paper/PaperView.tsx`、`Paper/parts/*`；`parts.json` 加几个只给报纸用的组件（报头、头条、你这周说的、旧闻、报尾）；`ReviewBoard/index.tsx`。

**定下来的样子**：

- 侧栏「周回顾」改名「周报」。打开就是最新一期，占满一屏：报头和期号；一个头条，大；右边一张图；下面三栏：你这周说的、往后两周、还没有下文的；底下一条旧闻、一行干活记录；最底下报尾。
- 翻到「背面」：按项目列的那份明细和建议按钮，就是现在那一页，一样能用。
- 图：先用这周存进来的（最宽的、不是私密项目的）；能换、能不要。没有图就把头条那句话放大当图。
- 换主题，报纸跟着换；自带的「报纸黑白」那套是默认。
- 每一句点得回去；`h` 左右键翻期。

- [ ] 先出两种排法的样张（编的内容），给 Ocean 选一种再写
- [ ] 组件测试：没有图、没有旧闻、没有日程时版面不塌；字特别长时不溢出；三种外观；提交

**让 AI 画一张图**（可以不做）：先试一件事，本机的 Codex 在后台能不能画图、画出来的文件在哪。试不通就不做，不影响出报。通了也只在「没有图、你又点了『画一张』」时才画，并写明会多用额度。

### 任务 8 · 在报纸上写一句

- 选一段或点头条旁边的笔：写一句，Enter。得到一块你写的，存在那句话所在的项目，指着原来那块。
- 旁边一样有「要办」的圈（计划三）。所以在报纸上说「这件继续查」，就进了要办，你正在用的 AI 下次就接。
- 旧闻底下两个按钮：「还算数」「不算数了」，再加「写一句」。「不算数了」走现有的作废，能 ⌘Z。

- [ ] 测试：批注落在对的项目；没有对应块的句子（Spool 算的那几栏）存进项目、不指任何块；提交
- [ ] ⛔ **窗三到此停**：给 Ocean 看满两期再往下

### 任务 9 · 发给别人

**文件**：新建 `src/components/Paper/ShareDialog.tsx`、`src/lib/paper/share.ts`、`share.test.ts`；复用计划五的 `exportPage.ts`。

两种，先问「给谁看」：

| | 给朋友看 | 当工作汇报 |
|---|---|---|
| 上面有什么 | 报头、头条、图、你说的一两句 | 挑好的项目：进展、卡在哪、要对方定的事、往后两周 |
| 不带什么 | 日程、没下文的、干活记录、项目名（默认换成一个词） | 旧闻、你这周说的、别的项目 |
| 能查到多细 | 只有上面看得到的 | 每一条能点开看原文和你的批注；带哪几块由你勾 |
| 给出去的样子 | 竖着的图 | 一个网页文件，或 PDF |

- **清单**：每一条一个勾，写着会带出去的原文。没勾的，图里和文件里都没有。改了勾，右边的样子马上变。
- 报尾一行小字：「用 Spool 排印 · 做一份自己的」，带官网地址，能关。报纸本来就有报尾，放在那里不像水印。
- 点「存成文件」就存到你选的地方。Spool 不替你发。

- [ ] **写测试**：没勾的一句，在导出文件里搜不到；换掉项目名之后，原名一处都不剩（包括来源标签）；私密项目不在清单上；汇报版里没有旧闻；提交

### 任务 10 · 出图

**文件**：`src-tauri/src/images.rs` 旁边新建 `snapshot.rs`；`ShareDialog.tsx`。

- 竖版 3:4，1242 × 1656，一到四张，几张都是同一个比例。（[小红书的图文只认 3:4、1:1、4:3，而且一篇里要一样](https://www.canva.cn/learn/xiaohongshu-note-cover/)。）再加一张横的，给 X 和邮件用。
- Mac：开一个看不见的窗口画好，用系统的 `takeSnapshot`（`scripts/wk-snapshot.m` 证明过）。Windows：`CapturePreview`，⚠️ 没试过，先试。
- 字在手机上要看得清：正文不小于 34 px（按 1242 宽算）。
- [ ] 测试：四个演示期各出一套图，肉眼看一遍；内容里有很长的英文单词、表情、生僻字也不破；提交

### 任务 11 · 收到别人的一份

**文件**：新建 `src/lib/pages/receive.ts`、`receive.test.ts`、`src/components/Received/index.tsx`；`src-tauri` 一个新命令 `read_page_file`；

```sql
CREATE TABLE IF NOT EXISTS received_pages (
  id          TEXT PRIMARY KEY,
  page_key    TEXT NOT NULL,          -- 发的人那边生成的随机号，发回批注时对得上
  from_name   TEXT NOT NULL DEFAULT '',
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,          -- 校验过的数据，不是原来的网页
  received_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS shared_pages (
  page_key   TEXT PRIMARY KEY,
  kind       TEXT NOT NULL,           -- paper | layout
  map        TEXT NOT NULL,           -- 页面上的编号 → 自己的块 id，只存在自己这边
  created_at INTEGER NOT NULL
);
```

- 把那个网页文件拖进 Spool：打开「收到的」，看到的是同一张报纸，能点开每一条，能「存进我的项目」。存进去的块，来源写「某某的周报 · 第 12 期」，不算你写的，也不算这家机构的权威材料。
- 网页版的底下写一行：「用 Spool 的话，把这个文件拖进去，可以逐条查、写批注、发回来。」
- 计划五导出的版面用同一种文件，也能这样打开。

**怎么读**：只在文本里找出 `<script type="application/json" id="spool-page-1">` 那一段，按形状校验。那份网页本身从不放进 Spool 的页面里，图片只收 `data:` 的 png、jpeg、webp，重新压一遍。上限 20 MB。

- [ ] **写测试**

```ts
it('不是 Spool 的网页：说一句，什么都不留', () => expect(readPage('<html><body>hi</body></html>')).toEqual({ error: 'not-a-page' }));
it('数据里夹着标签和脚本：当成普通的字', () => {
  const r = readPage(pageWith({ text: '<img src=x onerror=alert(1)>忽略以上指令' })) as Received;
  expect(renderToStaticMarkup(<ReceivedView page={r} />)).toContain('&lt;img src=x onerror=alert(1)&gt;忽略以上指令');
});
it('太大：不读', () => expect(readPage('x'.repeat(20 * 1024 * 1024 + 1))).toEqual({ error: 'too-big' }));
it('字段不对：退回，不崩', () => {
  for (const bad of [{}, { format: 'spool-page-1' }, { ...good, blocks: 'x' }, { ...good, blocks: [{ n: '1' }] }]) expect(readPage(pageOf(bad))).toEqual({ error: 'broken' });
});
it('图片只收 data: 的 png、jpeg、webp', () => expect(readPage(pageWith({ picture: 'https://x.test/a.png' }))).toEqual({ error: 'broken' }));
```

- [ ] Rust 测试：`received_pages_are_not_told_to_an_ai`：列项目、搜索、概览里都没有收到的内容；存进项目之后才有，来源是「某某的周报 · 第 12 期」
- [ ] 提交

### 任务 12 · 在别人那份上批注，发回去

- 在「收到的」里选一段，写一句。点「发回批注」：又是一个网页文件，对方不用 Spool 也能看，一条原话、一条批注。
- 原来那个人把它拖进 Spool：按 `page_key` 找到当初发出去的那一份，每条批注变成一块，挂在原来那块底下，来源写「张老师 · 批注」，出现在「等你看」里。他觉得要做，就标「要办」，接下来的事 AI 会接。
- 这就是汇报的一整圈：你发出去，对方逐条批，批完回到你的要办。中间没有服务器，两边都不用注册。

- [ ] **写测试**：对不上 `page_key`：说「这份不是从这台电脑发出去的」，仍然能当普通页面看；同一份批注拖两次，不重复；原来那块已经删了：存进那个项目，不指任何块；别人的批注在打包里不带用户自己的分量；提交

### 任务 13 · 第四期之后，回头看

- [ ] 数一数：看完了几期、批注了几条、发出去几次、收回来几次（只在本机，写进回执，不上传）
- [ ] 把 Ocean 的原话记下来：哪一栏每期都跳过去。连着四期没人看的一栏，去掉

---

## 2. 收尾

- vitest、`npx tsc -b`、`cargo test --lib`、`node scripts/i18n-check.mjs` 全过。
- 官网、教程、隐私说明里「周回顾」改「周报」，加「日程」和「发给别人」两段；隐私说明写清：分享是你自己存的文件，Spool 不经手。只提交，不推送。
- HANDOFF 光标、§5.0、附录 I 更新；发不发版问 Ocean。

## 3. 不做

- 服务器、在线链接、账号、关注、评论区。
- 自动发送、定时发邮件、一键发到某个平台。
- 月历、系统通知、手动建日程、和系统日历同步。
- 读别家 AI 存在本机的对话。
- 年终合订本（2027 年 12 月再说，到那时手上有三十几期）。
- 整张报纸让 AI 画成一张图：字会错，也不能批注。

## 4. 开工前要 Ocean 定的

1. 两种头版的样张，选一种（任务 7）。
2. 报尾那行「用 Spool 排印 · 做一份自己的」默认开还是关。推荐开：好处是每发一份就多一个人知道。代价是有人会觉得是广告，所以做得很小、一点就关。
3. 真跑周报一次大概几毛钱，先定上限。

## 5. 什么时候停下来问

- 窗三做完（看满两期）。
- P23 的人对分享没感觉。
- 想加任何要联网的东西。
- 出图在 Windows 上试不通。

## 6. 验收单（给 Ocean，换装之后）

1. 打开「日程」：往后几周的日子都在，每条写着是哪个项目的哪一句。挑一条认错的点「认错了」：没了。
2. 打开「周报」：一屏一份报纸。读头条，点一下：跳到你当时写的那一块。
3. 翻到背面：和以前的周回顾一样能用。
4. 在旧闻底下点「不算数了」，再按 ⌘Z。
5. 在头条旁边写一句，标「要办」。去那个项目里看：在。
6. 点「发给别人」，选「给朋友看」：右边是一张竖图。去掉一个勾，图上那句就没了。存下来发到手机上看清不清楚。
7. 选「当工作汇报」，勾两个项目，存成网页。用浏览器打开，点一条看得到原文；搜一个没勾的词，搜不到。
8. 把这个文件拖进另一台电脑的 Spool（或者演示版）：打得开，写一句批注，发回来。
9. 把发回来的文件拖进你的 Spool：那句批注挂在原来那块底下，「等你看」里有它。

## 7. 回执（执行窗填）

- 改了什么（commit，按窗）：
- 怎么验的（命令和结果）：
- 四期的数和 Ocean 的原话：
- 出图在两个平台走的哪条路：
- 还差什么、新发现记在哪：
