# 产品任务书 P34 —— 每条想法都有下文（计划三）

> **状态：DRAFT — 未下发**（2026-12-21 写）。不是 ACTIVE，不授权施工。计划二（P33）做完再下发；下发那一窗按 HANDOFF 附录 H 第 6 条重核现状、改首屏、移到 `docs/` 根目录。
>
> **唯一交付**：在捕捉弹窗里给一句话标上「要办」，AI 接，结论一行挂在那句话底下，你看完收起。时间线从此越用越短。
>
> **来历**：六份计划里的第三份，也是整个设计的骨架。并进来的：P29「问一次」草稿、HANDOFF §5.0 第 12 件（问答页）和第 13 件的一半、`DISCOVERED-20261113-4`、`DISCOVERED-20261117-1`、`DISCOVERED-20261110-10`，《新功能&新想法记录》第 1、8、14、19、20、21、22、30 条。
>
> **边界**：不做优先级、负责人、看板、进度百分比。不做聊天窗口。AI 没有任何办法替你收起一条想法。
>
> **给执行窗**：四窗，每一窗做完都能单独用、单独停。步骤用复选框记；先写会失败的测试。

**目标**：标了要办的事，两周里八成以上有下文，而且你不用去找 AI 回的是哪一条。

**做法**：不新造一套任务表。现有的 `follow_up_items` 已经有「开着 / 答了 / 一直盯着 / 答案在哪一块」，给它加上「这一行是标在哪一块上的」，要办和跟进就是同一张表。AI 的回应还是普通的块，只是多说一句「我答的是哪一条」。时间线怎么画，全部由几个纯函数算出来。

**技术**：同前；库从 v40 升到 v41（一张表、几列）。

**依据**：仓库外 `~/Desktop/Spool/future-plans-20261221/00-DESIGN.md` 的「设计一」。

---

## 共同规矩

- 推送、发版、改版本号、换装、花钱（真跑 API）、对外发布、往正式库里写：先问 Ocean，他说「可以」再做。
- 改库只加表、加列，不重建、不回填；三处版本号一起抬；先在真库副本上跑真迁移。
- 主进程零出网；CSP 不改；私密的项目 AI 读不到、也不参与这里的任何一步；已完成的项目不标要办。
- 新的 MCP 工具：有 `annotations`，连接说明里提到，明确给不给引擎（`ENGINE_EXCLUDED_TOOLS`）。连接说明仍然不超过 4,000 个字符。
- 打包的两份渲染一字不差；没有收起任何东西的项目，打包结果和现在一字不变。
- 界面大白话，中英两份，三种外观都看过。界面上没有模型编号，没有花费估算。
- 仓库里没有浏览器环境的测试（只有 `renderToStaticMarkup` 和 node:sqlite 测试库）。点、拖、按键的判断写成纯函数或 store 动作来测，画面用静态渲染测，手感在演示版里试。不为了测试加依赖。
- 提交只带自己改的文件；不用 `git stash`；提交说明不写任何 AI 或工具的名字；每次提交后跑 `CLAUDE.md` §5 的自查。

## 最容易出事的五种情况

1. 你标了要办，后来改了那句话、或者删了那一块：要办跟着改、跟着走，⌘Z 能一起回来。对应任务 1、2。
2. 两个 AI 先后答了同一条，或者答的时候你已经收起了：都留着，最新的在前；已经收起的退回去，说清楚。对应任务 5。
3. 收起的那几块里，有一块正被别的地方引用、置顶、或者搜到：引用照样能点过去，点到就自动展开。对应任务 9。
4. 打开升级后的第一眼：以前「已经答了」的几十条不能突然全冒出来说「等你看」。对应任务 1。
5. 「现在就问」跑到一半关了软件、断了网、或者回来的不是约定的格式：不留半条，不丢你的话，钱花了没有要说实话。对应任务 13。

---

## 0. 下发时先做

### 0.1 先读

