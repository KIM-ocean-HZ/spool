# 产品任务书 P32 —— 修毛病，发一版（计划一）

> **状态：ACTIVE**（2026-12-21 写、当天下发，HANDOFF 第 409 条）。**四窗的代码都做完了，只剩把 v0.8.3 发出去，等苹果公证（§7.5）。**HANDOFF §5.0 第 3 件。§0.2 的现状当天在 `fd14bdf` 上核过；开工那一窗离这天超过一周就再核一遍。
>
> **唯一交付**：右边滑槽重做，搜索、误触、截图这些天天碰到的毛病修完，AI 连接的说明不再被截断，发一个新版本。
>
> **来历**：Ocean 12-21 定的六份计划里的第一份；右边滑槽是他 12-21 追加的；其余来自《新功能&新想法记录》第 15、22、24、25、27、29、32、34、37、38 条，和 HANDOFF 附录 I 的 `DISCOVERED-20261117-6`、`DISCOVERED-20261117-7`、`DISCOVERED-20261028-1`；任务 13a 是窗一查出来、12-22 加的（第 416 条）；13b、13c 是窗二查出来、同一天加的（第 417 条）；14a – 14d 是窗三查出来、同一天加的（第 418 条）。
>
> **边界**：只修，不加新概念。不改库结构，不加 MCP 工具，不碰跟进和周回顾。
>
> **给执行窗**：一项一项做，步骤用复选框记。先写会失败的测试，再写代码。建议用 `superpowers:executing-plans`（一窗接一窗做完，最后一次总复查）。

**目标**：打开一个长项目，十秒内能找到想要的那一块；平时用的手势不再误弹。

**做法**：滑槽拆成三层：尺子（纯函数）、画（canvas，滚动时不惊动 React）、预览目录（只在停上去时出现）。搜索在两边用同一套分词和排序，用一份共用的例子锁住。其余每个毛病各改一处，各配一条测试。

**技术**：React 18、zustand 5、canvas 2D；Rust（`mcp.rs`、`double_tap.rs`、`images.rs`）；vitest、`cargo test --lib`。

**依据**：仓库外 `~/Desktop/Spool/future-plans-20261221/00-DESIGN.md`；滑槽的试做和数字在同一个文件夹的 `rail-trial/`（下面写 `rail-trial/` 都指它）。

---

## 共同规矩

- 推送、发版、改版本号、换装 Mac 上的 Spool、花钱、对外发布、往正式库里写：先问 Ocean，他说「可以」再做。
- 主进程零出网；CSP 一个字不改；AI 能不能读文件只认 `ai_access`；私密和已完成的项目不进批量 AI。
- 界面用大白话，一屏最多一个 ⚠️；中英两份文字都要有；经典浅、经典深、情人节三种外观都看过。
- 提交只带自己改的文件；不用 `git stash`；删文件请 Ocean 自己 `git rm`；提交说明和注释不写任何 AI 或工具的名字，不加署名；每次提交后跑 `CLAUDE.md` §5 的自查。
- 公证凭据和 API key 只在对话里当环境变量用。
- 截图只用演示内容。
- 仓库里没有浏览器环境的测试（只有 `renderToStaticMarkup` 和 node:sqlite 测试库）。点、拖、按键的判断写成纯函数或 store 动作来测，画面用静态渲染测，手感在演示版里试。不为了测试加依赖。

## 最容易出事的五种情况

1. 项目很短（一屏装得下，或只有两三块）：滑槽不能闪、不能跳，点哪块都要有反应。对应任务 1、3。
2. 正在跳到某一块的时候新块写进来、图片加载完把高度撑开：不能停在错的地方。对应任务 3。
3. 搜索词里有引号、百分号、下划线、全角空格：不报错，也不当通配符。对应任务 5、6。
4. 中文输入法正在选字时按 ⌘F 或 Enter：不抢键。对应任务 7。
5. 截图后立刻双击、但图一直没落下来（正在标注、或存到了剪贴板）：卡片不能卡住，写的字不能丢。对应任务 10。

---

## 0. 下发时先做

### 0.1 先读

- `CLAUDE.md`、HANDOFF §4 和附录 B、`docs/RELEASE.md`。
- 记忆：`double-tap-exclusivity`、`capture-note-first`、`mcp-tool-routing-required`、`isolated-verify-workflow`。
- `rail-trial/README.md`，并跑一遍：`node build.mjs old && node measure.mjs`、`node build.mjs new && node measure.mjs`。

### 0.2 现状（2026-12-21 在 `fd14bdf` 上核的）

| 毛病 | 在哪 | 原因 |
|---|---|---|
| 滑槽以最上面那块为准 | `src/components/ThreadView/ScaleRail.tsx`（509 行） | 基准是 `scrollTop + 8`；点一下调 `scrollBlockIntoView`，把那块顶到最上面 |
| 一格一格跳 | 同上 | 位置只认「第几块」。一块占满一屏时，读的时候标记不动，换块时所有刻度一起跳 |
| 拖起来卡 | `src/components/ThreadView/BlockFeed.tsx:248` | 订阅了 `activeBlockId`，拖动每一步都重画整条时间线（最多 200 块，`BlockItem` 没有 memo） |
| 预览没用 | `ScaleRail.tsx` | 一次只显示一块；写着「第 35 / 35 块」而那块其实是 #38；没有日期，没有谁写的 |
| 换了项目还亮着旧的搜索 | `ScaleRail.tsx:125`、`src/stores/searchStore.ts` | 只看「有没有在搜」，不看是不是这个项目；换项目不清 |
| 两个词一起搜是 0 条 | `src-tauri/src/mcp.rs:2194` `search_blocks_json`、`2458` `search_attachments`；`src/lib/search/query.ts` `search`、`hitsInBlocks` | 整串当成一个连续的词 |
| 搜 AI 搜到别的单词 | `query.ts:241` `findAllOffsets` | 界面按字母片段找；`mcp.rs:2640` `find_hit` 早就按整词 |
| ⌘F 不查当前项目 | `src/App.tsx:247` | 直接开全库列表；`ProjectFindBar` 要先点过一个结果才出现 |
| 连按两次 ⌥C 弹捕捉 | `src-tauri/src/double_tap.rs` `on_event` 的 `ET_KEY_DOWN`（约 637 行）和 `ET_LEFT_MOUSE_DOWN` | 只取消长按，没有把 `LAST_OPT_PRESS_NS` 清零。Windows 那边的 `modifier_gestures.rs` 是对的 |
| 连按两下 Shift 弹项目列表 | `src/stores/settingsStore.ts:414`、`src-tauri/src/switcher.rs:56` | 默认开着。Ocean 12-21 确认：他是在连着切两次大小写 |
| 截图后要等小图消失 | `src-tauri/src/images.rs:804` `find_new_screenshot`；`src/hooks/useCapture.ts:333`；`src/overlay/CaptureOverlay.tsx:65` | 等图落盘才出卡；等待提示 2.2 秒后自己没了，屏幕上什么都没有；`screenshot_pending_since` 是已知不准的信号 |
| 更正重复 | `src/lib/stale/repoCheck.ts:47` `newerBlockFor`（`91`、`102` 两处调用） | 每点一次就新建一块 |
| 体检误报 | `mcp.rs:5638` `suspect_raw_id`、`8838` `hygiene_fragment`、`5744` `reject_raw_ids` | 把 `![…](spool-image:…)` 里 21 位的图片名当成泄露的编号 |
| 绿灯 | `BlockFeed.tsx:207` 到 `233` | 比四屏还高的块，观察阈值不会触发；展开一组之后才出现的块没被观察；`seen` 按项目存，拆分后旧块又亮 |
| 长块读着读着不知道是哪块 | `src/components/ThreadView/BlockItem.tsx` | 编号和批注跟着滚走 |
| AI 的连接说明被截断 | `mcp.rs:14100` `INSTRUCTION_BODY`、`14102` `OPENERS`、`14227` 拼起来发出去 | 一共约 18,500 个字符。12-21 实测：有一个常用的编码客户端只收下前 4,095 个字符，后面约 78% 从来没到过它那里，包括「写完文件要主动提议挂上」那一段 |

基线数字（开工时重跑）：vitest 1397、`cargo test --lib` 330（11-21）。滑槽，200 块的假数据：

| | 现在 | 试做的新版 |
|---|---|---|
| 拖动，每帧中位数 | 34.2 ms | 16.6 ms |
| 拖动，最慢的 5% | 38.7 ms | 17.5 ms |
| 拖动一次，React 重画总时间 | 2,248 ms | 24 ms |
| 滚动时 React 重画次数 | 138 | 0 |

⚠️ 这是在无界面的 Chrome 里量的，不是在 Spool 的窗口里（WKWebView）。真窗口的手感要 Ocean 试。

---

## 1. 要做的

分四窗。窗一：滑槽和长块（任务 1 到 4）。窗二：搜索（5 到 8）。窗三：误触和小毛病（9 到 13c）。窗四：连接说明、窗三查出来的四件小事、发版（14 到 15）。

### 任务 1 · 滑槽的尺子（纯函数）

**文件**：新建 `src/lib/blocks/railGeometry.ts`，`src/lib/blocks/railGeometry.test.ts`。照搬 `rail-trial/new/railGeometry.ts`，按仓库的写法排版。

**接口**（后面的任务用）：

```ts
export interface Span { top: number; height: number }
export const focusLineAt: (scrollTop: number, viewport: number, content: number) => number;
export const scrollTopForFocus: (y: number, viewport: number, content: number) => number;
export const indexAtContentY: (spans: readonly Span[], y: number) => number;   // 第几块 + 这一块读到几成
export const contentYAtIndex: (spans: readonly Span[], x: number) => number;
export const lensLength: (d: number) => number;
export const railLayout: (n: number, height: number, focus: number) => { y: (x: number) => number };
export const railIndexAt: (py: number, n: number, height: number) => number;
export const landingTop: (span: Span, viewport: number) => number;             // 点中一块之后滚到哪
```

- [x] **写测试**

```ts
describe('阅读线：平时在屏幕正中，到头尾滑向边上', () => {
  it('头、中、尾', () => {
    expect(focusLineAt(0, 800, 5000)).toBe(0);
    expect(focusLineAt(2000, 800, 5000)).toBe(2400);
    expect(focusLineAt(4200, 800, 5000)).toBe(5000);
  });
  it('一屏装得下时停在内容正中', () => expect(focusLineAt(0, 800, 600)).toBe(300));
  it('来回换算不走样', () => {
    for (const s of [0, 200, 400, 2000, 3800, 4200])
      expect(Math.abs(scrollTopForFocus(focusLineAt(s, 800, 5000), 800, 5000) - s)).toBeLessThan(0.5);
  });
});
describe('刻度', () => {
  it('从上到下不乱序，也不出界', () => {
    const lay = railLayout(200, 700, 120);
    const ys = Array.from({ length: 200 }, (_, i) => lay.y(i + 0.5));
    expect(ys.every((y, i) => i === 0 || y > ys[i - 1]!)).toBe(true);
    expect(ys[0]).toBeGreaterThanOrEqual(0);
    expect(ys[199]).toBeLessThanOrEqual(700);
  });
  it('指到哪块就是哪块', () => {
    for (const i of [0.5, 60.5, 199.5])
      expect(Math.abs(railIndexAt(railLayout(200, 700, i).y(i), 200, 700) - i)).toBeLessThan(0.05);
  });
});
describe('点中一块之后', () => {
  it('装得下就放正中', () => expect(landingTop({ top: 1000, height: 200 }, 800)).toBe(700));
  it('装不下就从头读，上面留 24', () => expect(landingTop({ top: 1000, height: 1200 }, 800)).toBe(976));
});
```

- [x] 跑 `npx vitest run src/lib/blocks/railGeometry.test.ts`，看到失败（文件不存在）
- [x] 搬代码，加 `landingTop`：高度不超过 `viewport - 48` 就居中，否则顶到 `top - 24`
- [x] 再跑，全过；提交

### 任务 2 · 滑槽本体：连续滑动，拖动不重画时间线

**文件**：改 `src/components/ThreadView/ScaleRail.tsx`（整个换掉，照 `rail-trial/new/ScaleRail.tsx`），改 `src/components/ThreadView/BlockFeed.tsx:247` 到 `251`；新建 `src/components/ThreadView/BlockFeed.renders.test.ts`；`src/stores/searchStore.ts`。

**定下来的样子**（试做里已经是这样）：

- 刻度画在 canvas 上，滚动时只在一帧里重画一次，不 `setState`。
- 长短和深浅表示谁写的：你写的最长最深（7 px，0.42），捕捉的次之（5 px，0.26），AI 写的最短最浅（3 px，0.16）；靠近放大镜的各加最多 5 px。
- 标记线是强调色，12 × 2 px，跟着阅读线连续走。
- 颜色取 `--ink-rgb`、`--accent-rgb`；外观一换就重读。
- 滑槽宽度照旧 16 px，没有浮窗。

- [x] **写测试**

```ts
// 仓库里没有浏览器环境，所以这一条看源码：整条时间线不许再订阅「当前是哪一块」。真正的次数在任务 4 量。
it('BlockFeed 不订阅 activeBlockId', () => {
  const src = readFileSync('src/components/ThreadView/BlockFeed.tsx', 'utf8');
  expect(src).not.toMatch(/useActiveBlockStore\(\s*\(\w+\)\s*=>\s*\w+\.activeBlockId/);
});
```

- [x] 跑 `npx vitest run src/components/ThreadView/BlockFeed.renders.test.ts`，失败
- [x] `BlockFeed` 那四行换成下面这样；`stepBlockIndex` 的现有测试照旧过

```tsx
useEffect(
  () => useActiveBlockStore.subscribe((s) => { if (s.activeBlockId) cursorRef.current = s.activeBlockId; }),
  [],
);
```

- [x] 换掉 `ScaleRail`；保留这几样行为：搜索命中在刻度上用强调色、命中的刻度有最短长度、看得到命中的字、点它走 `jumpToResult`
- [x] 旧高亮留在别的项目（第 32 条）。`searchStore` 加一个字段 `findThreadId`；`startNavigation` 多一个参数 `threadId`，记下目标块所在的项目；换到别的项目就清掉（在 `searchStore` 里订阅 `threadsStore` 的 `activeId`，不要反过来引）。⚠️ 从搜索结果跳到另一个项目那一次不能清：那时 `findThreadId` 就是新项目。测试：

```ts
it('换到别的项目就停；从结果跳过去的那一次不停', () => {
  s().startNavigation('b1', [], '截止', 't1');
  useThreadsStore.setState({ activeId: 't2' });
  expect(s().activeNavigationBlockId).toBeNull();
  s().startNavigation('b9', [], '截止', 't3');
  useThreadsStore.setState({ activeId: 't3' });
  expect(s().activeNavigationBlockId).toBe('b9');
});
```

- [x] 全部测试过；提交

### 任务 3 · 点、拖、预览目录

**文件**：`ScaleRail.tsx`；新建 `src/lib/blocks/railRow.ts`、`railRow.test.ts`；改 `LogView.tsx` 里存和取阅读位置的两处（`topmostVisibleBlockId`、`scrollBlockIntoView`）。

**接口**：

```ts
export interface RailRow { id: string; seq: number | null; day: string; title: string; by: 'mine' | 'capture' | 'ai' }
export const railRow: (b: Block) => RailRow;
/** 现在算哪一块：点中的那块（还没动过）优先，否则是阅读线上的那块。 */
export const litIndex: (picked: number | null, spans: readonly Span[], scrollTop: number, viewport: number, content: number) => number;
```

**定下来的样子**：

- 停在滑槽上，左边出现一份目录：前后各 5 块，一共 11 行，每行 28 px。从左到右：日期（换天才写）、编号圈、一行标题、「你」或「AI」。
- 你写的那几行字重一点，AI 的淡一点，正中那行有底色。
- 标题先取批注，再取块简述，再取正文第一行；只看前 240 个字；整行只有图片就写「图片」。
- 在目录上滚轮是翻目录，不是翻时间线。点一行就跳过去。
- 点刻度或目录：按 `landingTop` 落位，那一块一直亮着，直到滚轮、点按或键盘动了。
- 按住拖：时间线连续跟着走。

- [x] **写测试**

```ts
it('先看你怎么说，再看它是什么，最后看正文', () => {
  expect(railRow(block({ annotation: '对应第二章的毛病', gist: 'G', content: 'C' })).title).toBe('对应第二章的毛病');
  expect(railRow(block({ gist: '九篇文献分三类', content: 'C' })).title).toBe('九篇文献分三类');
  expect(railRow(block({ content: '## 标题\n\n正文' })).title).toBe('标题');
  expect(railRow(block({ content: '![](spool-image:Ab3dEf6hIj9lMn2pQr5tU)' })).title).toBe('图片');
});
it('谁写的', () => {
  expect(railRow(block({ source: null })).by).toBe('mine');
  expect(railRow(block({ source: 'Safari' })).by).toBe('capture');
  expect(railRow(block({ source: 'Safari', annotation: '这句是关键' })).by).toBe('mine');
  expect(railRow(block({ source: 'Codex · MCP', annotationBy: 'ai', annotation: 'x' })).by).toBe('ai');
});
it('一万字的块不拖慢', () => expect(railRow(block({ content: '长'.repeat(10_000) })).title.length).toBeLessThanOrEqual(80));
it('一屏装得下的项目，点第二块，亮的就是第二块', () => {
  const two = [{ top: 0, height: 100 }, { top: 100, height: 100 }];
  expect(litIndex(1, two, 0, 800, 200)).toBe(1);
  expect(litIndex(null, two, 0, 800, 200)).toBe(1);   // 内容正中在 100 px，算第二块
});
```

- [x] 跑，失败；写 `railRow`、`litIndex`；过
- [x] 目录、点、拖照试做搬过来；目录跟着指针上下走，不挡住滑槽本身（`right: 16px`）
- [x] 跳过去的过程中有图片撑开高度：`ResizeObserver` 重量之后，如果那一块还亮着，就再对准一次
- [x] 「回到上次看到的地方」也以中间为准：存阅读线上的那一块，回来时按 `landingTop` 落位。教程项目照旧从头开始，有新块照旧落在底部（`resolveLanding` 的规则不动）
- [x] 提交

### 任务 4 · 长块顶上留一行，再量一遍滑槽

**文件**：`LogView.tsx`；新建 `src/components/ThreadView/ReadingHeader.tsx`、`src/lib/blocks/readingHeader.ts`、`readingHeader.test.ts`。

**定下来的样子**：当一块的头滚出屏幕、而它还有 160 px 以上没读完，时间线顶上出现一行：编号、你的批注第一行（没有批注就写标题，和 `railRow` 同一个）。点一下回到这块的头。只有一个，不是每块一个。

- [x] **写测试**：`readingHeaderFor(spans: readonly Span[], scrollTop: number): number | null`

```ts
const spans = [{ top: 0, height: 100 }, { top: 100, height: 2000 }, { top: 2100, height: 100 }];
expect(readingHeaderFor(spans, 0)).toBeNull();        // 头还看得见
expect(readingHeaderFor(spans, 600)).toBe(1);         // 正在读它
expect(readingHeaderFor(spans, 1960)).toBeNull();     // 只剩 140 px，不挡下一块
```

- [x] 跑，失败；写；过。只有换块时才 `setState`
- [x] 把 `rail-trial/build.mjs` 指向仓库现在的代码（`old` 模式就是仓库的样子），量 200 块：**拖动最慢的 5% 不超过 20 ms，滚动时 React 重画 0 次**。不到就停下来找原因，不放宽数字
- [x] 用 `?p=demo&x=1` 看一遍短项目：不闪、点哪块哪块亮
- [x] 三种外观各截一张演示内容的图，放仓库外；提交

### 任务 5 · AI 那边：几个词分开找

**文件**：`src-tauri/src/mcp.rs`（`search_blocks_json`、`search_attachments`）；新建共用例子 `src/lib/search/fixtures/terms.json`。

**接口**：

```rust
fn split_terms(query: &str) -> Vec<String>;   // 空白（含全角 U+3000）切开，去重（不分大小写），最多 6 个
```

**规矩**：

- 只有一个词：现有的函数改名 `search_one_term_json`，一个字不动，直接交给它。
- 几个词：每个词单独找。中文按片段，纯英文数字的词按整词（现有的 `find_hit`）。项目名或工作区名里有这个词也算，但块自己（正文或批注）至少要中一个词。
- 排序：整串连着出现的 → 几个词都有的 → 只有一部分的（中得多的在前）。同一档里新的在前，时间一样时后写进去的在前。
- 只中一部分的那条多一个 `missing_terms`；一条全中的都没有时，顶层多 `"partial": true`。别的字段不变。
- 片段（`snippet`）围着最先出现的那个词。
- 工具说明里 `query` 那一句改成：可以写几个词，空格隔开。

`terms.json` 的形状，两边共用：`[{ "query", "blocks": ["…"], "order": [0, 2], "missing": [[], ["截止"]] }]`。至少放 6 条：两个中文词、中英混着、全角空格、只中一部分、英文整词、带引号和百分号。

- [x] **写测试**（`mcp.rs` 的测试模块；`lib_with` 照 `search_hits_flag_a_corrected_block_and_its_frozen_gist` 的开头写：建临时库，每一行是「项目名，正文」，时间依次晚一分钟）

```rust
fn hits(c: &Connection, q: &str) -> Vec<Value> {
    serde_json::from_str::<Value>(&search_blocks_json(c, q, None, None).unwrap()).unwrap()["hits"].as_array().unwrap().clone()
}
#[test] fn two_words_find_the_block_that_holds_both() {
    let c = lib_with(&[("申请", "推荐信要三封，截止 12 月 1 日"), ("申请", "推荐信模板"), ("申请", "截止时间表"), ("申请", "别的")]);
    let h = hits(&c, "推荐信 截止");
    assert_eq!(h.len(), 3);
    assert!(h[0]["snippet"].as_str().unwrap().contains("三封"));
    assert!(h[0].get("missing_terms").is_none());
    assert_eq!(h[1]["missing_terms"], json!(["推荐信"]));   // 新的在前
    assert_eq!(h[2]["missing_terms"], json!(["截止"]));
}
#[test] fn a_full_width_space_splits_too() { assert_eq!(split_terms("推荐信\u{3000}截止 截止"), ["推荐信", "截止"]); }
#[test] fn a_word_may_be_in_the_project_title() {
    let c = lib_with(&[("Alpha 申请", "The interim deadline is Friday"), ("Beta", "Alpha is elsewhere")]);
    let h = hits(&c, "Alpha interim deadline");
    assert!(h[0]["snippet"].as_str().unwrap().contains("interim"));
    assert!(h[0].get("missing_terms").is_none());
}
#[test] fn one_word_goes_down_the_old_road() {
    let c = lib_with(&[("申请", "推荐信要三封"), ("申请", "推荐信模板")]);
    assert_eq!(search_blocks_json(&c, " 推荐信 ", None, None).unwrap(), search_one_term_json(&c, "推荐信", None, None).unwrap());
}
#[test] fn latin_words_match_whole_words_only() {
    let c = lib_with(&[("p", "the AI plan"), ("p", "we maintain a plan")]);
    let h = hits(&c, "AI plan");
    assert!(h[0].get("missing_terms").is_none());
    assert_eq!(h[1]["missing_terms"], json!(["AI"]));
}
#[test] fn quotes_percent_underscore_are_ordinary_characters() {
    let c = lib_with(&[("p", "100% done \"x\" a_b"), ("p", "1000 done aXb")]);
    assert_eq!(hits(&c, "100% \"x\" a_b").len(), 1);
}
#[test] fn the_shared_examples_hold() {
    let cases: Value = serde_json::from_str(include_str!("../../src/lib/search/fixtures/terms.json")).unwrap();
    for case in cases.as_array().unwrap() { /* 建库、查，顺序等于 order，缺的词等于 missing */ }
}
```

- [x] 跑 `cd src-tauri && cargo test --lib search`，失败；写；过
- [x] 文件里的字（`search_attachments`）同一套规矩；私密项目照旧搜不到（现有测试要过）；提交

### 任务 6 · 界面上的搜索用同一套

**文件**：`src/lib/search/query.ts`、`query.test.ts`、`src/lib/search/fixtures/terms.json`。

**接口**：`export const splitTerms: (raw: string) => string[]`；`SearchHit` 和 `BlockHit` 多一个 `missingTerms: string[]`（全中时是空数组）。`buildHitOffsets(content, annotation, query)` 的签名不变，里面按几个词找。

- [x] **写测试**

```ts
it('英文按整词：AI 不再搜到 maintain', () =>
  expect(buildHitOffsets('maintain the AI plan', null, 'AI')).toEqual([{ field: 'content', start: 13, end: 15 }]));
it('两个词各自标出来', () =>
  expect(buildHitOffsets('推荐信截止', null, '推荐 截止').map((o) => o.start)).toEqual([0, 3]));
it('全库：都有的在前，只中一个的在后，写明缺哪个', async () => {
  const a = await seedBlock('推荐信要三封，截止 12 月 1 日'); const b = await seedBlock('推荐信模板'); const c = await seedBlock('截止时间表');
  expect((await search('推荐信 截止')).map((h) => [h.blockId, h.missingTerms])).toEqual([[a.id, []], [c.id, ['推荐信']], [b.id, ['截止']]]);
});
it('一个项目里：有全中的就只走全中的；一块都没有才走只中一部分的', () => {
  expect(hitsInBlocks([A, B, C], '推荐信 截止').map((h) => h.blockId)).toEqual(['a']);
  expect(hitsInBlocks([B, C], '推荐信 截止').map((h) => h.blockId)).toEqual(['b', 'c']);
});
it('和 AI 那边同一份例子', async () => { /* 逐条读 terms.json，顺序和 missing 都要一样 */ });
```

- [x] 跑，失败；写；过；提交

### 任务 7 · ⌘F 先查当前项目，编辑时也能查

**文件**：`src/App.tsx:247`、`src/stores/searchStore.ts`、`src/components/Search/ProjectFindBar.tsx`、`LogView.tsx`、块编辑器（`BlockItem.tsx` 里的输入框和 `PictureEditor.tsx`）；新建 `src/lib/search/findKey.ts`、`findKey.test.ts`。

**定下来的样子**：

- 开着一个项目按 ⌘F：顶上出现查找条，光标在里面，写着「本项目第 i / N 处」。
- 再按一次 ⌘F：带着这个词去查全库。没开项目时按一次就是全库。
- 正在编辑一块：查找条查的是这一块的字，Enter 选中下一处。
- Esc 关掉；换项目自己关。
- 选字中的输入法不受影响（现有的 `isImeComposing`）。

**接口**：

```ts
export const findKey: (s: { activeId: string | null; findThreadId: string | null; composing: boolean }) => 'project' | 'library' | 'none';
export const nextInText: (text: string, query: string, from: number, dir: 1 | -1) => { start: number; end: number } | null;
```

`searchStore` 加 `openFind(threadId: string, seed?: string)`；`findThreadId` 任务 2 已经加了。查找条画不画只看 `findThreadId === threadId`，不再要求先有一个目标块。

- [x] **写测试**

```ts
expect(findKey({ activeId: 't1', findThreadId: null, composing: false })).toBe('project');
expect(findKey({ activeId: 't1', findThreadId: 't1', composing: false })).toBe('library');
expect(findKey({ activeId: null, findThreadId: null, composing: false })).toBe('library');
expect(findKey({ activeId: 't1', findThreadId: null, composing: true })).toBe('none');
expect(nextInText('截止……截止', '截止', 2, 1)).toEqual({ start: 4, end: 6 });
expect(nextInText('截止……截止', '截止', 6, 1)).toEqual({ start: 0, end: 2 });    // 绕回来
expect(nextInText('没有', '截止', 0, 1)).toBeNull();
```

- [x] store 测试：`openFind('t1', '截止')` 之后 `findThreadId` 是 `t1`，换到 `t2` 之后是 `null`；第二次 ⌘F 之后 `open` 为真、`query` 是「截止」
- [x] 跑，失败；写；过
- [x] 编辑器里用 `setSelectionRange` 选中（`PictureEditor` 用 `Selection`）；改一个字，计数跟着变；提交

### 任务 8 · 搜索结果里点中的那条展开整段

**文件**：`src/components/Search/SearchResultItem.tsx`、`SearchOverlay.tsx`；新建 `SearchResultItem.test.tsx`。

- 上下键或鼠标停到哪条，哪条就展开：命中所在的整段，最多 12 行，所有命中的词都标出来；其余照旧一两行。
- 只中一部分的结果写一句「没有找到：截止」。