- HANDOFF §4「MCP 和引擎」、附录 B；`docs/STRATEGY` 第三节（问一次，不做聊天窗口）。
- 记忆：`engine-scope-and-finished-projects`、`mcp-tool-routing-required`、`mcp-tool-annotations-required`、`spool-db-wipe-incident`、`tauri-sync-commands-freeze-ui`、`api-vendor-quirks`。
- `src/lib/blocks/feedGroups.ts` 顶上那段注释（08-19 丢过一块的教训）。

### 0.2 现状（2026-12-21 在 `fd14bdf` 上核的；下发时重核）

| 东西 | 现在 |
|---|---|
| 跟进清单 | `follow_up_items` 表（`schema.sql` 约 88 行；`src/lib/db/followUpItems.ts`）：`status` 是 `proposed / open / answered`，`standing = 1` 是一直盯着，`outcome` 一句话，`answer_block_id` 指着答案。没有「标在哪一块上」 |
| AI 关掉一条 | `mcp.rs` `close_follow_up_item_json`：立即生效，留一句话，可以重开。一直盯着的那种它关不掉 |
| AI 写回 | `mcp.rs:5986` `add_block_json`：可以带 `ref_block_id`；`ref_kind` 只认 `corrects`、`supersedes`；`gist` 是一句话说明 |
| 看项目 | `mcp.rs:8334` `get_project_overview_json`：有 `follow_up.watching`，没有「用户要办什么」 |
| 等你确认的地方 | `src/components/Review/ReviewPanel.tsx`（标题「AI 提议的内容，等你确认」）、`src/stores/proposalsStore.ts`（七种，一个角标） |
| 跟进结束后的建议卡 | 只在内存里，关了就没（`DISCOVERED-20261110-10`） |
| 时间线缩成一行 | `feedGroups.ts` `feedRows`、`CompactRows.tsx`：现在只有更正和跟进会缩；AI 普通写回是整张卡 |
| 编号圈 | `SeqBadge.tsx`：灰圈，数字是画出来的 |
| 引擎能做的事 | `src/stores/engineStore.ts:49` 五种；跟进既查「一直盯着」也查一次性的问题（`follow_up_targets_for_api`） |
| 弹窗的键 | `CaptureOverlay.tsx`：Enter 存，Shift+Enter 换行，Esc 丢掉。⌘Enter 现在和 Enter 一样，卡片上没有写 |

---

## 1. 要做的

窗一：标（1 到 4）。窗二：接（5 到 7）。窗三：短（8 到 10）。窗四：清旧的、现在就问（11 到 13）。

### 任务 1 · 库和规则（v41）

**文件**：`schema.sql`、`client.ts`、`mcp.rs:5034`、`followUpItems.ts`；新建 `src/lib/blocks/todo.ts`、`todo.test.ts`；`transfer.ts`、`projectSplit.ts`。

```sql
ALTER TABLE follow_up_items ADD COLUMN block_id     TEXT;                       -- 标在哪一块上；NULL = 不挂在块上的一行
ALTER TABLE follow_up_items ADD COLUMN waiting_look INTEGER NOT NULL DEFAULT 0; -- 1 = 有下文，等你看
ALTER TABLE follow_up_items ADD COLUMN folded_at    INTEGER;                    -- 你收起的时间
ALTER TABLE proposals       ADD COLUMN answers_item TEXT;                       -- 排队的这一块答的是哪一条
CREATE TABLE IF NOT EXISTS questions (
  id              TEXT PRIMARY KEY,
  thread_id       TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  item_id         TEXT,                          -- 挂在哪条要办上；可以没有
  client          TEXT NOT NULL DEFAULT '',
  ask             TEXT NOT NULL,
  kind            TEXT NOT NULL,                 -- one | many | text
  options         TEXT NOT NULL DEFAULT '[]',    -- [{"label","good","cost"}]，2 到 5 项；text 时为空
  recommend       INTEGER,                       -- AI 推荐第几项（从 0 数），可以没有
  created_at      INTEGER NOT NULL,
  answered_at     INTEGER,
  answer_block_id TEXT,
  dropped_at      INTEGER                        -- 你点了「不用答」
);
```