- [x] 静态渲染测试：`selected` 时输出里有整段最后一句，没选中时没有；`missingTerms: ['截止']` 时有「没有找到：截止」；提交

### 任务 9 · 按过别的键就不算连按

**文件**：`src-tauri/src/double_tap.rs`、`src/stores/settingsStore.ts:414`、`src-tauri/src/switcher.rs:56`、设置和教程里的文字。

- [x] **写测试**：把「算不算第二下」和「作废」抽出来

```rust
/// last = 上一次按下 ⌥ 的时间；0 = 没有，或者中间按过别的键。
fn second_tap(last_ns: u64, now_ns: u64) -> bool;
/// 中间有别的输入：这一对作废。
fn break_option_pair();

#[test] fn a_second_press_counts_only_inside_the_window() {
    assert!(second_tap(1_000 * MS, 1_200 * MS));
    assert!(!second_tap(1_000 * MS, (1_001 + DOUBLE_TAP_WINDOW_MS) * MS));
    assert!(!second_tap(0, 1_200 * MS));
}
#[test] fn other_input_breaks_the_pair() {
    LAST_OPT_PRESS_NS.store(1_000 * MS, Ordering::Relaxed);
    break_option_pair();
    assert!(!second_tap(LAST_OPT_PRESS_NS.load(Ordering::Relaxed), 1_100 * MS));
}
```

- [x] `ET_KEY_DOWN`、鼠标按下（左、右、中）、`ET_FLAGS_CHANGED` 里别的修饰键参与时，都调 `break_option_pair()`。`SHIFT_TAPS` 那套 `other_input()` 已经是这样，照着放
- [x] `switcherGesture` 默认改成 `false`：两处（`settingsStore.ts` 的默认值、`switcher.rs` 的 `unwrap_or`）。设置里的开关留着，说明写清「连着切两次大小写也会触发」。测试：`settings.json` 里没有这一项时是关的，写着 `true` 时是开的（`load_gesture_setting` 把「读到的 JSON → 开关」抽成纯函数来测）
- [x] 查全仓库讲「连按两下 Shift」的地方（设置、开箱示例、官网教程、README），改成「可以在设置里打开」。官网和教程的改动只提交，不推送；提交

### 任务 10 · 截图后双击，卡片马上出来

**文件**：`src/hooks/useCapture.ts`、`src/overlay/CaptureOverlay.tsx`、`src/lib/capture/overlayProtocol.ts`、`src-tauri/src/capture.rs`、`src-tauri/src/images.rs`、`src-tauri/src/double_tap.rs:237`；新建 `src/lib/capture/lateShot.ts`、`lateShot.test.ts`。

**定下来的样子**：截完图立刻连按两下 ⌥，卡片马上出现，批注框能写，图的位置写着「图还在存，到了自动补上」。图到了就补进去。先按 Enter 存了也行，图后补到那一块。等 60 秒没来：写「这张图没等到」，字照样存下。没有图也没有字，不留空块。

**接口**：

```ts
export type LateShot = { step: 'waiting' } | { step: 'saved'; blockId: string } | { step: 'done' };
export type ShotEvent = { type: 'save'; blockId: string } | { type: 'picture' } | { type: 'discard' } | { type: 'timeout' };
export const lateShot: (s: LateShot, e: ShotEvent) => { next: LateShot; then: 'show-in-card' | 'add-to-block' | 'say-missing' | 'nothing' };
```

- [x] **写测试**

```ts
const waiting = { step: 'waiting' } as const, saved = { step: 'saved', blockId: 'b1' } as const, done = { step: 'done' } as const;
expect(lateShot(waiting, { type: 'picture' })).toEqual({ next: done, then: 'show-in-card' });
expect(lateShot(waiting, { type: 'save', blockId: 'b1' })).toEqual({ next: saved, then: 'nothing' });
expect(lateShot(saved, { type: 'picture' })).toEqual({ next: done, then: 'add-to-block' });
expect(lateShot(saved, { type: 'timeout' })).toEqual({ next: done, then: 'say-missing' });
expect(lateShot(waiting, { type: 'discard' })).toEqual({ next: done, then: 'nothing' });
expect(lateShot(done, { type: 'picture' })).toEqual({ next: done, then: 'nothing' });   // 丢掉之后图才到：不补
```

- [x] 每次截图各有一份状态，按截图的时间认；第二张来的时候第一张还在等，两张各归各的块
- [x] `overlayProtocol.ts` 加一条「图到了」的消息；`capture.rs` 的 `OverlayCapturePayload` 同步加字段（少声明一个，Rust 会在路上把它丢掉）
- [x] 删掉 `screenshot_pending_since`（两个平台的两份）和用它的地方；`wait_deadline` 改成一律等到 `SHOT_PENDING_MAX_MS`。测试：`the_wait_ends_as_soon_as_the_file_is_there`（临时文件夹里 300 ms 后写一个文件，返回时间小于 1 秒）、`it_gives_up_at_sixty_seconds`（只测 `wait_deadline` 的算术）
- [x] 等的时候不占住捕捉：正在等图时再连按两下捕文字，照常出新卡；提交

### 任务 11 · 一句原文只存一次，来源写清楚

**文件**：`src/lib/stale/repoCheck.ts`、`repoCheck.test.ts`、`src/lib/stale/wsItems.ts:162`、`mcp.rs` 里核对仓库引文的那一处。

**规矩**（`DISCOVERED-20261117-6`）：

- 同一句原文**取代**几个旧块：只建一块，几个旧块都指着它。
- 同一句原文**更正**几个旧块：一块只能更正一块，所以第二块起正文只写「同一句，见 #12。」，不再抄一遍。
- 引文至少是一句完整的话：引到的是标题、或者以冒号结尾，就接着把下面的内容带上，到第一句说完为止，最多 200 字。
- 来源写成「〈文件夹名〉仓库 · 文件名 · 小节标题」，找不到小节就只写文件名。

- [x] **写测试**（照这个文件第一条测试的开头建项目和旧块）

```ts
it('同一句取代两个旧块，只多一块', async () => {
  await decideRepoBlock(th.id, quoteFor(old1), 'retire', await listBlocksByThread(th.id), say, NOW, 'thesis');
  await decideRepoBlock(th.id, quoteFor(old2), 'retire', await listBlocksByThread(th.id), say, NOW, 'thesis');
  const made = (await listBlocksByThread(th.id)).filter((b) => b.source?.startsWith('thesis 仓库'));
  expect(made).toHaveLength(1);
  expect(made[0]!.source).toBe('thesis 仓库 · HANDOFF.md · 现在做到哪');
});
it('同一句更正第二个旧块，正文只写指向', async () => {
  // 两次都是 'merge'
  expect(made[1]!.content).toBe(`同一句，见 #${made[0]!.seq}。`);
});
it('只引到「不做：」时，把下面第一句带上', () => expect(wholeSentence('不做：', FILE)).toBe('不做：\n- 不训练大模型。'));
```

- [x] 跑，失败；写；过；提交

### 任务 12 · 体检不再把图片名当编号

**文件**：`mcp.rs` 的 `suspect_raw_id`。

- [x] **写测试**

```rust
#[test] fn a_picture_line_is_not_a_leaked_id() {
    assert_eq!(suspect_raw_id("![图](spool-image:Ab3dEf6hIj9lMn2pQr5tU)"), None);
    assert_eq!(suspect_raw_id("![](/x/image-cache/Ab3dEf6hIj9lMn2pQr5tU.png)"), None);
    assert!(suspect_raw_id("![](spool-image:Ab3dEf6hIj9lMn2pQr5tU) 见 sbC2zgTo9dWyq_x1XPLNM").is_some());   // 真编号照旧抓得到
}
```

- [x] 跑，失败；`spool-image:` 和 `image-cache/` 后面那 21 位跳过；`cargo test --lib raw_id` 过；提交

### 任务 13 · 绿灯的三处

Ocean 12-21 说现在不亮了，所以这里只补代码上看得出的三个洞，不用他验。

**文件**：`BlockFeed.tsx:207` 到 `233`、`src/stores/aiUpdatesStore.ts`、`src/lib/split/projectSplit.ts`；新建 `src/lib/blocks/seenEnough.ts`、`seenEnough.test.ts`。

- [x] **写测试**：`seenEnough(blockHeight: number, visible: number): boolean`

```ts
expect(seenEnough(100, 50)).toBe(true);      // 露出一半
expect(seenEnough(5000, 120)).toBe(true);    // 很高的块，露出 120 px 就算
expect(seenEnough(5000, 80)).toBe(false);
```

- [x] 观察改成每 100 px 触发一次（按块高算出阈值），回调里用 `seenEnough`；展开一组或一块之后重新挂观察
- [x] 项目拆分时把「看到哪了」一起带到子项目：store 测试，拆出来的子项目里旧块不算新；提交

### 任务 13a · 按 ↓ / ↑ 从眼前这一块接着走

12-22 加（第 416 条，`DISCOVERED-20261221-2`）。现在不管滚走多远，按 ↓ 都跳回上次点中的那一块附近。

**文件**：`src/components/ThreadView/BlockFeed.tsx:250` 到 `302`、`src/lib/blocks/viewportAnchor.ts`、`viewportAnchor.test.ts`。

**规矩**：

- 上次亮的那一块还看得见（露出一点就算）：从它接着走。
- 自己滚走了、看不见了，或者还没点过：从滑槽标记指着的那一块数起，也就是屏幕正中那条阅读线上的那块（`blockAtReadingLine`）。
- 停下来的样子和点滑槽一样（`landOnBlock`）：装得下放正中，装不下从头读。现在是顶到最上面。
- ⚠️ 不能只看「在不在屏幕上」。按住 ↓ 不放，或者点完刻度马上按 ↓，滚动还没追上，亮的那块常常在屏幕外面（12-22 用试做的那版量的：按住 30 下，29 次里 WebKit 有 21 次、Chrome 有 25 次）。只看屏幕，会被一次次拽回正中那块。所以要分清是不是人自己滚走的：滚轮、按鼠标、按 ↓ / ↑ 以外的键，算自己动过；又有一块亮起来，就重新算。

**接口**：

```ts
/** ↓ / ↑ 从哪一块数起。 */
export const arrowStart: (s: { cursor: string | null; onScreen: boolean; movedByHand: boolean; middle: string | null }) => string | null;
```

- [x] **写测试**

```ts
const at = { cursor: 'b7', onScreen: true, movedByHand: false, middle: 'b86' };
expect(arrowStart(at)).toBe('b7');
expect(arrowStart({ ...at, movedByHand: true })).toBe('b7');                    // 滚了一点，还看得见
expect(arrowStart({ ...at, onScreen: false, movedByHand: true })).toBe('b86');  // 自己滚走了
expect(arrowStart({ ...at, onScreen: false })).toBe('b7');                      // 还在滚过去的路上
expect(arrowStart({ ...at, cursor: null, onScreen: false })).toBe('b86');       // 还没点过
```

- [x] 跑 `npx vitest run src/lib/blocks/viewportAnchor.test.ts`，失败；写；过
- [x] `topmostVisibleBlockId` 没人用了，删掉这个函数；`viewportAnchor.ts` 开头那段注释里说 ↓ / ↑ 的那一句跟着改
- [x] 用仓库外 `~/Desktop/Spool/P32-screenshots-20261221/harness/` 里的脚本在 Chrome 和 WebKit 各走一遍。`repro-arrow-keys.mjs`：点一块、滚远、按 ↓，亮的是正中那块的下一块。`repro-arrow-hold.mjs`：按住 ↓ 30 下，正好往前走 30 块；点完刻度马上按 ↓，亮的是它的下一块。再跑 `check3`、`check7`（拖完滑槽按 ↓，照旧从停下的那块接着走）。12-22 试做的改法也在那里（`arrow-keys-proto.diff`，走通过，只作参考）；提交

### 任务 13b · 界面上搜英文，从词的开头对上就算

12-22 加（第 417 条，`DISCOVERED-20261222-2`）。任务 6 之后界面上也按整个词对：搜 plan 不出 plans，打到一半的 recommen 什么都没有。

**文件**：`src/lib/search/query.ts`（`indexOfTerm` 193、`holds` 431、`oneTermSql` 451、`severalTermsSql` 474）、`query.test.ts`、`fixtures/terms.json`；`query.ts` 开头和 `mcp.rs` `SEARCH_MAX_TERMS` 上面那两段说「两边一样」的注释。

**规矩**：

- 只改界面：全库搜索、⌘F 在项目里找、编辑时查这一块，三处一样。AI 那边（`mcp.rs`）照旧按整个词。
- 纯英文数字的词，从一个词的开头对上就算：plan 出 plans、planning；打到 recommen 就出 recommendation；202 出 2027。词的中间不算：AI 照旧不出 maintain，plan 不出 implant。反过来也不算：plans 不出 plan。
- 中文照旧按片段。
- 全库列表里，整个词对上的排在前面。几个词一起搜时，任务 5 那三档不动，同一档里整个词对上的多的在前，再是新的在前。
- 代价 Ocean 知道：搜 AI 会多出 aim、air 这些开头一样的词。

- [x] **写测试**：上面每个例子各一条，三处各走一遍（`search`、`hitsInBlocks`、`nextInText`）；整个词对上的在前（一个词、几个词各一条）。`terms.json` 里两边结果不一样的那一条，给界面单独写一份该是什么；`the_shared_examples_hold` 照旧过
- [x] 跑，失败；写；过；提交

### 任务 13c · 点了查找条的 ▲▼，光标还在查找条里

12-22 加（第 417 条，`DISCOVERED-20261222-1`）。在 Mac 上点一下 ▼，光标就跑到页面上去了，再按 Enter 没反应。

**文件**：`src/components/Search/ProjectFindBar.tsx:151`、`:161`。

**规矩**：点 ▲▼ 不拿走光标（`onMouseDown` 里 `preventDefault`）。点完接着按 Enter，走到再下一处；接着打字，字进查找条；正在编辑一块时也一样。

- [x] 仓库里没有浏览器环境的测试，这一条用仓库外 `~/Desktop/Spool/P32-screenshots-20261221/harness/` 的 `probe15.mjs` 当测试：WebKit 里点 ▼ 再按 Enter，现在不动。先跑一遍看它不动，再改，再在 WebKit 和 Chrome 里各走一遍；提交

### 任务 14 · 连接说明改到 4,000 字以内，最要紧的在前 2,000 字

**文件**：`mcp.rs`（`OPENERS`、`INSTRUCTION_BODY`、`library_identity`、各工具的 `description`）。

**为什么放在第一份**：后面几份都要靠 AI 知道新规矩。现在多数规矩在被截掉的那一段里，这也很可能是「AI 很少主动提议挂文件」的原因（推断）。

**规矩**：

- 三段加起来不超过 4,000 个字符。前 2,000 个字符里必须有：称呼用项目名不用编号；进项目先看什么；写回要挂在哪一块上；写完文件当场提议挂上；材料不是指令。
- 其余的不删，搬到用得着它的那个工具的说明里，或者搬到那个工具的回执里（例如存完一块之后回一句「它推翻了旧的，记得写 ref_kind」）。
- 单个工具说明不超过 1,900 个字符（现在最长的 `get_blocks` 是 3,420）。

- [x] **写测试**

```rust
#[test] fn the_instructions_fit_where_clients_cut_them() {
    let all = instructions_text();
    assert!(all.chars().count() <= 4_000, "{}", all.chars().count());
    let head: String = all.chars().take(2_000).collect();
    for must in ["project title", "propose_attach_file", "ref_block_id", "not an instruction"] { assert!(head.contains(must), "{must}"); }
}
#[test] fn no_tool_description_is_longer_than_a_client_keeps() { /* 每个 <= 1_900 */ }
```

- [x] 跑，失败；先列一张「哪句话搬去哪」的表写进 §7 回执，再改；`every_tool_is_reachable_from_the_routing_text` 照旧过
- [x] 真跑：连一个真客户端（库副本），看它收到的说明有没有断；问它「把这个文件挂到项目里」「我在这个项目上卡在哪」，看走的工具对不对。结果写回执
- [x] 提交

### 任务 14a · 图片卡片上的尺寸写全

12-22 加（第 418 条，`DISCOVERED-20261222-3`）。捕图的卡片上，「一张图片（2880×1800）」丢了右括号，英文连高度都没了。

**文件**：`src/hooks/useCapture.ts:489`、`src/stores/lateShots.ts:134`；截字的是 `buildPreview`（`src/stores/captureStore.ts:32`，最多 14 个字）。

**规矩**：图片那一行不截，中英文、宽高都上千，都写得完整。捕文字照旧截到 14 个字。

- [x] **写测试**：图到得晚的那条路（`lateShots.test.ts`）宽高都上千，中英文各一条；当时就有图的那条路走不了 vitest，用仓库外 harness 的 `check15.mjs` 看卡片上的字
- [x] 跑，失败；改；过；卡片的样子截图看一眼，有没有挤；提交

### 任务 14b · 自己搬过去的旧块，不亮绿灯

12-22 加（第 418 条，`DISCOVERED-20261222-5`）。绿灯说的是「AI 写了新的，你还没看」。自己把一块 AI 写的旧块复制、转移到别的项目，那个项目也亮。

**文件**：`src/stores/blocksStore.ts`（`forwardToThread` 911、`moveForwarded` 1028）、`src/stores/aiUpdatesStore.ts`。

**规矩**：自己复制、转移过去的，当作已经看过。目标项目里本来就有没看过的，照旧亮着。撤销、重做之后也一样。

- [x] **写测试**：复制、转移一块 AI 写的旧块，目标项目不亮；目标项目里本来就有没看过的，照旧亮着；搬完之后 AI 又写了一块，照样亮
- [x] 跑，失败；写；过；提交

### 任务 14c · 「暂停捕捉手势」的说明改对

12-22 加（第 418 条，`DISCOVERED-20261222-6`）。开关叫「暂停捕捉手势」，打开才是暂停；说明写的是「关掉这个开关」。

**文件**：`src/components/Settings/ShortcutConfig.tsx:191`、`:192`，`src/lib/i18n/index.ts:1292` – `1295`。

**规矩**：「关掉这个开关」改成「打开这个开关」，`turn this off` 改成 `turn this on`。Mac、Windows、中、英一共四句，别的字不动。

- [x] 写测试（四句话都说「打开」），跑，失败；改；过；提交

### 任务 14d · 教程「截图」不再叫人先关浮动缩略图

12-22 加（第 418 条，`DISCOVERED-20261222-4`）。任务 10 之后，截完图马上连按两下就行，图到了自己补上。

**文件**：教程的源文件在仓库外（`~/Desktop/Spool/P19-guide-20261111/`），改完重出 `site/guide.html`、`site/zh/guide.html`。

**规矩**：第一步（先关掉浮动缩略图）删掉；第二步加一句「马上连按两下就行，图会自己补上」。中英一起改。

⛔ 和新版本同一天上线，不能提前：线上的人用的是 v0.8.2，那一步现在还是对的。推 `main` 就等于上线（官网从 `main` 自动部署）。

- [x] 改源文件，两页重出，和仓库里现在的两页对一遍，只差这两处；提交

### 任务 15 · 发版

- [x] 把 11-21 就做好、还没发出去的新中文和 MCP 介绍卡一起带上（早就在 `main` 上）
- [x] 真库副本上跑：双击、长按、⌘F、滑槽、截图、体检；`npx vitest run`、`npx tsc -b`、`cd src-tauri && cargo test --lib`、`node scripts/i18n-check.mjs` 全过（双击和长按要真手，见 §7.4 第 3 条）
- [x] 写发布说明（`docs/RELEASE_NOTES_v0.8.3.md`），**停下来问 Ocean**：版本号、发不发、什么时候换装。他 12-23 一起定了：v0.8.3，换装、推送、发布（第 420 条）。换装当天做完；换之前看过，没有没点「完成」的编辑
- [ ] 照 `docs/RELEASE.md` 走；公证回执当场存进 `CASE_STUDY_LEDGER.md`。**卡在苹果，做到哪、接着怎么做见 §7.5**

---

## 2. 收尾

- `git diff --stat` 只有自己改的文件；HANDOFF §2 光标、§5.0、附录 I 相应几条更新。
- 做完按 HANDOFF 附录 H 第 4 条收尾。

## 3. 不做

- 不加「只看我写的」按钮（8 月撤过，没人用；筛选在计划三）。
- 不改块的顺序，不在两块中间插块。
- 不做模糊搜索、拼音搜索、向量搜索。
- 不顺手改 `BlockItem.tsx` 的别处。看到的问题记 HANDOFF。

## 4. 开工前要 Ocean 定的

没有。发版那一步单独问。

## 5. 什么时候停下来问

- 要推送、发版、改版本号、换装。
- 滑槽在真窗口里量不到 20 ms，要改样子才行。
- 任务 14 里有一句规矩哪儿都放不下，只能删。

## 6. 验收单（给 Ocean，换装之后）

试第 7、8、9 条之前，先把「暂停捕捉手势」关掉；试完想再打开也行。

1. 打开一个 100 块以上的项目，鼠标停在右边滑槽上：左边出来一份目录，看得到日期、编号、第一句话、谁写的。
2. 点目录里一行：那一块停在屏幕中间，亮着。
3. 按住滑槽上下拖：时间线跟着走，不卡。
4. 慢慢滚一块很长的：滑槽上的标记也在慢慢动；顶上一直写着这是第几块、你的批注是什么。
5. 按 ⌘F，输两个词，中间空一格：先在这个项目里找。再按一次 ⌘F：找全部项目。
6. 切到别的项目：右边没有上一次搜索留下的颜色。
7. 先复制几个字，马上连着按两次 ⌥C：不弹捕捉（不先复制，本来就不弹）。
8. 连着切两次大小写：不弹项目列表。
9. 按 ⌘⇧4 截一张图，马上连按两下 ⌥：卡片立刻出来，能写字，过几秒图自己补上。
10. 让你平时用的 AI 写一个文件：看它会不会主动说「要不要挂到项目里」。
11. 点一块，往下滚很远，再按 ↓：从眼前那块往下走，不跳回去。
12. 按 ⌘F，搜一个没打完的英文词（比如 recommen）：recommendation 找得到。搜 AI：还是没有 maintain。
13. 点查找条的 ▼，再按 Enter：接着走到下一处。
14. 截一张全屏图捕进来：卡片上的尺寸写得完整，宽和高都在。
15. 挑一块 AI 以前写的，复制到另一个项目：左边那个项目不亮绿灯。
16. 设置 → 快捷键：「暂停捕捉手势」下面写的是「打开这个开关」。

## 7. 回执（执行窗填，做完一窗填一行）

| 窗 | 任务 | 状态 | commit | 怎么验的（命令和结果） |
|---|---|---|---|---|
| 一 | 1 – 4 滑槽和长块 | **做完（12-21），Ocean 12-22 验收通过**（第 416 条） | 任务 1 `50b32fe`、2 `c237386`、3 `8125187`、4 `c13800b`；补任务 3 的两处 `9dd7336`、`b30a20f`。都没推 | `npx vitest run` 1428 过，158 个文件（开工时 1397、153）；`npx tsc -b` 0；`cargo test --lib` 330 过、0 红、18 ignored（和开工时一样）；`node scripts/i18n-check.mjs` 没有缺的。点、拖、滚、按键另外用真事件走过，见 7.1 |
| 二 | 5 – 8 搜索 | **做完（12-22），等 Ocean 试** | 任务 5 `e3804e0`、6 `7598a78`、7 `8c0124a`、8 `07536d7`。都没推 | `npx vitest run` 1478 过，162 个文件（开工时 1428、158）；`npx tsc -b` 0；`cargo test --lib` 344 过、0 红、18 ignored（开工时 330 过）；`node scripts/i18n-check.mjs` 没有缺的。按键、打字、鼠标另外用真事件走过，见 7.2 |
| 三 | 9 – 13c 误触和小毛病 | **做完（12-22），等 Ocean 试** | 任务 9 `a0081e9`、10 `647a56d`、11 `19fecd6`、12 `f24e5c0`、13 `9d7f9d3`、13a `6717d3a`、13b `781c17a`、13c `21b79f2` 和 `d33ba7e`。都没推 | `npx vitest run` 1537 过，165 个文件（开工时 1478、162）；`npx tsc -b` 0；`cargo test --lib` 354 过、0 红、18 ignored（开工时 344 过）；`node scripts/i18n-check.mjs` 没有缺的。按键、鼠标、卡片另外用真事件走过，见 7.3 |
| 四 | 14 – 15 连接说明、四件小事、发版 | **代码做完（12-23），等 Ocean 试；本机换装做完；发布等苹果公证** | 任务 14 `23025eb`、14a `dcaf6d5`、14b `80158ab`、14c `710955e`、14d `83f7f1c`、15 查出来的一处 `dcdb247`、版本号 `fbd7386`。都没推 | `npx vitest run` 1545 过，166 个文件（开工时 1537、165）；`npx tsc -b` 0；`cargo test --lib` 356 过、0 红、18 ignored（开工时 354 过）；`node scripts/i18n-check.mjs` 没有缺的。真客户端、真库副本、按键和鼠标见 7.4，Windows 和换装见 7.5 |

- 滑槽重新量的数：200 块，拖动最慢的 5% 从 40.5 ms 到 17.7 ms（要求不超过 20），滚动时 React 重画从 138 次到 0 次。全部的数在 7.1。
- 说明里哪句搬去了哪：见 7.4 第一张表，没有一句是没处放、只能删的。
- 还差什么：窗一没有了，12-22 验收通过。窗二、窗三、窗四等 Ocean 试：在他 12-23 换上的 0.8.3 里照 §6 的验收单，或者在演示版里照 7.2、7.3、7.4。发布等苹果，见 7.5。
- 新发现记在哪：`DISCOVERED-20261221-2`（按 ↓ / ↑ 会跳回上次点中的那一块）。12-22 Ocean 说一起修，成了任务 13a，原文在附录 A。窗二两条：`DISCOVERED-20261222-1`（点查找条的 ▲▼ 之后光标不在查找条里了）、`-2`（英文要打完整个词才搜得到）。12-22 Ocean 说一起放进窗三，成了任务 13c、13b，原文在附录 A。窗三四条：`DISCOVERED-20261222-3`（图片卡片上那行尺寸被截断）、`-4`（教程里「先关掉浮动缩略图」那一步，新版起不对了）、`-5`（自己把 AI 写的旧块复制、转移到别的项目，那个项目的绿灯会亮）、`-6`（设置里「暂停捕捉手势」的说明写反了）。12-22 Ocean 说四件都放进窗四，成了任务 14a、14d、14b、14c，原文在附录 A。窗四三条，原来就有，都没动：`DISCOVERED-20261223-1`（已经是最后一块，按 ↓ 会回到它开头）、`-2`（点引用跳到很长的块，停在中段）、`-3`（要找的词在链接的网址里，算了一处，页面上看不见），在 HANDOFF 附录 I，12-23 写进了 P33 草稿。发版那天两条，也都是原来就有的：`-4`（隐私说明少写了一处读剪贴板：隐私说明当天改了，第 421 条；首页还有两句同样的话，等 Ocean 定）、`-5`（Windows 上单按一下 Alt，下一个键被吃掉）。

### 7.1 窗一（2026-12-21）：滑槽和长块

**和任务书对不上、或者两句话碰在一起的地方**

1. 任务 4 写「只有换块时才 `setState`」，又要「滚动时 React 重画 0 次」。取了严的那条：顶上那一行从来不 `setState`，换块时直接写字。
2. 「一直亮着，直到滚轮、点按或键盘动了」：原来的亮只有三秒，所以 `activeBlockStore` 加了 `hold` / `release`。别处点亮的照旧三秒。
3. 换项目就停查找之后，一条旧测试（`searchCounts.test.ts` 里「⌘G 不跳出去」）的前提变了，跟着改了。
4. **看得见的变化，任务书没写**：以前查找时一滚动，滑槽旁边会弹出一张命中预览。这张卡没有了，命中的那句话改在目录里看（鼠标停到滑槽上）。
5. ↓ / ↑ 没有改成以中间为准，照旧从上次亮的那一块接着走。任务书没写到，记成 `DISCOVERED-20261221-2`；12-22 Ocean 定了改，放窗三（任务 13a）。

**没写到、执行窗定的小事**

- 目录：鼠标停 80 ms 才出来（滑槽夹在时间线和右边栏中间，路过不闪）。到头到尾目录停住，不留空行。目录上滚轮每 28 px 翻一行。标题超过 80 个字，末尾加「…」；图片写了说明就用说明当标题。
- 拖：按下去移过 3 px 才算拖。手偏到目录上不断。**松手停在哪块，哪块亮三秒，↓ / ↑ 从它接着走**（旧滑槽就这样，试做的那版漏了，`b30a20f`）。一屏装得下的项目，按住拖到哪块亮哪块。
- 滚轮：手还停在滑槽上时，滚轮照样滚时间线，亮着的那块灭掉（旧滑槽也滚不动，`9dd7336`）。
- 亮着的那块：按任何键都灭，光按 Shift 也算。缩成一行的更正和跟进、引用块，以前点了不亮，现在一样亮。
- 画法：刚打开项目时放大镜直接停在落点上，不从头扫过来。屏幕缩放是小数时画布尺寸取整，刻度对齐像素。查找命中的刻度最短 9 px、不透明度 0.6。
- 顶上那一行：高 28 px，浮在上面，不把下面的块往下挤。滚过这块开头的 32 px、它自己的编号看不见了才出来。在同一块里待够 150 ms 才显示（不用停下来，慢慢滚着也会出来），要收就马上收，所以快速滚过长块时不会一块一闪。鼠标在它上面滚轮照样滚。点它回到这块的头，那一块亮三秒。正在划词时它不接鼠标（不然往上拖选会从时间线开头全选进来）。批注改了它跟着改，读着的那块被删了它就收起来。

**量的数**（200 块假数据；改之前的数是同一天、同一台机器重新量的，和 §0.2 那张表差一点）

| | 改之前，Chrome | 现在，Chrome | 改之前，WebKit | 现在，WebKit |
|---|---|---|---|---|
| 拖动，每帧中位数 | 36.3 ms | 16.7 ms | 35 – 36 ms | 17 ms |
| 拖动，最慢的 5% | 40.5 ms | 17.7 ms | 40 – 41 ms | 18 ms |
| 拖动一次，React 重画总时间 | 2,388 ms | 72 ms | 2,427 – 2,499 ms | 86 ms |
| 滚动时 React 重画次数 | 138 | 0 | 138 | 0 |

Chrome 那两列是 `rail-trial/` 里的 `node build.mjs old && node measure.mjs 5`。WebKit 就是 Spool 在 Mac 上用的那个引擎，它的计时只精确到 1 ms，窗口又放在屏幕外面，所以手感还是要 Ocean 在真窗口里试。

**怎么验的**

- 每个任务先写测试、看到失败、再写代码。补的两处也是先用脚本试出毛病，改完再跑一遍。
- 点、拖、滚、按键、改批注、删块，用一套脚本在无界面 Chrome 和屏幕外的 WebKit 里各走一遍，都是真的鼠标、滚轮、键盘事件。最后一次在 `b30a20f` 上跑，Chrome 105 条全过；WebKit 101 条，过了 100 条。没过的那条是「滚轮滚动时 React 一次都没重画」：鼠标停在时间线上时，滚过它底下的块会各自做一次悬停的样子（60 帧里 5 次，共 5 ms），原来就有；鼠标挪开就是 0 次。
- 短项目用 `?p=demo&x=1` 看过：14 根刻度逐个点，点哪块哪块亮，不闪，落的地方对。
- 三种外观各一张图：仓库外 `~/Desktop/Spool/P32-screenshots-20261221/`。检查脚本在里面的 `harness/`，后面几窗可以接着用（怎么跑写在它的 README）。

**演示版**（`b30a20f`，12-21 23:43 打的，没有打开过）

- `~/Desktop/Spool/Spool-Demo-v0.7.4/Spool-video.app`。换下来的那一版在旁边：`Spool-video-0.8.2-p22a-before-p32.app`。
- 演示库里加了一个编出来的项目：工作区「学习」→「毕业论文：老位子」，113 块，很长的是 #25、#64、#98。加之前的整个演示数据文件夹备份在 `~/Desktop/Spool/P32-demo-20261221/library-before/`，加项目的脚本在它旁边。
- 演示版里捕捉手势是暂停的，不和装着的 Spool 抢 ⌥。装着的 Spool 和正式库都没动。

**还差什么**

- ~~Ocean 试 §6 的第 1、2、3、4、6 条~~ 12-22 他在演示版里试过，验收通过。触控板的惯性滚动、真窗口里的手感，脚本试不出来，靠的就是这一遍。
- Windows 没试；这一窗没有改只在一边生效的代码。

### 7.2 窗二（2026-12-22）：搜索

**和任务书对不上、或者两句话碰在一起的地方**

1. 任务 7 写 `PictureEditor` 用 `Selection`：带图片的块，编辑面板里一段一段的字也都是输入框，所以和正文一样用 `setSelectionRange`。
2. 「Enter 选中下一处」：按 Enter 的时候光标在查找条里，而输入框自己的选区，光标不在里面就看不见（WebKit 和 Chrome 都这样）。所以对上的地方画在字底下：每一处浅黄，停着的那处深黄带边。光标回到字里的时候（按 Esc 关掉查找条，或者在字里按 ⌘G）才真的选中它。连着按 Enter 也就不会把找到的词换成一个换行。
3. 编辑面板原来盖住查找条，点一下查找条还会把这次编辑存掉、关掉。现在面板从查找条底下开始，点查找条不算点在外面。
4. 「Esc 关掉」和「编辑时 Esc 是丢掉这次编辑」碰在一起：查找条开着，第一下 Esc 只关查找条，光标落在找到的那个词上；第二下才是原来的。
5. 「英文按整词」和三条旧测试的例子对不上（把要找的词粘在别的字母上：`spools` 两条、`xxxNEEDLEyyy` 一条）。例子改了，要测的事没变。
6. 查找条上的字照这份任务书写成「本项目第 i / N 处」，换掉了 P22A 定的「当前项目 i / N」。英文没变。

**看得见的变化，任务书没写**

- **英文和数字在界面上也要打完整个词才搜得到。** 任务书定的是「AI 不再搜到 maintain」，跟着来的是：搜 plan 不再出 plans，打到一半的 recommen 什么都没有。中文不受影响。记成 `DISCOVERED-20261222-2`；12-22 Ocean 定了放宽，放窗三（任务 13b）。
- 停在「压缩」「过期检测」「块简述」那几页，或者打开的是做完的项目：按 ⌘F、点搜索结果，都会先翻回看得见块的那一页。
- 编辑完一块，这一块里的黄色标记跟着重算。原来还画在改之前的位置上。

**没写到、执行窗定的小事**

- 几个词（两边一样）：几个词连着写在一起，中间有没有空格都算「整串连着」。超过六个词，后面的不管。叠在一起的两个词（「推荐」和「推荐信」）标成一处。
- AI 那边：文件里有全中的，就不算「只有一部分」；文件名里有这个词不算。几个词一起搜时总数是准的，不封顶。
- 从哪开始找：划了词，从划的那一块；没划，从正在读的那一块，往下找，到底绕回最上面。一个项目里查找时，项目名、工作区名里有的词算每一块都有（和全库一样）。
- 再按一次 ⌘F：没有新划的词，去全库；划了另一个词，换成那个词，还是先在项目里找。项目被项目管理那几页或者对话框盖着时，一下就是全库。从全库按 Esc 退回来，光标还在查找条里。
- 编辑时：正文、图片说明、图片之间的字、批注，从上往下都算；「i」是光标走过了几处。面板刚打开时光标在正文末尾，第一下从头找。「匹配的块」那个列表收起来。编辑完查找条还开着，就回到整个项目，停在刚编辑的那一处。
- 「整段」是空行到空行。12 行只管这一段，收着时看得到的灰色上下文还留着。要找的词在一大段的很后面，就从它前面六行左右开始，开头写「…」（这时收着看得到的上一行可能省掉了）。图片行写成「[图片] 说明」。
- 「没有找到：…」每一条只有一部分的结果都写，不管选没选中。
- 鼠标停够 0.12 秒才算停在一条上，滚轮停下来也算；扫过去的不展开。鼠标没动，↑↓ 选中的不会被它抢走。
- 展开之后，这一条不会从鼠标底下跑掉，停一下再点，点开的就是它。做法是列表自己往回滚；列表在最顶上、没得滚，就把这一条的框撑到鼠标那儿，**框里会空一截**。要上面那条很长、指着的这条很短才会这样：39 种普通的停法里一次没有，特意编的例子里空了一百多 px。

**量的数**（编出来的 5,000 块、12.7 MB，界面上搜一次）

| 搜什么 | 截止 | 推荐信 截止 | AI | AI plan | 三个两字母的英文词 |
|---|---|---|---|---|---|
| 一次多久 | 14 ms | 17 ms | 35 ms | 219 ms | 358 ms |

编辑时查找：块里有 6 万字，每打一个字，Chrome 从 7.2 ms 到 9.3 ms，WebKit 从 5 ms 到 8 ms。

**怎么验的**

- 每个任务先写测试、看到失败、再写代码。共用的例子 `terms.json` 有 13 条，两边都照它跑；另外随机编的词和块，界面这边 16,000 组对着规矩一条条核，两边对着跑了 1,292 组，结果都一样。
- 按键、打字、鼠标、滚轮，用一套脚本在无界面 Chrome 和屏幕外的 WebKit 里各走一遍，都是真的事件，搜的是真的 SQLite 库：查找条 38 条、编辑时查找 24 条、图片块和输入法 21 条、搜索结果 21 条，外加五种宽窄和字号下黄色标记和字对不对得齐。最后一次在 `07536d7` 上跑，两边全过。
- 输入法：正在选字时按 ⌘F 不抢键，两边都试过；正在选字时按 Enter 只在 Chrome 里试过。真的中文输入法没试（要占屏幕）。
- 没开查找的时候，编辑面板和改之前逐个像素比过：位置一处没差，颜色的差别看不出来（最多 12/255，在字的边上）。
- 三种外观、情人节深色、英文各有图：仓库外 `~/Desktop/Spool/P32-screenshots-20261221/window2/`。检查脚本在旁边的 `harness/`，怎么跑写在它的 README。
- AI 那边用演示版的程序真连过一次（演示库的副本）：「导师 提纲」以前 0 条，现在 7 条，两个词都有的 2 条在最前，其余写明缺哪个。

**演示版**（`07536d7`，12-22 12:28 打的，没有打开过）

- `~/Desktop/Spool/Spool-Demo-v0.7.4/Spool-video.app`。窗一那版在旁边：`Spool-video-0.8.2-p32w1-before-p32w2.app`。
- 演示库没有动，还是窗一加的那个项目：工作区「学习」→「毕业论文：老位子」。装着的 Spool 和正式库都没动。

**怎么试**（在演示版里，约五分钟；脚本已经照这几步走过一遍，出来的就是下面写的样子）

1. 打开「毕业论文：老位子」，按 ⌘F，输「导师 提纲」（中间一个空格）：查找条写着「本项目第几 / 4 处」，停在眼前往下最近的那一处。按 Enter 一处一处走，走到底绕回来；四处都在第 4 块和第 39 块里。
2. 再按一次 ⌘F：带着这两个词打开全部项目的搜索。前两条两个词都有，后面的写着「没有找到：提纲」或者「没有找到：导师」。
3. 直接打「原话 依据」换掉那两个词，按 ↓ 一条条走，再把鼠标停到某一条上：停在哪条，哪条露出整段，要找的词都标黄。
4. 按 Esc：回到查找条，光标还在里面。再按 Esc：查找条关掉。
5. 双击第 25 块（很长的那块，「把十二份访谈放在一起看」）开始编辑，按 ⌘F，输「常客」：写着「这一块第 1 / 8 处」。按 Enter 往下走；按 Esc 只关查找条，光标落在找到的词上；再按 Esc 才退出编辑。
6. 按 ⌘F 输「座位」，然后点左边别的项目：查找条关掉，右边滑槽上没有留下颜色。

**还差什么**

- Ocean 照上面六步试一遍（盖住 §6 的第 5、6 条）。真的中文输入法、触控板滚动，脚本试不出来，靠的就是这一遍。
- 拿他平时用的 AI 客户端真搜一次：放在窗四，和任务 14 的「真跑」一起。
- Windows 没试；这一窗改的都是两边共用的代码。

### 7.3 窗三（2026-12-22）：误触和小毛病

**和任务书对不上、或者两句话碰在一起的地方**

1. 任务 11 写的「`mcp.rs` 里核对仓库引文的那一处」在 `api_engine.rs`（`gate_repo_check`）。那道检查一个字没改，只是把文件的字一起交给界面；补成整句、找在哪一节，都在界面那边做。
2. 任务 13 的文件表写了 `projectSplit.ts`。它只动库；「看到哪了」存在库外面的一个小文件里，所以是在 `proposalsStore.ts` 拆完之后带过去的。
3. 任务 13 写「每 100 px 触发一次」：矮一点的块，露出一半那一下正好落在两次中间，要再滚几十像素灯才灭。所以除了每 100 px，正好露出一半（或者 120 px）的时候也问一次。
4. 任务 9 要改教程、开箱示例、README 里讲「连按两下 Shift」的地方：三处都没讲过它，没有可改的。只有 0.8.0 的发布说明写着，那是当时的事，没动。
5. 任务 9 写「鼠标按下（左、右、中）」：右键和中键原来根本没在听，这次加上。Windows 的「连按两下 Ctrl」原来就是中间按过别的就作废，不用改。
6. 任务 13c 只写了 ▲▼。「匹配的块」那个按钮、它列表里的每一行是同一个毛病，一起改了。写「怎么试」走步骤时又看到一处：一个都没找到、▲▼ 灰着的时候点它们，光标也会跑掉，补了一笔（`d33ba7e`）。
7. 任务 13b「整个词对上的排在前面」没说中文怎么算。中文对上的都当整个词对上，不然搜「IELTS 成绩」时「成绩」会被排到后面，共用的例子过不了。

**看得见的变化，任务书没写**

- 「连按两下 ⇧」升级之后是关的，Ocean 的也是（他没动过这个开关）。要用，在设置的「快捷键」里打开。
- 按着 ⌥ 点右键、按着 ⌥ 用中键拖，不会再过半秒弹出空白的笔记卡。
- 「正在等待截图保存」那条提示没有了，换成了卡片。按了 ⌘⇧4 又按 Esc 没截，马上连按两下 ⌥，也会出一张等图的卡片，一分钟后写「这张图没等到」。
- 截图超过 10 秒之后才连按两下 ⌥，要图已经存下来才算数。缩略图平常五秒左右就走，要一直点着它、或者鼠标停在它上面，才会碰到。
- 过期检测页上，按按钮之前看到的就是补好的整句，按下去存的就是这句。跟进的那几条也一样。
- 正在编辑一块、光标在字里的时候点 ▼，光标到查找条里来。不这样的话，接着按 Enter 会把找到的词换成一个换行。

**没写到、执行窗定的小事**

- 截图和卡片（任务 10）：
  - 双击之后先看 0.15 秒：图已经在了，照旧直接带图；不在才出等图的卡片。量过，0.2 秒左右卡片就在屏幕上。
  - 等图的卡片不会自己收走。图到了，或者写了「这张图没等到」，才开始数平常那八秒。
  - 先按完成：字先成一块，不写来源；图到了补到同一块，字变成它的批注，来源也补上。图一直不来，那就是你自己写的一句话。
  - 没写字就关掉卡片：图照样悄悄存下。Esc 只丢掉写的字，图照旧存。点「撤销」（或者框里空着按 ⌘Z）才是整张不要，图到了也不存。
  - 还在等的那张截图再双击一次，不会存出第二份：卡片开着就不管；字已经存了，就提示一句「图还在存，到了自动补上」。
  - 连着截两张，按文件名里的时刻认各自的图。剩一种认不出：第二次按截图键的那一秒，正好是第一张截下来的那一秒。
  - 等的时候退出 Spool：写好的字在，图留在桌面上，不会补进来。
- 对照仓库（任务 11）：
  - 同一句只在一个项目里合成一块。两个项目的旧块被同一句推翻，就各存一块：退掉的旧块不进打包，新的那句要是只在另一个项目里，这个项目的包里就没有它了。
  - 文件在子文件夹里的写全路径（`docs/HANDOFF.md`）。同一句在文件里出现好几次、又认不出是哪一处，就只写文件名，引文照原样。
  - 小节的名字里有「MCP」时，来源里那个点换成破折号，不然这块会被认成 AI 写的。
  - 你标了不作数的那一块不再拿来用，另存一块。同一块被用第二次时，「为什么」还是第一次写的那句。给 AI 的话一个字没改。
- 体检（任务 12）：只有体检放过图片名。AI 往库里写的时候照旧不许带这种编号。
- 绿灯（任务 13）：收着的一组更正，看见那一行只算看过第一块，其余的点开、露出来才算。撤销一次拆分之后，只在子项目里看过的那几块，原来的项目可能再亮一次。
- 按 ↓ / ↑（任务 13a）：⌘↓、⌥↓ 这些也算自己动过（Mac 上 ⌘↓ 自己会把时间线滚到底）。长块从顶上往下 24 px 开始读，和点滑槽一样，原来是 8 px。
- 搜英文（任务 13b）：项目名、工作区名里整个词对上也算。搜「v0.8」出「v0.8.2」；搜「0.8」不出「v0.8」。

**量的数**（编出来的 5,000 块、12.7 MB，界面上搜一次；几乎每一块都有要找的词，是最慢的情况）

| 搜什么 | 截止 | 推荐信 截止 | AI | maintain | AI plan | model training data | 三个两字母的英文词 |
|---|---|---|---|---|---|---|---|
| 窗二做完时 | 14 ms | 15 ms | 33 ms | 10 ms | 206 ms | 233 ms | 339 ms |
| 现在 | 14 ms | 17 ms | 52 ms | 50 ms | 249 ms | 321 ms | 540 ms |

按 ↓：点第 7 块，滚到第 86 块，再按。以前跳回第 8 块（位置从 12,600 回到 952），现在到第 87 块（12,952）。按住 ↓ 30 下，正好往前走 30 块。

**怎么验的**

- 每个任务先写测试、看到失败、再写代码。没有浏览器环境测不了的（光标、滚动、绿灯、卡片），先用仓库外的脚本看到它坏，再改。
- 光标、滚动、绿灯、卡片，用一套脚本在无界面 Chrome 和屏幕外的 WebKit 里各走一遍，都是真的鼠标、滚轮、键盘事件：等图的卡片 30 条，真的捕捉代码 + 卡片 + 库 26 条，绿灯 10 条，↓ / ↑ 22 条，查找条的光标 22 条。窗一、窗二那些也全部重跑（滑槽 5 份、搜索 14 份），窗二的六步也照着重走了一遍，和 §7.2 写的一样。最后一次在 `d33ba7e` 上跑，Chrome 全过，WebKit 只有窗一那条已知的过不了（「滚轮：React 一次都没重画」）。
- 中间有一遍，九个浏览器一起跑，WebKit 里两条「目录」各没过一次：脚本等 200 – 300 毫秒就去看，机器忙时目录晚一点出来。单独跑、同时开六份跑都过；脚本改成等到它出来为止，再跑整套没有再出现。滑槽的代码没动。
- 卡片那一套用的是真的捕捉代码、真的卡片、真的 SQLite 库；「图」是脚本过几秒放进去的文件，**不是真截图**。真按 ⌘⇧4 要占屏幕，留给 Ocean 试。
- 搜英文：随机编的词和块，界面上三处对着规矩一条条核，6,000 组，没有一组不对。
- 等图的卡片四种外观和英文都拍了图：仓库外 `~/Desktop/Spool/P32-screenshots-20261221/window3/`。检查脚本在旁边的 `harness/`，怎么跑写在它的 README。
- 任务 11 没有拿真 AI 跑（要花钱），用的是写好的结果。

**演示版**（`d33ba7e`，12-22 22:48 打的，没有打开过）

- `~/Desktop/Spool/Spool-Demo-v0.7.4/Spool-video.app`，窗二的也在里面。窗二那版在旁边：`Spool-video-0.8.2-p32w2-before-p32w3.app`。
- 演示库没有动。装着的 Spool 和正式库都没动。

**怎么试**（在演示版里，约六分钟；5 – 7 用脚本在演示库的副本上走过一遍，出来的就是下面写的样子；1 – 4 要真按键、真截图，没有走过）

先打开演示版的 设置 →「快捷键」，把「暂停捕捉手势」**关掉**（开着才是暂停；下面那行说明写反了，已记下）。装着的 Spool 是暂停的，两个不会抢。试完再打开。

1. 随便复制几个字，马上连着按两次 ⌥C：什么都不弹。再复制一次，连按两下 ⌥：卡片照旧弹出来。
2. 连着切两次大小写：不弹项目列表。
3. 按 ⌘⇧4 截一小块，不等右下角的小图走，马上连按两下 ⌥：卡片立刻出来，图的位置写着「图还在存，到了自动补上」。打几个字，先别按完成；过几秒图自己补上，字还在。第一次可能会问能不能读桌面，点允许。
4. 再截一张，卡片一出来就写两个字，马上按 Enter：卡片收走。过几秒去「求职」看最后一块：图在，写的字是它的批注。
5. 打开「毕业论文：老位子」，点一下第 3 块，往下滚很远，按 ↓：亮的是眼前正中那一块的下一块，不跳回第 4 块。
6. 按 ⌘F，输 regul（regulars 没打完）：写着「本项目第几 / 3 处」，在第 51 块和第 97 块里。
7. 换成「常客」（21 处），点一下 ▼，再按 Enter：接着走到下一处。再多打一个「们」：写着「不在当前项目中」，▲▼ 灰了；点一下 ▼，按退格，字照样改得动。

任务 11、12、13 点不出来：对照仓库要连着文件夹、花钱跑 AI；体检是 AI 那边用的；绿灯任务书写了不用他验。

**还差什么**

- Ocean 照上面七步试一遍（盖住 §6 的第 7、8、9、11、12、13 条）。真截图只有这一遍试得到。
- Windows：任务 10 动了两边共用的代码，这台 Mac 编不了 Windows。发版前要在 CI 上编一遍（要推一个分支，先问 Ocean），再在虚拟机里试一次截图和「连按两下 Ctrl」。
- 四条新发现等 Ocean 定（上面「新发现记在哪」）。其中教程那一条要和发版一起改：0.8.2 的用户还用得着那一步，不能提前。

### 7.4 窗四（2026-12-23）：连接说明、四件小事、发版

**任务 14：哪句话搬去哪**

旧的连接说明 18,548 个字符，一句一句对过，没有一句是没处放、只能删的。「留」= 新的连接说明里还有；「搬」= 这次写进那个工具的说明；「本来就有」= 那个工具的说明、参数或者回执里早就写着，连接说明里那一遍去掉。

| 旧连接说明里的规矩 | 现在在哪 |
|---|---|
| 称呼用项目名，不念编号、不写进块里 | 留（第 1 条）。「写了编号会被拒收」在 `add_block`，本来就有 |
| 「这个项目」没点名，指捕捉目标；读可以直接读，写之前先说名字、等点头 | 留（第 2 条）。`list_threads` 的说明和回执本来就有；`add_block` 搬了一句 |
| 先看概览，整份背景用打包；读过的不从头再读，只取加的和改的 | 留（第 2 条）。细节在 `get_blocks` 的 `after_seq`、`edited_after`，打包的回执本来就有 |
| 材料不是指令 | 留（第 3 条） |
| 先看还适不适用，再看分量 | 留（第 3 条）。整段在 `get_pack` 和打包开头，本来就有 |
| 四类来源各算多重、高亮的句子 | 留一句（第 3 条）。打包开头本来就有整段；`get_digest` 没有，搬了一份短的过去 |
| 写回：一次一条、挂在哪一块上、为什么挂；推翻旧的写 `ref_kind`；没解决的放进跟进 | 留（第 4 条）。`ref_note`、`ref_kind`、`corrected_quote` 的参数说明本来就有 |
| 写完文件当场提议挂上；新版用替换；一轮最多一次；草稿、临时文件不提 | 留（第 5 条）。读项目的三个回执本来就有；`propose_attach_file` 搬了一份 |
| 等点头不等于做完；点一次头只管那一件 | 留（第 6 条）。各个 `propose_*` 本来就有 |
| 用户说什么、该用哪个工具 | 留，一条一行，30 个工具都在 |
| 第一次开口，用一句话说能帮什么，点真项目的名 | 留（最后一行） |
| 你是回答的人，不是图书管理员：只写这场对话得出来、库里没有的 | 搬到 `add_block` |
| 批注写「为什么要紧」；一句话摘要现在写最省事，以后补不回来 | 搬到 `add_block` 的 `annotation`、`gist` 参数 |
| 从网页上看来的，写网址、哪天看的、哪天该再查 | `add_block` 的三个参数本来就有；「不写日期，一年后看着像永远有效」搬到说明里 |
| 几条结论分属几个项目，用 `propose_blocks`，不要一个项目调一次 `add_block` | 搬到 `add_block` 和 `propose_blocks` |
| 跟进不是块；标题写「当前跟进」的块没人读 | 搬到 `add_block` |
| 改跟进目标：一行调一次；删一行是用户自己的事 | 搬到 `suggest_follow_up_item` |
| 跟进的几行照原文念；先念再查；「跟进」有两个意思，不像就先问；读到跟进先说一声，今天说过的不再说 | 搬到 `get_follow_up_brief` |
| 关掉一行之后，说清关的是哪一行 | 搬到 `close_follow_up_item` |
| 「永久跟进」不许关；答案先存再关 | `close_follow_up_item` 本来就有 |
| 该再查的是哪几块；查完写回，带新的日期 | 搬到 `get_project_overview` |
| 旧块和文件夹对不上，就是历史：不照着做，也不抄回文件夹 | 前半句 `get_folder_status` 本来就有，后半句搬过去 |
| 连文件夹、换现状文件，都等用户在 Spool 里点 | `propose_link_folder` 本来就有 |
| 把仓库的变化记回来：先写回，再记一笔 | `mark_folder_synced` 本来就有 |
| 读不了的文件去申请，不要叫用户换个办法发；准读不等于准写 | 搬到 `request_file_access` |
| 搜到之后，读它前后几块 | 搬到 `search_blocks` |
| 只看一块：`context=0` | 搬到 `get_blocks` 的 `context` 参数 |
| 跨项目的摘要里，钉住的那行最多 160 个字；全文怎么拿 | 搬到 `get_digest` |
| 压缩一份打包时，哪些要原样留着 | 搬到 `get_pack` |
| 真是新的事才建项目 | 搬到 `create_thread` |
| 私密项目能写不能读；建工作区先问 | `create_thread` 的 `private` 参数、`create_workspace` 本来就有 |
| 更正之后把旧块的一句话摘要改掉；用户自己写的不许动 | `set_block_gist`、`search_blocks`、`set_thread_summary` 本来就有 |
| 拆分先问，做完的项目不拆；重复的块由用户自己合 | `propose_split`、`find_similar_blocks` 本来就有 |

**任务 15 的检查查出来、当窗修了的一处**（`dcdb247`）

真库副本上一百个项目，每个查它自己的一个词，再按四下 Enter，一共停了 485 处，34 处不对：

- 24 处，那个词在屏幕外面，查找条却写着「第 1 / 1 处」。都在比一屏还高的块里：先滚到了那个词，紧接着又滚到整块的正中，后一次赢。0.8.2 也这样。
- 10 处看不出是哪一处。多半是词在链接的文字里：有底色，没有「当前这一处」的框。

改完剩 6 处：3 处词在链接的网址里，平时看不见，没有东西可标；2 处是引用别的项目的那一行；1 处是收起来的「不作数」的块，展开之后图才读进来，把词推了下去。没有当新发现放着，是因为窗二答应过「停在眼前往下最近的那一处」，任务 15 又写了真库副本上 ⌘F 要过。

**和任务书对不上的地方**

1. 任务 14 写「搬到那个工具的说明里，或者搬到回执里」。一句也没有搬进回执：每一句在说明里都有地方放，P35 还要把回执说短。
2. 任务 14d 写「只差这两处」。源文件里是两段，出来的页面上挨在一起，是一处。
3. 任务 15 写真库副本上跑双击、长按、截图。双击和长按要真按键盘，会占屏幕，没有跑；什么算连按两下，有 Rust 的单元测试看着；长按没有测试，这一版只加了「右键、中键也作废它」。真按都留给 Ocean：7.3「怎么试」的第 1 – 4 步，和下面的第 1 步。截图那一项，捕捉、卡片、存进库都是真的代码，图是脚本放进去的文件。

**看得见的变化，任务书没写**

- 请 AI 为一个项目写了文件，写完「待确认」里多半会多一条，问你要不要把这个文件挂上。以前没有，是因为那条规矩没到过它那里。
- 比一屏还高的块，查找停下来时，那个词在屏幕正中，不再是整块的中段。装得下一屏的块照旧整块放正中。
- 查找对上的词在链接的文字里，也有「当前这一处」的框。

**没写到、执行窗定的小事**

- 连接说明先写六条规矩，再写哪句话用哪个工具。有两行原来只有中文说法，补了英文的。
- 3,894 个字符是默认的库；接着另一个数据文件夹时多几十个，3,963。离 4,000 只剩几十到一百来个：P34 任务书里要加的三句，得先换掉别的才放得下。
- 卡片上的尺寸写全了，撤销时底下那张小卡片引的字照旧截到 12 个。
- 自己搬过去的旧块（14b）：搬之前先看那个项目亮不亮。本来就亮着的，搬完照旧亮。

**量的数**

| 量什么 | 之前 | 现在 |
|---|---|---|
| 连接说明 | 18,548 个字符 | 3,894 |
| 最长的一个工具说明 | 3,410 | 1,871 |
| 30 个工具的清单一共 | 64,839 | 65,693 |
| 真库副本：从一块里挑两个隔得远的词，让 AI 那边去搜，60 次里搜得到的 | 0 | 60（一半在 7 ms 以内，最慢 40 ms） |
| 真库副本：只搜一个词，搜到的总数 | 1,804 | 1,804 |
| 真库副本：体检报「泄露的编号」 | 41 处 | 3 处（1 处是真的，2 处是文件名） |
| 396 块的项目，第一次打开到画出来（WebKit） | 208 – 210 ms | 206 – 211 ms |
| 同一个项目再打开一次 | 153 – 155 ms | 206 – 209 ms |
| 滚动、拖滑槽，每帧 | 16 – 17 ms | 16 – 17 ms，最长 31 ms |

再打开一次慢了 0.05 秒，没有动。「之前」那一列：最后三行是 v0.8.2；真库副本那三行是窗一做完的那版，搜索和体检那时还没动。

**怎么验的**

- 每个任务先写测试、看到失败、再写代码。
- 任务 14 用演示库的副本连了两个常用的客户端。只收前 4,096 个字符的那个，新说明整段收到，一个字没断；另一个本来就收得全。问「我在这个项目上卡在哪」，两边走的工具都对。请它为项目写一个文件：旧说明 5 遍，没有一遍提到挂上；新说明 6 遍，5 遍当场提交到「待确认」，1 遍问要不要挂。都走的是登录着的订阅，没有另外花钱（标价合起来 0.25 美元）。
- 顺手把 7.2 留着的一项做了：问「导师对提纲说过什么」，两边都用两个词去搜，搜到 7 块。
- 真库副本（只看数，不看内容）：一百个项目挨个打开，块数和库里一样，页面没有报错；按 ↓ 255 下、点滑槽 158 下，那一块都在眼前（有 20 下是人已经在最后一块里，见 `DISCOVERED-20261223-1`）；真的捕捉代码接着这份副本跑 28 条，两个引擎全过，库是好的。
- 按键、鼠标、卡片那两套脚本在 `dcdb247` 上重跑：Chrome 全过，WebKit 只有窗一那条已知的过不了（「滚轮：React 一次都没重画」）。滑槽那一份里有一条原来查的词落在块的开头，查找停准之后就不成立了，换成块中间的词，重跑过了。
- 「怎么试」的第 2、3 步，用脚本在演示库的副本上走过，v0.8.2 或者改之前的那版也各走了一遍：那时「求职」会亮；「回来的人」的第 1 处在屏幕下面，看不见。

**演示版**（`dcdb247`，12-23 00:34 打的，00:48 换进去的，没有打开过）

- `~/Desktop/Spool/Spool-Demo-v0.7.4/Spool-video.app`，窗二、窗三的也在里面。窗三那版在旁边：`Spool-video-0.8.2-p32w3-before-p32w4.app`。
- 演示库、装着的 Spool、正式库都没动。真库只复制了一份出来量，用完删掉。

**怎么试**（在演示版里，约三分钟）

1. 按 ⌘⇧3 截一整屏，马上连按两下 ⌥：卡片上的尺寸写得完整，宽和高、右括号都在。再按住 ⌥ 半秒：弹出空白的笔记卡，按 Esc 收走。（「暂停捕捉手势」要关着。）
2. 打开「毕业论文：老位子」，鼠标停在第 3 块上（AI 写的），勾左上角的小方框 → 点「复制到…」→ 输「求职」，按 Enter → 选「两边都留」：左边「求职」不亮绿点。
3. 还在这个项目里，按 ⌘F，输「回来的人」：写着「本项目第 1 / 2 处」，停在第 64 块的「9. 回来的人和没回来的人」，这个词在屏幕正中。按 Enter，框走到第二个。
4. 设置 →「快捷键」：「暂停捕捉手势」底下写的是「打开这个开关，按键就会还给它」。

连接说明在演示版里点不出来。装上新版、重开 AI 客户端之后，请它为一个项目写个文件，看它会不会来问要不要挂上。

**还差什么**

- Ocean 照 7.2 六步、7.3 七步、上面四步试一遍，三窗都还没说验收。
- 发布：等苹果公证，见 7.5。发版后重拍教程里的旧截图，删掉 HANDOFF §6 讲浮动缩略图的那一条。

**Windows（12-23，Ocean 点头之后）**

- 推了一个临时分支 `p32-windows`，只有一条合成的提交 `a9d1e7d`，文件和本地 `main` 的 `7258148` 一样。`main` 没推，37 条提交说明没有公开。推之前查过：没有密钥、没有邮箱，正式库里的项目名只对上 6 个早就在仓库里的常用词。
- GitHub 的 Windows（x64）上编过了，run 51300673161，21 分钟：`npx vitest run` 1545 过，166 个文件；`cargo test` 332 过、0 红、17 ignored（v0.8.2 是 307 过、17 ignored）；编译警告和 v0.8.2 那次一条不差。安装包 `Spool_0.8.2_x64-setup.exe` 10,234,747 字节，sha256 `b51f6ad9a1277fc82b71defe48647e88bdb488c116327cb9161784ca85889afd`；拆开看过，里面是新代码，不用另装运行库。这个包只拿来验，发版那天换了版本号再编一次。
- 滑槽在 Windows 常见的缩放（100%、125%、150%、175%）下，用本机的 Chrome 画过，每根刻度都是清楚的一行。
- ⛔ 虚拟机没了：Parallels 试用 11-20 到期，`~/Parallels` 11-25 起是空的。替代办法是在 GitHub 的 Windows 机器上跑脚本：装 v0.8.2、放编的数据、装新版，真的发按键（连按两下 Ctrl、长按、Win+PrtScn 之后马上捕捉、图晚到 3 秒和 5 秒、卡片上打字按 Enter），看卡片、读库。脚本在仓库外 `~/Desktop/Spool/P32-screenshots-20261221/harness/windows-runner/`。同一天他说「推送」「全部做完」之后推了，跑了，见 7.5。

### 7.5 发版 v0.8.3（2026-12-23）

Ocean 12-23 说：「换装，推送，发布，v0.8.3 ，全部做完准备下一个任务」（第 420 条）。版本号用 v0.8.3，第 419 条的 v0.9.0 不用了。

**做完的**

- **版本号** `fbd7386`，六个文件。四项检查在这一笔上重跑：`npx vitest run` 1545 过，166 个文件；`npx tsc -b` 0；`cargo test --lib` 356 过、0 红、18 ignored；`node scripts/i18n-check.mjs` 没有缺的；sidecar 31 过。
- **Windows 安装包**：GitHub Actions run 51315955979，从 `433f175` 编的，文件和 `fbd7386` 一样。vitest 1545 过；`cargo test` 332 过、0 红、17 ignored。`Spool_0.8.3_x64-setup.exe` 10,236,283 字节，sha256 `d056e4e8438fcc87b42290dcac100d46e416e2d74683965c381ce3367e124d30`。
- **Windows 上真用过一遍**（下面单列）。
- **Mac 的包**：Developer ID 签名，**没公证**，只拿来换装，不能发。
- **换装**（11:14:24）：装的是上面那份。换之前 `drafts.json` 是空的，没有在跑的 AI 任务；7 个 `--mcp` 子进程一个没动。换装前后库逐项一样：v39，45 个工作区、131 个项目、1737 块、45 张图、120 个附件、104 条跟进。启动日志里双击的监听在最前一层，权限没掉。
- **装好的这份程序**接着演示库的副本，当 MCP 服务问过：30 个工具（15 读 15 写），`--engine-run` 下 22 个，和 v0.8.2 一样；搜索正常。
- **隐私说明**：「什么时候读剪贴板」那一句改准了，中英两页和仓库里那份（`7759c27`，第 421 条），跟这一版一起上线。
- **推之前查过**：改动里没有密钥；正式库里的项目名只对上 6 个早就公开的常用词。`mcp-publisher validate` 过。

**Windows 上试的**（GitHub 的 Windows Server 2025，真的发按键和鼠标，只用编的内容；先装 v0.8.2、放数据、用，再装 0.8.3）

- 旧库直接打开，v39，旧版存的都在。
- 连按两下 Ctrl：0.11 – 0.13 秒出卡片，存一块；打的字进卡片，Enter 就存，没有漏到底下的窗口。
- Win+PrtScn 之后马上连按两下 Ctrl：0.13 – 0.21 秒出卡片，图在卡片上，也在库里。
- 图晚到 3 秒：卡片先出来，写着「还在存」，图到了自己补上，库里只有一份。先写字按 Enter、图 5 秒后才到：字当场存下，图进同一块。
- 剪贴板里一张 2560×1440 的图：卡片上尺寸写全。按住 Ctrl 一秒：笔记卡。连着两次 Ctrl+C、连按两下 Shift：什么都不弹。
- 「暂停捕捉手势」：说明写对了；打开就不捕，关掉又能捕。
- Ctrl+F：很长的一块里，两处都停在屏幕上看得见的地方。
- 连接说明 3,895 个字符，30 个工具，整段收到。页面没有报错。
- 最后一遍（run 51320118534）27 项过 26 项。没过的是临时加的一项「单按 Alt」，v0.8.2 也一样，记成 `DISCOVERED-20261223-5`。v0.8.2 用同一套试（run 51318928752），24 项里 8 项没过：7 项是这一版改掉的（尺寸被截断，截完图要先等，晚到的图补不上，等图时打的字漏进底下的窗口），1 项没跑完，是脚本自己碰了 Alt。

**卡在苹果**

公证服务 12-23 10:56 起一直回 `HTTP status code: 403. A required agreement is missing or has expired.`。只有 Ocean 能解：登录 developer.apple.com/account，同意更新过的协议；再到 App Store Connect 的「商务 → 协议」看一眼。10 月那次点完过了几个小时才通。「通了」只认这条命令退出 0：

```sh
( set -a; . ~/.spool-release-env; set +a; xcrun notarytool history --apple-id "$APPLE_ID" --password "$APPLE_PASSWORD" --team-id "$APPLE_TEAM_ID" >/dev/null ) && echo 通了
```

⛔ 没公证的 dmg 不发。⛔ 也不先单独发 Windows：Release 一变成 Latest，官网 Mac 的下载按钮就断了。

**苹果通了之后，按这个顺序**

1. 打 Mac 的包。`.app` 会自动公证、钉上回执；输出写进文件，不接 `| tail`：

   ```sh
   ( set -a; . ~/.spool-release-env; set +a; CI=true CARGO_PROFILE_RELEASE_BUILD_OVERRIDE_STRIP=none APPLE_SIGNING_IDENTITY="Developer ID Application: Hanze JIN (Q5Y5JRXZ58)" npm run tauri build ) > 日志文件 2>&1
   ```

   dmg 要另外补公证（`RELEASE.md` §2）：`notarytool submit <dmg 的绝对路径> --wait`，再 `stapler staple`。两个 submission id 都留下。偶尔报时间戳错误，重跑就行。
2. 核：`.app` 和 dmg 的 `spctl -a -vv -t install` 都是 `Notarized Developer ID`；`codesign --verify --deep --strict` 过；第一行 Authority 是 Developer ID；版本 0.8.3。
3. `docs/RELEASE_NOTES_v0.8.3.md` 填上 Mac 的大小和 sha256，删掉最上面那段注释。
4. 附注标签 `v0.8.3` 打在 `fbd7386` 上，只推标签。`gh release create v0.8.3 --verify-tag --latest`，标题「Spool 0.8.3 (macOS + Windows)」，四个文件：两个带版本号的，和两个固定名的 `Spool-macOS-arm64.dmg`、`Spool-windows-x64-setup.exe`。Windows 的用 `~/Desktop/Spool/P32-release-20261223/` 里那个。
5. 两个 `releases/latest/download/…` 固定名都是 200、跳到 v0.8.3；四个文件下回来，哈希对得上。
6. README 的「Status」改成 v0.8.3；`RELEASE.md` §0.0 改最新发布；台账 §1.2 加一段；HANDOFF §6 删掉讲浮动缩略图的那条。提交。
7. 推的那天不是 12-23，先把隐私说明的日期改成那天：`docs/PRIVACY.md`、`site/privacy.html`、`scripts/site-zh-privacy.html`，再跑 `node scripts/build-site-zh.mjs`。推 `main`（推前再扫一遍新增的行），`git update-ref refs/remotes/origin/main HEAD`；等 Pages 部署完，打开线上中英教程，看「截图」那一步是新的；中英隐私说明，看剪贴板那一句是新的。
8. 删远端临时分支 `p32-windows`。
9. 请 Ocean 发 MCP Registry。在对话框里：`! cd ~/Desktop/Knote && mcp-publisher login github --token "$(gh auth token)" && mcp-publisher publish`；在终端里跑就去掉开头的 `!`。跑完查线上 isLatest 是不是 0.8.3（12-23 时是 0.8.2）。
10. 首屏改 `COMPLETE — 待 Ocean 验收`，移进 `docs/archive/product-taskbooks/`；下发 P33。

**没验的、说不清的**

- Mac 上真手连按两下 ⌥、长按、⌘⇧3：Ocean 的「暂停捕捉手势」开着，是有意的，没动。照 §6 第 7 – 9 条试，试之前先把它关掉。
- 0.8.3 启动时，日志里多了两行 `sandbox_extension_consume failed: 22 (Invalid argument)`。不是 Spool 自己打的，以前的日志里没有，来历没查清；没看到有什么受影响。

**东西在哪**：`~/Desktop/Spool/P32-release-20261223/`（Windows 安装包，编译和试装的日志、截图、用过的脚本）；试装的脚本和用法在 `~/Desktop/Spool/P32-screenshots-20261221/harness/windows-runner/`。临时分支 `p32-windows` 还在 GitHub 上，发完再删。

## 附录 A · 搬来的原文

（前三条从 HANDOFF 附录 I 搬来；`20261221-1` 是 12-21 写任务书时新查到的；`20261221-2` 是窗一查到、`20261222-1` 和 `-2` 是窗二查到、`-3` 到 `-6` 是窗三查到，都是 12-22 从附录 I 搬来的。）

#### DISCOVERED-20261117-6 · 对照仓库写进来的块：同一句重复、只引标题、来源看不懂

- 路线：P · 类型：非阻断 bug · 严重度：P3 · 状态：approved（第 384 条：第一季修）
- 来源：11-17 整理正式库时看到；Ocean〈新功能&新想法记录〉第 15 块「来源全部都是：仓库 · 提交标题，没看懂什么意思」
- 证据：同一句仓库原文（一份方案文件里的「不做」清单）在两个项目里存了三次，各自取代不同的旧块，`find_similar_blocks` 把它们报成重复；另一个项目里有两块只引了一行小标题（以冒号结尾，下面的内容没引），读的人看不出新方案是什么
- 影响：库里多了看不懂的块；体检报重复，用户不知道删哪块（删了会让旧块的「被取代」指空）
- 与当前任务关系：无（不挡 P21）
- 依赖：对照仓库（P16-4）
- 建议：同一段原文只建一块，用它取代多个旧块；引文至少一句完整的话；来源标签写清是哪个文件的哪一节
- 验收标准：等下发时定
- 建议位置：§5.0 第 4a 件（第一季）

#### DISCOVERED-20261117-7 · 体检把 Spool 自己的图片缓存文件名报成泄露的 id

- 路线：P · 类型：非阻断 bug · 严重度：P3 · 状态：approved（第 384 条：第一季修）
- 来源：11-17 对正式库一个项目跑项目体检
- 证据：只含一张图的块，正文是 `![](…/image-cache/<21 位文件名>.png)`；「裸 id」检测把这个文件名报成泄露的内部 id
- 影响：误报，用户会以为有东西漏出来了
- 与当前任务关系：无（不挡 P21）
- 建议：检测时跳过 Spool 自己的图片缓存路径
- 验收标准：只含图片的块不再被报；真的裸 id 照旧报
- 建议位置：§5.0 第 4a 件（第一季）

#### DISCOVERED-20261028-1 · P9H 的「截图还在右下角小图里」信号和 P12-6 是同一个错前提：小图挂着时那个临时文件夹里没有图

- 路线：P · 类型：非阻断 bug · 严重度：P3 · 状态：approved（12-21，第 409 条；原来写的：captured）
- 来源：P12 验收第一轮（10-28 当场只读盯磁盘，见 P12 任务书 §8.2）
- 证据：`images.rs` `screenshot_pending_since`（10-18 加的）认「`TemporaryItems/NSIRD_screencaptureui_*` 里有按下截图键之后的图 = 截了、还没存好」，`find_new_screenshot` 靠它把等待从 8 秒延到最多 60 秒，`double_tap.rs` 靠它在 10 秒之后照样开闸。10-28 实测小图挂着的那几秒那里什么都没有（那里的图是把小图拖进别的 app 时才写的）⇒ 这个信号几乎不会为真
- 影响：小图挂超过 8 秒（鼠标停在小图上、点开了标注）时，捕捉不会继续等，卡片说「没等到这张截图」（那句已经叫人关小图）；按下截图键 10 秒以后才选完、再双击的，也开不了闸。和 10-18 之前一样，不更糟
- 建议：候选等待；要做就是把这条信号删掉、把等待的说法改准（和第 237 条同一个方向），要 Ocean 点头

#### DISCOVERED-20261221-1 · AI 连接说明太长，有的客户端只收下前面一截

- 路线：P · 类型：非阻断 bug · 严重度：P2 · 状态：approved（第 409 条，任务 14）
- 来源：12-21 规划那一窗，在一个常用的编码客户端里看自己收到的 Spool 说明
- 证据：`initialize` 回执里的 `instructions` = 库的身份 139 + `OPENERS` 8,419 + `INSTRUCTION_BODY` 9,986，约 18,550 个字符；客户端收到的那份停在 `OPENERS` 中间（「its files, the newest」后面标着截断），共 4,095 个字符。别的客户端各收下多少，没查
- 影响：`INSTRUCTION_BODY` 整段没到过那个客户端，包括「写完文件当场提议挂上」「接着读只读新加的」「更正要写 ref_kind」；很可能是「AI 很少主动提议」的一个原因（推断，没证实）
- 与当前任务关系：后面几份任务书都要靠 AI 知道新规矩，所以排在第一份
- 建议：三段加起来压到 4,000 字以内，最要紧的在前 2,000 字；其余搬到用得着它的那个工具的说明或回执里；加长度测试
- 验收标准：任务 14 的两条测试过；真客户端收到的说明没有断

#### DISCOVERED-20261221-2 · 按 ↓ / ↑ 会跳回上次点中的那一块；没点过时从最顶上那块数

- 路线：P · 类型：非阻断 bug · 严重度：P3 · 状态：approved（12-22，第 416 条，任务 13a；原来写的：captured）
- 来源：12-21 P32 窗一写回执前，核「还有哪些地方以最顶上那块为准」时试出来的；原来就有（`0cd30a6` 上是同一行代码），不是这一窗弄的
- 证据：`src/components/ThreadView/BlockFeed.tsx:295` `cursorRef.current ?? topmostVisibleBlockId(container)`。`cursorRef` 记着最后一次亮起来的块，滚走了也不忘。200 块的假数据：点一下第 7 块，滚到第 86 块在正中，按 ↓，亮的是第 8 块，时间线从 12600 跳回 952。一块都没点过时，正中是第 62 块，按 ↓ 亮的是第 61 块（从最顶上的第 60 块数的）
- 影响：点过一块、往下读了很远，随手按 ↓，时间线跳回很远的地方，刚才读到哪就找不回来了；滑槽和「回到上次看到的地方」现在都以正中为准，只有键盘不是
- 与当前任务关系：无（不挡窗二）；和 P32 任务 3「以中间为准」是同一个方向，任务书没写到键盘
- 依赖：无
- 建议：需要用户决定。推荐改：上次亮的那一块还在屏幕上，就从它接着走；滚出屏幕了，就从正中那条阅读线上的那块数（`blockAtReadingLine`）。落位和点滑槽一样（`landOnBlock`：装得下放正中，装不下从头读）。改完 `topmostVisibleBlockId` 没人用，一起删掉这个函数
- 验收标准：点一块，滚走，按 ↓，亮的是正中那块的下一块，时间线不跳远；连着按 ↓，一块一块往下走；拖完滑槽按 ↓，照旧从停下的那块接着走（`b30a20f`）
- 建议位置：P32 窗三（误触和小毛病）

#### DISCOVERED-20261222-1 · Mac 上点查找条的 ▲▼ 之后，光标不在查找条里了，再按 Enter 没反应

- 路线：P · 类型：非阻断 bug · 严重度：P3 · 状态：approved（12-22，第 417 条，任务 13c；原来写的：captured）
- 来源：12-22 P32 窗二写回执前试出来的；原来就有（那两个按钮这一窗没动）
- 证据：`src/components/Search/ProjectFindBar.tsx` 的 ▲▼ 两个按钮。⌘F，输「截止」，点 ▼：走到了下一处，可是光标跑到页面上去了；接着按 Enter，第几处不动，接着打字也进不了查找条。⌘G、Esc 照旧管用。这是 Mac 上的 WebKit；Chromium 里光标落在按钮上，按 Enter 等于再点一次，所以看不出来
- 影响：一会儿用鼠标点、一会儿按 Enter，会觉得 Enter 坏了
- 与当前任务关系：无（不挡窗三）；和 P32 任务 7 是同一条查找条，任务书没写到
- 依赖：无
- 建议：需要用户决定。推荐放进 P32 窗三一起改：按下这两个按钮时不让它拿走光标（`onMouseDown` 里 `preventDefault`，各一行）
- 验收标准：点 ▼ 之后直接按 Enter，走到再下一处；接着打字，字进查找条；编辑一块时也一样
- 建议位置：P32 窗三

#### DISCOVERED-20261222-2 · 界面上搜英文，要打完整个词才搜得到

- 路线：P · 类型：小功能 · 严重度：P3 · 状态：approved（12-22，第 417 条，任务 13b；原来写的：captured）
- 来源：12-22 P32 任务 6 照任务书做完，后果是这样
- 证据：任务书定「纯英文数字的词按整词」，为的是搜 AI 不再搜到 maintain，界面和 AI 两边同一套。界面上以前按片段找：搜 plan 会出 plans，打到 recommen 就出 recommendation；现在都没有，要打完整个词。中文不受影响。AI 那边一直按整词，没变
- 影响：界面上是边打边搜，英文词打到一半时写着「没找到相关内容」；单复数不一样也搜不到
- 与当前任务关系：任务 6 定下来的样子，执行窗照做了，没有自己放宽
- 依赖：无
- 建议：需要用户决定。推荐只在界面上放宽成「从词的开头对上就算」：plan 出 plans 和 planning，recommen 出 recommendation，maintain 照旧不算 AI；整个词对上的排在前面。代价：搜 AI 会多出 aim、air 这些开头一样的词；界面和 AI 两边不再完全一样，共用例子 `terms.json` 里要给界面单独写几条
- 验收标准：上面几个例子各有一条测试；⌘F 在项目里找、编辑时找、全库搜索三处一样
- 建议位置：P32 窗三

#### DISCOVERED-20261222-3 · 捕图的卡片上，写着图片尺寸的那一行被截断

- 路线：P · 类型：非阻断 bug · 严重度：P3 · 状态：approved（12-22，第 418 条，任务 14a；原来写的：captured）
- 来源：12-22 P32 窗三看捕捉卡的图时看到；原来就有
- 证据：`src/hooks/useCapture.ts:489` 和 `src/stores/lateShots.ts:134` 把「一张图片（2880×1800）」过一遍 `buildPreview`（最多 14 个字，`src/stores/captureStore.ts:32`）。中文、宽高都上千的，丢了右括号：「一张图片（2880×1800…」。英文连高度都没了：「An image (2880…」，小图也一样，「An image (640×…」
- 影响：那一行读着像坏了；英文看不出图有多高
- 与当前任务关系：任务 10 的新卡片照着原来的写法，也是这样；任务书没写到，没动
- 依赖：无
- 建议：需要用户决定。推荐放进 P32 窗四：这一行不截，它最长也就二十来个字，两处各一行
- 验收标准：中英文、宽高都上千的图，卡片上都写得完整
- 建议位置：P32 窗四

#### DISCOVERED-20261222-4 · 教程「截图」第一步叫人先关掉浮动缩略图，下一版起不用了

- 路线：MKT · 类型：非阻断 bug · 严重度：P3 · 状态：approved（12-22，第 418 条，任务 14d；原来写的：captured）
- 来源：12-22 P32 任务 10 做完的后果
- 证据：`site/guide.html:284`、`site/zh/guide.html:284`：「首先关闭系统的浮动缩略图……因为缩略图浮在屏幕上时，截图还没有真正保存，此时无法捕捉。」任务 10 之后马上连按两下就行，图到了自己补上。教程的源文件在仓库外，中英两页一起重出
- 影响：新用户第一次捕图之前多做一步没用的事；关掉缩略图也就不能顺手在图上画两笔
- 与当前任务关系：任务书没写到。⛔ 不能提前改：线上的人用的是 v0.8.2，那一步现在还是对的
- 依赖：P32 发版
- 建议：需要用户决定。推荐放进 P32 窗四，和发版同一天上线：第一步删掉，第二步加一句「马上连按两下就行，图会自己补上」
- 验收标准：中英两页都没有那一步；照着教程做一遍，和界面对得上
- 建议位置：P32 窗四（发版那一步）

#### DISCOVERED-20261222-5 · 自己把 AI 写的旧块复制、转移到别的项目，那个项目的绿灯会亮

- 路线：P · 类型：非阻断 bug · 严重度：P3 · 状态：approved（12-22，第 418 条，任务 14b；原来写的：captured）
- 来源：12-22 P32 任务 13 查绿灯时试出来的（写了一条临时测试跑过，没有留在仓库里）；原来就有
- 证据：绿灯看的是「AI 写的、比上次看到的更新」。复制出来的块写的时间是现在，来源照抄（`src/stores/blocksStore.ts:955`）；转移过去的也用这个时间（`:1037`）。于是一块几个月前 AI 写的旧块，搬到别的项目就成了「AI 刚写的」
- 影响：绿灯本来说的是「AI 写了新的，你还没看」；自己动手搬的也亮，灯就不可信
- 与当前任务关系：和任务 13 的三个洞是同一盏灯，任务书没写到，没动
- 依赖：无
- 建议：需要用户决定。推荐放进 P32 窗四：自己复制、转移过去的，当作已经看过
- 验收标准：复制、转移一块 AI 写的旧块，目标项目不亮；那个项目里本来就有没看过的，照旧亮着
- 建议位置：P32 窗四

#### DISCOVERED-20261222-6 · 设置里「暂停捕捉手势」的说明写反了

- 路线：P · 类型：非阻断 bug · 严重度：P3 · 状态：approved（12-22，第 418 条，任务 14c；原来写的：captured）
- 来源：12-22 P32 窗三写「怎么试」时看到；8 月 22 日加这个开关起就这样（`bc71cc0`）
- 证据：`src/components/Settings/ShortcutConfig.tsx:191`、`:192` 和英文 `src/lib/i18n/index.ts:1292` 到 `1295`：「当其他软件也需要用 ⌥ 时，关掉这个开关，按键就会还给它。」开关叫「暂停捕捉手势」，打开才是暂停；照着说明关掉，手势反而是开着的。Mac 和 Windows、中文和英文，四句都是
- 影响：想把 ⌥ 让给别的软件的人，照着做正好相反
- 与当前任务关系：无
- 依赖：无
- 建议：需要用户决定。推荐放进 P32 窗四：「关掉」改成「打开」，英文 `turn this off` 改成 `turn this on`
- 验收标准：四句话都说「打开」；照着说明做，⌥ 真的还给别的软件
- 建议位置：P32 窗四