**接口**：

```ts
export type TodoState = 'open' | 'answered' | 'folded';
export const todoState: (i: Pick<FollowUpItem, 'status' | 'waitingLook' | 'foldedAt'>) => TodoState;
export const chainOf: (blockId: string, blocks: readonly Block[]) => Block[];     // 自己，加上一层层用 answers / adds 指过来的，按时间
export const markTodo: (blockId: string, kind: 'once' | 'watch' | null) => Promise<void>;   // null = 取消标记
export const foldTodo: (itemId: string, line?: string) => Promise<void>;
export const unfoldTodo: (itemId: string) => Promise<void>;
export const addToTodo: (itemId: string, text: string) => Promise<Block>;         // 再写一句：回到 open
```

`ref_kind` 多两个值：`answers`（AI 答的）、`adds`（你又写的一句）。

- [ ] **写测试**

```ts
it('升级前就「已经答了」的，不算等你看', () =>
  expect(todoState({ status: 'answered', waitingLook: false, foldedAt: null })).toBe('folded'));
it('有下文 → 等你看；收起 → 收起；再写一句 → 又开着', async () => {
  await markTodo('b1', 'once');           expect(await state('b1')).toBe('open');
  await answer('b1', 'a1');               expect(await state('b1')).toBe('answered');
  await foldTodo(await itemOf('b1'));     expect(await state('b1')).toBe('folded');
  await addToTodo(await itemOf('b1'), '还差一步'); expect(await state('b1')).toBe('open');
});
it('一串：你写、AI 答、你又写、AI 又答，都算；只是普通引用的不算', () =>
  expect(chainOf('b1', blocks).map((b) => b.id)).toEqual(['b1', 'a1', 'c1', 'a2']));
it('互相指着绕圈也不会卡死', () =>
  expect(chainOf('x', [blk('x', { refBlockId: 'y', refKind: 'adds' }), blk('y', { refBlockId: 'x', refKind: 'answers' })]).map((b) => b.id)).toEqual(['x', 'y']));
it('改了那句话，要办里读到的是新的字', async () => {      // text 现读，不抄
  await markTodo('b1', 'once'); await updateBlockContent('b1', '改过的一句');
  expect((await listFollowUpItems('t1'))[0]!.text).toBe('改过的一句');
});
it('删块带走要办，⌘Z 两样都回来', async () => {
  await markTodo('b1', 'once'); await useBlocksStore.getState().remove('b1');
  expect(await listFollowUpItems('t1')).toEqual([]);
  await useUndoStore.getState().undo();
  expect(await state('b1')).toBe('open');
});
it('取消标记：没有下文就删掉这一行；有过下文就只收起，不丢记录', async () => {
  await markTodo('b1', 'once'); await markTodo('b1', null);              expect(await listFollowUpItems('t1')).toEqual([]);
  await markTodo('b2', 'once'); await answer('b2', 'a2'); await markTodo('b2', null); expect(await state('b2')).toBe('folded');
});
it('私密项目、已完成的项目：标不上', async () => {
  await expect(markTodo('inPrivate', 'once')).rejects.toThrow(); await expect(markTodo('inDone', 'once')).rejects.toThrow();
});
```

- [ ] 迁移照现有写法；真库副本上跑一次：开着的、答了的条数前后一样，「等你看」是 0
- [ ] `cargo test --lib`（两边版本号那条）、vitest 过；提交

### 任务 2 · 在弹窗里就标完，不用打开 Spool

（Ocean 12-21 的批注：「最好在捕捉的弹窗里就可以做完这个过程，不用进入 app」。）

**文件**：`src/overlay/CaptureOverlay.tsx`、`overlayProtocol.ts`（`OverlayDbOps` 加 `markTodo`）、`useOverlayDbHost.ts`；新建 `src/components/ui/TodoRing.tsx`。

**定下来的样子**：

- 批注框左边一个小圈。点一下变成强调色，写着「要办」；旁边出现「办一次 / 一直盯着」，默认办一次。再点一下取消。
- 不碰鼠标也行：⌘Enter = 存下并且标要办。Enter 照旧只是存。
- 标的是这一块；没写批注也能标，那时 AI 看到的就是捕到的那段字。
- 长按 ⌥ 手写的那张卡一样。

- [ ] **写测试**：⌘Enter → 块在、批注在、要办在；Enter → 没有要办；中文输入法选字时 ⌘Enter 不动；存成功但标失败 → 块在，卡片说「没标上」，不当成没存
- [ ] 撤销这次捕捉（⌘Z）：要办一起没；提交

### 任务 3 · 输入框和时间线上也能标

**文件**：`Composer.tsx`、`SeqBadge.tsx`、`BlockItem.tsx`、`BlockActions.tsx`。

**编号圈的四种样子**（一眼分得出，色弱也分得出）：

| 状态 | 样子 |
|---|---|
| 普通 | 灰圈，现在的样子 |
| 要办，还没有下文 | 强调色的圈，粗一点 |
| 有下文，等你看 | 强调色实心，字是纸色 |
| 收起 | 灰圈，右下角一个小勾 |

- 点编号圈就是标和取消（现在点编号圈有别的用处的话，改用块菜单，写进回执）。
- 输入框左边一样的小圈；⌘Enter 一样。

- [ ] 组件测试：四种状态画出来各不相同，`aria-label` 说得出状态；三种外观对比度过 3:1
- [ ] 按 Enter 发出去之后圈自己复位；提交

### 任务 4 · 右栏：这个项目要办什么

**文件**：`src/components/ThreadView/FollowUpPanel.tsx`、`src/components/RightRail/index.tsx`、`src/stores/followUpStore.ts`。

- 「跟进」这一栏改名「要办」。上面是办一次的：你的话第一行、标了几天。下面是一直盯着的：上次什么时候查过、下次什么时候查（现有的开关留着）。
- 点一条跳到那一块。不挂在块上的老跟进也在这里，写法不变。
- 项目头上一小行：「要办 3 · 等你看 2」，点了跳到第一条。没有就不显示。

- [ ] 组件测试：标在块上的和不挂块的混在一起，各归各；`FollowUpPanel` 原来的测试改名后照旧过；提交

### 任务 5 · AI 读得到要办，答得到点上

**文件**：`mcp.rs`：`get_project_overview_json`、`list_threads_json`、`get_blocks_json`、`add_block_json`、`propose_blocks_json`、`close_follow_up_item_json`、`OPENERS`、`INSTRUCTION_BODY`。

**定下来的样子**：

- `get_project_overview` 第一个字段就是 `todo`：`[{ item_id, n, says, kind: "once"|"watch", since, state, last_line, question }]`。`n` 是块的编号，不挂块的是 `null`。最多 20 条，多的写「还有 n 条」。收起的不出现。
- `list_threads` 每行多一个 `todo_open`。
- `add_block` 多一个参数 `answers`（填 `item_id`）。填了它：`gist` 必填，80 字以内，写结论；`ref_block_id`、`ref_kind` 由 Spool 自己填好。存下之后那一条变成「等你看」。
- 正文超过 800 字：照样存，回执里说一句「太长了，细节放进附件更好」（Ocean 11-18 定的是软提醒，不截断）。
- 已经收起的条目：退回，说「用户已经收起了，要再提就写成新的一块」。
- 一直盯着的那种，对话里的 AI 答了也只算挂上一条下文，不关掉它。
- `close_follow_up_item` 只留给不挂块的老跟进；关掉之后也进「等你看」，不再直接消失。

- [ ] **写测试**

```rust
// lib()：一个项目，b1「帮我查要不要公证」标了要办（条目 i1）；answer(item, gist, content) 走 add_block 的 answers
#[test] fn the_overview_opens_with_what_the_user_wants_done() {
    let raw = get_project_overview_json(&c, "t1", NOW).unwrap();
    assert!(raw.find("\"todo\"").unwrap() < raw.find("\"summary\"").unwrap());
    let v: Value = serde_json::from_str(&raw).unwrap();
    assert_eq!((v["todo"][0]["says"].as_str(), v["todo"][0]["state"].as_str(), v["todo"][0]["n"].as_i64()), (Some("帮我查要不要公证"), Some("open"), Some(1)));
}
#[test] fn an_answer_lands_under_its_line_and_waits_for_the_user() {
    let id = answer("i1", "要公证，三周内办得完", "依据……").unwrap();
    assert_eq!(row(&c, "SELECT waiting_look, answer_block_id, outcome FROM follow_up_items WHERE id='i1'"), (1, id.clone(), "要公证，三周内办得完".into()));
    assert_eq!(row2(&c, &format!("SELECT ref_kind, ref_block_id FROM blocks WHERE id='{id}'")), ("answers".into(), "b1".into()));
}
#[test] fn an_answer_without_a_conclusion_is_refused() { assert!(answer("i1", "", "一大段").unwrap_err().contains("gist")); }
#[test] fn a_long_answer_is_stored_whole_and_told_so() {
    let long = "字".repeat(1_200);
    let r = answer_receipt("i1", "结论", &long).unwrap();
    assert_eq!(r["too_long"], true); assert_eq!(content_of(&c, r["block_id"].as_str().unwrap()).chars().count(), 1_200);
}
#[test] fn a_folded_line_takes_no_more_answers() { fold(&c, "i1"); assert!(answer("i1", "结论", "x").unwrap_err().contains("收起")); assert_eq!(block_count(&c), 1); }
#[test] fn two_answers_both_stay_and_the_newest_leads() {
    answer("i1", "先这样", "x").unwrap(); let second = answer("i1", "改成这样", "y").unwrap();
    assert_eq!(block_count(&c), 3); assert_eq!(answer_block(&c, "i1"), second);
}
#[test] fn there_is_no_tool_that_folds() { for t in tools() { assert!(!t["name"].as_str().unwrap().contains("fold")); assert!(!t["inputSchema"].to_string().contains("folded")); } }
#[test] fn a_private_project_gives_nothing_away() {
    // 私密项目里的 p1 标了要办：概览说没有这个项目；拿条目去答，说没有这一条，回话里没有那句话
    assert!(get_project_overview_json(&c, "private", NOW).is_err());
    assert!(!answer("ip", "结论", "x").unwrap_err().contains("私密项目里的那句话"));
}
```

- [ ] 跑 `cargo test --lib todo`，失败；写；过
- [ ] 连接说明加三句：进项目先看 `todo`；答完用 `answers` 挂回去，第一行写结论、用用户的话；收起是用户的事。总长仍过计划一那条长度测试
- [ ] 真客户端（库副本）连一次，说「看看这个项目我要办什么，挑一条做」，看它会不会自己挂回去；结果写回执；提交

### 任务 6 · 拿不准就出题

**文件**：`mcp.rs` 新工具 `leave_question`；新建 `src/lib/db/questions.ts`、`src/components/Review/QuestionCard.tsx`、`QuestionCard.test.tsx`。

**定下来的样子**：

- AI 交：一句问题；单选、多选或填空；每个选项写好处和代价；可以标它推荐哪个。
- 你看到一张卡：选项一行一个，推荐的写「它推荐」，底下永远有一个「都不是，我写」。旁边「不用答」。
- 你的答案存成**你写的一块**：「关于『……』：选了 ……。」加上你补的话。挂在那条要办上，那条回到「要办」，AI 下次读到就接着做。
- 一条要办最多同时挂 3 道题，一个项目最多 10 道；多了退回，让它先挑要紧的问。

**接口**：`leave_question { thread_id, item_id?, ask, kind: "one"|"many"|"text", options: [{ label, good, cost }], recommend? }`。

```ts
export const answerQuestion: (id: string, picked: readonly number[], extra: string) => Promise<Block>;
export const dropQuestion: (id: string) => Promise<void>;       // 不用答
```

- [ ] **写测试**：Rust：`one_option_is_not_a_choice`（少于 2 项退回）、`options_need_good_and_cost`、`an_eleventh_question_is_refused`。TS：

```ts
it('答案是你写的一块，挂在那条要办上，那条又开着', async () => {
  const b = await answerQuestion('q1', [0], '下周就要');
  expect([b.source, b.refKind, b.refBlockId, b.content]).toEqual([null, 'adds', 'b1', '关于「首页用哪种图」：选了 真截图。\n\n下周就要']);
  expect(await state('b1')).toBe('open');
  await useUndoStore.getState().undo();
  expect((await listQuestions('t1')).map((q) => q.id)).toEqual(['q1']);      // 题又回来
});
```

- [ ] `annotations`：`readOnlyHint: false, destructiveHint: false`；放进 `ENGINE_EXCLUDED_TOOLS`；连接说明提到它；提交

### 任务 7 · 「等你看」

**文件**：`ReviewPanel.tsx`、`proposalsStore.ts`、`src/lib/db/librarySignature.ts`（`WATCHED` 加 `questions`）；全仓库「待确认」「等你确认」的字。

**定下来的样子**：

- 那个窗口改名「等你看」，三段：**有下文了**（你的话 → 一行结论，按钮：收起、再写一句、打开）、**要你选**（题）、**要你点头**（现在那七种卡，一字不改）。
- 角标是三段加起来的数。
- 已经收起的不进；跟进结束后的建议卡也存成题或下文，关掉软件不再丢（`DISCOVERED-20261110-10`）。

- [ ] 组件测试：三段各自为空时不画标题；收起一条，角标减一；提交
- [ ] ⛔ **窗二到此可以停**：给 Ocean 用几天再往下

### 任务 8 · 时间线默认只展开你写的

**文件**：`feedGroups.ts`、`CompactRows.tsx`、`BlockFeed.tsx`；新建 `src/components/ThreadView/FeedFilter.tsx`；`settingsStore.ts`。

**规矩**：

```ts
export type Show = 'line' | 'full' | 'hidden';
export interface FeedView { ai: Show; corrections: Show; followUps: Show; folded: Show }
export const DEFAULT_VIEW: FeedView = { ai: 'line', corrections: 'line', followUps: 'line', folded: 'line' };
```

- 你写的、你捕捉的、你批注过的、置顶的：整张卡。AI 写的：一行（编号、哪个 AI、一句结论）。点开就是原来那张卡，这一次打开期间一直开着。
- 挂着下文的那一块，底下直接写出最新的结论；原位那一行也还在，不搬家。
- 时间线右上角一个菜单，四样各选「一行 / 展开 / 藏起来」。藏起来的地方写一句「藏了 12 块 AI 写的」，点了就出来。
- 跳到一块（搜索、滑槽、引用、↑↓）时，它要是缩着或藏着，自动打开。

- [ ] **写测试**：默认视图下 AI 块 `compact: true`，你批注过的 AI 块是 `false`；三种选法都不丢块（画出来的编号加上「藏了」里的编号 = 全部编号）；`feedGroups` 原有测试照旧过；提交

### 任务 9 · 收起

**文件**：`feedGroups.ts`、`CompactRows.tsx`（`FoldedRow`）、`BlockItem.tsx`。

**定下来的样子**：

- 按「收起」：那一串变成一行，停在你那句话的位置：「✓ #12 你的话第一行 → 结论 · 4 步（#12 #15 #18 #21）」。结论默认用最新下文的第一行，点一下能改。
- 点开：每一步按时间排开，各有各的编号。
- 串里有置顶的块：那一块照旧整张卡留在原位。
- 只有你能收：这个动作只在界面上。⌘Z 能撤。
- 没有下文也能收，结论那里写你自己的一句，或者留空。

- [ ] **写测试**：收起后画出来的行数变少、编号一个不少；被别处引用的那一步，点引用能到，并自动展开；别的项目拆分、合并、移动块时，串不断；提交

### 任务 10 · 收起的，给 AI 也只占一行

**文件**：`assemble.ts`、`mcp.rs` 的 pack 渲染和 `get_blocks_json`、`PackDialog.tsx`、金样本。

- 打包：那一串在你那句话的位置写一行：`- [11/23 19:12 #12 → #21] settled: 「你的话第一行」 → 结论 (4 entries, ask for them by number)`。置顶的照旧进 Pinned Blocks。
- 手动打包的窗口里加一个勾：「带上已收起的全文」，默认不勾。
- `get_blocks` 默认也只给那一行，带上 `folded: true` 和各步编号；用 `around_block_id` 或编号去要，给全文。
- 开头「How to Read This Context」加一句 settled 是什么意思，只在这份里真有收起的事时才加。

- [ ] 金样本：没有收起任何东西的旧样本**一字不变**；新样本两边逐字相同
- [ ] 量一个数写进回执：演示项目收起一半之后，打包短了多少；提交

### 任务 11 · 旧的跟进，一次清完

**文件**：新建 `src/components/Review/OldFollowUps.tsx`、`OldFollowUps.test.tsx`；`undoLog.ts` 加一种 `follow_up_sort`。

**定下来的样子**：升级后「等你看」最上面一张单子，按项目列出所有开着的老跟进，每条三选一：**留着办**、**收起**、**一直盯着**。放了四周以上的一次性问题，预先选在「收起」上。底下「就这样」。点之前什么都不会变；点了之后 ⌘Z 一次全回来。「以后再说」就先收进菜单，不反复弹。

- [ ] **写测试**：50 条里改了 3 条再点「就这样」→ 三种去处的数对；⌘Z → 和原来一样；一直盯着的默认不动；提交

### 任务 12 · 后台只管「一直盯着」

**文件**：`mcp.rs`（`follow_up_targets_of`、`follow_up_targets_for_api`、`get_follow_up_brief_json` 在引擎里时）、`src/lib/engine/followUp.ts`、`useAutoFollowUp.ts`、`FollowUpPanel.tsx`。

- 后台跑跟进时只看 `standing = 1` 的，加上现有的「过期该复查的块」。一次性的问题不再自己去查，这样就不会和你正在用的 AI 抢着答。
- 查到的照旧排队等你点头（网页上的东西不能直接进库，这条不改），但要带上 `answers_item`，点头之后挂在那一条底下。
- 一个项目只有一次性问题时，右栏那个「跟进」按钮不画，画「现在就问」。

- [ ] **写测试**：`the_engine_only_sees_standing_lines`；`an_approved_finding_hangs_under_its_line`；只有一次性问题的项目，自动跟进不跑；提交

### 任务 13 · 现在就问

（原来的 P29「问一次」。Ocean 11-13：「做成『问一次』，答案落成一条署名的记录，不做聊天窗口」。）

**文件**：`engineStore.ts`（`EngineAction` 加 `ask_once`）、`engine.rs` `run_action`、`api_engine.rs` 新命令 `ask_once_via_api`、`mcp.rs` 新函数 `ask_once_messages(thread_id, item_id) -> (system, user)` 和 `store_ask_answer`。

**定下来的样子**：

- 要办底下一个「现在就问」。点了，把这个项目的材料和你那句话交给设置里选的那条路（本机 CLI 或 API）。
- 答案直接挂在那句话底下，写明是谁在后台答的（用 `ranBy.ts` 那种名字，不写模型编号）。它是你自己点的、你自己在等的，所以不用再点头。
- 只问一次：没有输入框，没有「接着问」。想再问就再写一句，再点。
- 能停。停下时，API 那条老实说「可能已经算钱了」；本机 CLI 那条不说。
- 没连 AI：按钮带锁，点了当场教怎么连（现有的 `LockedAiEntry`）。私密、已完成的项目没有这个按钮。
- 材料太长：和打包给 AI 的上限一样，超了先放你那句话、置顶、要办的整串，再放最新的，写明省了多少。

- [ ] **写测试**：回来的 JSON `{conclusion, details}` 读得出；前面多一句话、包了代码块也读得出；半截的 → 整次失败，不留块，要办还是「要办」；跑着的时候那一条被收起 → 答案不挂，说一句
- [ ] 命令都是异步；`cargo test --lib ask_once` 过
- [ ] 真跑一次：库副本，先问 Ocean 花钱的上限；结果写回执；提交

---

## 2. 收尾

- vitest、`npx tsc -b`、`cargo test --lib`、`node scripts/i18n-check.mjs` 全过。
- 教程、开箱示例、官网讲「跟进」的地方改成「要办」；隐私说明加「现在就问」那一项。只提交，不推送。
- P29 草稿归档；HANDOFF 光标、§5.0、附录 I 相应几条更新。发不发版问 Ocean。

## 3. 不做

- 优先级、负责人、截止提醒、看板、百分比。
- 聊天窗口、多轮对话。
- 让 AI 猜哪些该算要办。
- 自动收起（哪怕结论很确定）。
- iPhone 上的标记（手机版那份计划里做）。

## 4. 开工前要 Ocean 定的

我替你选了三样，不同意在下发时说一声：

1. **弹窗里的快捷键是 ⌘Enter。** 它现在和 Enter 一样只是存，卡片上没写过。代价：要是你习惯用 ⌘Enter 存，会多标几条，点一下圈就能去掉。
2. **「现在就问」的答案直接挂上，不用你点头。** 理由：是你自己点的，而且它只挂在你那句话底下，不改别的。
3. **收起的一串，在时间线上只留一行，写着里面有哪几号。** 这和「每块都有自己的位置」不完全一样，所以编号全写出来，一块都不会不见。

## 5. 什么时候停下来问

- 窗二做完（让 Ocean 先用几天）。
- 真跑 API 之前；真库迁移前后有任何一处对不上。
- 连接说明塞不进 4,000 字。
- 想给 AI 开「收起」的口子：不开，先问。

## 6. 验收单（给 Ocean，换装之后）

1. 网页上选一句，连按两下 ⌥，写「帮我查这个要不要公证」，按 ⌘Enter。弹窗关了，不用打开 Spool。
2. 对你平时用的 AI 说：「看看这个项目我要办什么。」它应该直接说出这一句。
3. 让它做。回到 Spool：那句话的编号变成实心，底下一行是结论。
4. 觉得不够，点「再写一句」。编号又变回圈。
5. 再答一次之后点「收起」：整串变成一行，写着里面有几号。
6. 点开那一行：每一步都在。⌘Z：回到收起之前。
7. 让 AI 给你出一道选择题：在「等你看」里选一个，看它下次接不接得上。
8. 打开一个老项目：AI 写的都是一行，你写的是整张卡。右上角菜单能改。
9. 「等你看」最上面那张旧跟进单子：勾一遍，点「就这样」。
10. 挑一条要办，点「现在就问」：答案挂在底下，写明是谁答的，不能接着聊。
11. 用两周之后数一数：标了要办的，有几条有下文。

## 7. 回执（执行窗填）

- 改了什么（commit，按窗）：
- 怎么验的（命令和结果）：
- 真库副本迁移前后的数：
- 收起一半之后打包短了多少：
- 真客户端跑的结果：
- 还差什么、新发现记在哪：

## 附录 A · 搬来的原文

（下发时从 HANDOFF 附录 I 搬 `DISCOVERED-20261113-4`、`DISCOVERED-20261117-1`、`DISCOVERED-20261110-10`，再搬 P29 草稿的 §4。）
