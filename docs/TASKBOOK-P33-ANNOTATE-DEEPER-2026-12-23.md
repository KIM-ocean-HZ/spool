# 产品任务书 P33 —— 批注做深（计划二）

> **状态：ACTIVE**（2026-12-21 写成草稿；2026-12-23 在 `fbd7386`（v0.8.3 的代码）上重核，当天下发，HANDOFF 第 420 条）。HANDOFF §5.0 第 5 件。做到哪一窗看 §7。§4 有三样是替 Ocean 选的，他看过没说不行，就照着做。开工那一窗离 12-23 超过一周，先把 §0.2 再核一遍。
>
> **唯一交付**：同一份材料上能连着批几处，看得出是一组；捕捉弹窗里看得见存到哪个项目，一步改对；捕捉一句时能不能把全文一起存下，先出一张表，行的再做。
>
> **来历**：六份计划里的第二份。并进来的：P24、P25 两份草稿（12-21 已归档，首屏 SUPERSEDED），`DISCOVERED-20261113-2`、`DISCOVERED-20261113-3`、`DISCOVERED-20261117-3`，《新功能&新想法记录》第 17、29 条。任务 2a – 2c 是 P32 窗四查出来的三件小事（`DISCOVERED-20261223-1` – `-3`），12-23 加进来；要不要放在这一份里，Ocean 还没说（§4）。
>
> **边界**：不做「要办」（计划三），不改打包的整体格式，不给 AI 写回加新工具。
>
> **给执行窗**：步骤用复选框记；先写会失败的测试。窗三做完**必须停**，给 Ocean 看表。

**目标**：对一封长邮件批五处，像在纸上批一样顺，AI 拿到的时候知道这五句说的是同一封信。

**做法**：加一张很小的表 `materials`（一份材料一行）和一列 `blocks.material_id`，把几处连起来（另一列给「批这一处」用）。弹窗换项目时改成「真移动」，编号和图都跟着走，卡片不关。在 Spool 里对着一块长文字选一段，也能「批这一处」。

**技术**：同计划一；库从 v39 升到 v40（只加一张表、两列）。

**依据**：仓库外 `~/Desktop/Spool/future-plans-20261221/00-DESIGN.md` 的「批注做深」一节。

---

## 共同规矩

- 推送、发版、改版本号、换装、花钱、对外发布、往正式库里写：先问 Ocean，他说「可以」再做。
- 改库只加表、加列，不重建表、不回填。`src/lib/db/client.ts:41` 的 `SCHEMA_VERSION`、`schema.sql`、`mcp.rs:5294` 的 `EXPECTED_SCHEMA_VERSION` 一起抬（`schema_version_locked_to_gui` 会比）。先在真库**副本**上跑真迁移（记忆 `spool-db-wipe-incident` 的两条验证法），不起 debug 窗口连真库目录。
- 库升到 v40 之后，开着的 AI 客户端还跑着旧程序，旧程序见到新库会报「比我新」、什么都读不了。换装那天就告诉 Ocean：每个 AI 客户端都要完全退出重开。
- 主进程零出网；CSP 不改；文件可读只认 `ai_access`；私密和已完成的项目不进批量 AI。
- 捕捉这条路不能变慢：按下去到卡片出来仍在 200 ms 以内；主窗口不跳到前面。
- 界面大白话，中英两份文字，三种外观都看过。
- 给 AI 的文字有长度，两条测试看着：连接说明不超过 4,000 个字符，现在 3,894；单个工具说明不超过 1,900，现在 `get_blocks` 1,759、`get_pack` 1,450。
- 每窗开工前、做完后各跑一遍按键、鼠标、捕捉卡那两套脚本：仓库外 `~/Desktop/Spool/P32-screenshots-20261221/harness/` 的 `all9.sh`、`all8.sh`。
- Windows 上怎么试：虚拟机没了，用 GitHub 的 Windows 机器（同一个 harness 下的 `windows-runner/README.md`），推之前问 Ocean。
- 仓库里没有浏览器环境的测试（只有 `renderToStaticMarkup` 和 node:sqlite 测试库）。点、拖、按键的判断写成纯函数或 store 动作来测，画面用静态渲染测，手感在演示版里试。不为了测试加依赖。
- 提交只带自己改的文件；不用 `git stash`；提交说明不写任何 AI 或工具的名字；每次提交后跑 `CLAUDE.md` §5 的自查。

## 最容易出事的五种情况

1. 来源标签晚到 2 秒：卡片先出来，标签后补上，「放不放在一起」要等标签到了再定，而这时你可能已经按 Enter 走了。对应任务 4。
2. 两个不同的网页标题一样（例如都叫「无标题」），或者标签只是软件名（「备忘录」）：不能自动合到一起。对应任务 4。
3. 换项目换到一半失败：块不能丢，也不能两边各一份。对应任务 2。
4. 一组里的一处被移走、删掉、或者项目被拆开：剩下的编号「第几处」要跟着变，不能指着空的。对应任务 3。
5. 在长块里批过一处之后，长块的字又改了：原文里标不出那一句时，不标，也不标到别处。对应任务 6。

---

## 0. 下发时先做

### 0.1 先读

- HANDOFF §4、附录 B（尤其「两个 pack 渲染器」「文件可读只认 `ai_access`」）。
- 记忆：`capture-note-first`、`double-tap-exclusivity`、`spool-db-wipe-incident`、`mcp-tool-routing-required`；窗三还要读 `verify-system-premise-before-building`、`video-shoot-p0-lessons`。
- P24、P25 的旧草稿，只当材料：`docs/archive/product-taskbooks/TASKBOOK-P24-MULTI-NOTES-SAME-SOURCE-2026-11-14.md`、`TASKBOOK-P25-FULL-TEXT-CAPTURE-PROTOTYPE-2026-11-14.md`。

### 0.2 现状（2026-12-23 在 `fbd7386` 上核的，P32 的改动都在里面）

| 东西 | 现在 |
|---|---|
| 捕捉弹窗上的去处 | `src/overlay/CaptureOverlay.tsx:1212`：有「工作区 / 项目 · 来源」一行，10 px、灰字，看不见。底部有「转存」（1366 – 1405 行），点开是按工作区列的一长串，已完成的不列，没有搜索 |
| 转存怎么做的 | 同文件 926 行 `onRedirect`：删掉原来那块，在新项目里另建一块，图片搬过去，然后**卡片就关了**。编号变了；撤销由主窗口另记一条（`src/hooks/useCapture.ts:265`）。有两种卡不走这条：长按写的，和图还没到的（P32 任务 10）。它们的块还没建，换项目只换卡上记着的那个 |
| 真移动 | `src/lib/db/blocks.ts:1182` `moveBlock(id, threadId, seq, createdAt)`：编号撞了才换，挂的文件跟着走。弹窗没用它；图晚到的卡换过项目的，主窗口收尾时已经在用它（`src/stores/lateShots.ts:224` 起，连撤销一起改） |
| 弹窗怎么写库 | 弹窗是单独的进程，不碰数据库。`src/lib/capture/overlayProtocol.ts:90` 的 `OverlayDbOps` 把操作交给主窗口（`src/hooks/useOverlayDbHost.ts`） |
| 来源标签 | `src-tauri/src/capture.rs:58` `get_foreground_app`：Mac 上浏览器取标签页标题，其余取软件名；Windows 取窗口标题。最晚 2.2 秒后补上 |
| 同一来源的几次捕捉 | 几条互不相干的块，库里没有字段连着 |
| 库 | v39。`ref_kind` 这一列没有取值限制，直接存 `'part'` 就行；TS 那边的类型在 `blocks.ts:19`。建块的三处 `INSERT` 在 `blocks.ts` 553、649、786 行 |
| 时间线怎么分组 | `src/lib/blocks/feedGroups.ts` 的 `feedRows`：一行要么是一块，要么是一批更正 / 跟进。没有测试文件 |
| 打包 | `src/lib/pack/assemble.ts` 和 `mcp.rs` 各一份，金样本锁着一字不差（`mcp.rs:14853`、`assemble.test.ts:1019`） |
| 在块里选一句 | 已经有「更正这一句」（`CorrectionPopover.tsx`、`src/lib/blocks/selectionRange.ts`） |

---

## 1. 要做的

窗一：弹窗上的去处（1、2），三件小事（2a – 2c）。窗二：连着批几处（3 到 7）。窗三：全文，只出表（8），停。窗四：行的那几个做成功能（9）。

### 任务 1 · 弹窗第一行就写存到哪，点一下能换

**文件**：`src/overlay/CaptureOverlay.tsx`；新建 `src/overlay/TargetPicker.tsx`、`src/lib/capture/targetList.ts`、`targetList.test.ts`。

**定下来的样子**：

- 卡片顶上一行：「存到 **项目名** ▾」，13 px，正文的颜色；工作区名跟在后面，灰一点。来源单独一行，照旧小字。
- 点一下，原地展开：顶上一个输入框，光标已经在里面；下面先列最近用过的 5 个，再按工作区列。打字就筛，上下键选，Enter 换，Esc 收回去、光标回批注框。
- 换了之后卡片**不关**，那一行变成新项目，旁边出现「以后都存到这里」，点了才改捕捉目标。
- 底部的「转存」撤掉，同一件事只留一个门。

**接口**：

```ts
export interface TargetRow { threadId: string; title: string; workspace: string }
export interface TargetGroup { heading: 'recent' | string; rows: TargetRow[] }
export const targetList: (ws: readonly Workspace[], byWs: Record<string, Thread[]>, recent: readonly string[], query: string) => TargetGroup[];
```

- [ ] **写测试**

```ts
it('没打字：最近的在最前，已完成的不出现', () => {
  const g = targetList(ws, byWs, ['t3', 't1', 'done1'], '');
  expect(g[0]).toEqual({ heading: 'recent', rows: [row('t3'), row('t1')] });
});
it('打字：项目名和工作区名都能筛，不分大小写，不再分「最近」', () => {
  expect(targetList(ws, byWs, ['t3'], 'flu').flatMap((x) => x.rows.map((r) => r.threadId))).toEqual(['t2']);
});
it('一个都没有时给空数组', () => expect(targetList(ws, byWs, [], '没有这个')).toEqual([]));
```

- [ ] 跑 `npx vitest run src/lib/capture/targetList.test.ts`，失败；写；过
- [ ] 「最近」= 最近 5 个真的存进过东西、或刚打开过的项目，主窗口随卡片一起送过来（`CaptureOverlayPayload` 加 `recentThreadIds`，`capture.rs` 的 `OverlayCapturePayload` 同步加）
- [ ] 中文输入法选字时 Enter 不换项目；提交

### 任务 2 · 换项目是真移动，卡片不关

**文件**：`overlayProtocol.ts`、`useOverlayDbHost.ts`、`src/overlay/db.ts`、`CaptureOverlay.tsx` 的 `onRedirect`、`src/stores/blocksStore.ts`。

**接口**：`OverlayDbOps` 加 `moveCapture: { args: { blockId: string; toThreadId: string }; result: { threadId: string; seq: number | null } }`。主窗口那头走 `moveBlock`，id 不变。`carryImages` 这一路不再用。

- [ ] **写测试**（`useOverlayDbHost` 旁边，用现有的 node:sqlite 测试库）

```ts
// 原项目 t1 里有刚捕的 b1（带批注、一张图、一个挂着的文件）；目标 t2 里最大是 #7
it('块还是那一块，编号接在新项目后面', async () => {
  expect(await moveCapture({ blockId: 'b1', toThreadId: 't2' })).toEqual({ threadId: 't2', seq: 8 });
  const [b] = (await listBlocksByThread('t2')).filter((x) => x.id === 'b1');
  expect([b!.annotation, await imageCount('b1'), await filesOn('b1')]).toEqual(['写到一半的话', 1, 1]);
  expect((await listBlocksByThread('t1')).some((x) => x.id === 'b1')).toBe(false);
});
it('目标项目已经不在了：报错，块留在原处', async () => {
  await expect(moveCapture({ blockId: 'b1', toThreadId: 'gone' })).rejects.toThrow();
  expect((await listBlocksByThread('t1')).some((x) => x.id === 'b1')).toBe(true);
});
it('⌘Z 撤的是搬过去的那一块', async () => {
  await moveCapture({ blockId: 'b1', toThreadId: 't2' }); await useUndoStore.getState().undo();
  expect([...(await listBlocksByThread('t1')), ...(await listBlocksByThread('t2'))].some((x) => x.id === 'b1')).toBe(false);
});
```

- [ ] 跑，失败；写；过
- [ ] 写到一半的批注、置顶、图片注释留在卡片上，不因为换项目丢掉
- [ ] 长按 ⌥ 手写的卡、图还没到的卡（块都还没建）照旧：只换卡上记着的目标
- [ ] 图晚到的卡：先换项目、图后到，和图先到、再换项目，结果一样 —— 图和写的字在新项目的同一块上，旧项目里什么都不留。测试加在 `src/stores/lateShots.test.ts`；提交

### 任务 2a · 已经到头了，再按 ↓ / ↑ 不丢读到的地方

`DISCOVERED-20261223-1`。人在最后一块的中间往下读，这一块比一屏还高，再按 ↓ 会退回它的第一行。

**文件**：`src/lib/blocks/viewportAnchor.ts`、`viewportAnchor.test.ts`、`BlockFeed.tsx`（322 – 336 行）。

**规矩**：没有下一块、这一块又比一屏还高：只亮一下，时间线不动。↑ 在第一块上同理。装得下一屏的照旧摆正。

- [ ] **写测试**

```ts
it('到头了：比一屏还高的块不再从头摆，别的照旧', () => {
  expect(landsAgain({ from: 'b', to: 'b', taller: true })).toBe(false);
  expect(landsAgain({ from: 'b', to: 'b', taller: false })).toBe(true);
  expect(landsAgain({ from: 'a', to: 'b', taller: true })).toBe(true);
});
```

- [ ] 跑，失败；写；过；提交

### 任务 2b · 点引用、更正、钉住的块，跳到很高的块时从头读

`DISCOVERED-20261223-2`。现在停在那一块的中段，看不见开头。

**文件**：`BlockFeed.tsx`（202 – 218 行）、`viewportAnchor.ts`。

**规矩**：有要停的词就停在词上（P32 做的，不动）；没有词，照点滑槽的规矩（`landingTop`）：装得下放正中，装不下从头读。

- [ ] **写测试**

```ts
it('跳过去停在哪：词、开头、正中', () => {
  expect(arrival({ word: true, taller: true })).toBe('word');
  expect(arrival({ word: false, taller: true })).toBe('top');
  expect(arrival({ word: true, taller: false })).toBe('center');
  expect(arrival({ word: false, taller: false })).toBe('center');
});
```

- [ ] 跑，失败；写；过；提交

### 任务 2c · 查找停下来的地方，都看得出是哪一处

`DISCOVERED-20261223-3`。词只在链接的网址里，或者在引用别的项目的那一行里：查找条算了一处，屏幕上什么都没标。

**文件**：`src/lib/blocks/contentRuns.tsx`（604 – 634 行画链接）、`richText.test.tsx`；引用别的项目的那一行画在哪，动手前先找到。

**规矩**：词在网址里，框画在那条链接的文字上。引用别的项目的那一行，照普通文字标。

- [ ] **写测试**（`richText.test.tsx`，接在「查找停在链接里的字上」后面）

```ts
it('词只在链接的网址里：框画在链接的文字上', () => {
  const c = '见[这一页](https://example.org/recommendation)。';
  const start = c.indexOf('recommendation');
  const html = renderToStaticMarkup(<MarkdownContent content={c} hits={[{ start, end: start + 14, idx: 0 }]} activeHitIndex={0} />);
  expect(html).toMatch(/<a [^>]*data-hit-index="0"[^>]*>这一页<\/a>/);
});
```

- [ ] 引用别的项目的那一行也写一条；跑，失败；写；过；提交

### 任务 3 · 库里认得出「同一份材料」（v40）

**文件**：`src/lib/db/schema.sql`、`src/lib/db/client.ts`（`MIGRATIONS` 加 39 → 40）、`mcp.rs:5294`、`src/lib/db/blocks.ts`（`SELECT_COLS`、三处 `INSERT`、`moveBlock`）、新建 `src/lib/db/materials.ts`、`materials.test.ts`；`src/lib/db/transfer.ts`（21 行 `MERGE_TABLES` 里 `materials` 放在 `blocks` 前面；`transfer.test.ts:377` 看着顺序）；`src/lib/split/projectSplit.ts`。

```sql
CREATE TABLE IF NOT EXISTS materials (
  id           TEXT PRIMARY KEY,
  thread_id    TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  label        TEXT NOT NULL,                 -- 网页标题、文件名
  full_text    TEXT,                          -- 任务 9 才写；NULL = 没存全文
  full_text_at INTEGER,
  ai_access    INTEGER NOT NULL DEFAULT 0,    -- 全文默认只存不发
  created_at   INTEGER NOT NULL
);
ALTER TABLE blocks ADD COLUMN material_id TEXT;
ALTER TABLE blocks ADD COLUMN part_nth INTEGER;   -- 任务 6：选中的那段在原文里是第几次出现（从 1 数）；NULL = 不是「批这一处」
```

**接口**：

```ts
export const joinMaterial: (blockId: string, withBlockId: string) => Promise<string>;   // 返回材料 id；两块都还没有就新建一份
export const leaveMaterial: (blockId: string) => Promise<void>;
export const materialPlaces: (blocks: readonly Block[]) => Map<string, { n: number; of: number; label: string }>; // 块 id → 第几处
```

- [ ] **写测试**

```ts
it('三处连起来，按时间数', async () => {
  await joinMaterial('b2', 'b1'); await joinMaterial('b3', 'b2');
  expect([...materialPlaces(await listBlocksByThread('t1'))]).toEqual([
    ['b1', { n: 1, of: 3, label: '推荐信通知' }], ['b2', { n: 2, of: 3, label: '推荐信通知' }], ['b3', { n: 3, of: 3, label: '推荐信通知' }]]);
});
it('中间一处移去别的项目：它自己单独，剩下的重新数', async () => {
  await moveBlock('b2', 't2', null, T);
  expect(materialPlaces(await listBlocksByThread('t2')).size).toBe(0);               // 只有一处的不算一组
  expect(materialPlaces(await listBlocksByThread('t1')).get('b3')).toMatchObject({ n: 2, of: 2 });
});
it('拆项目：三处全过去，还是一组；只过去两处，两边各算各的', async () => {
  await applySplit('t1', draft({ sub: ['b1', 'b2'] }));
  expect(materialPlaces(await listBlocksByThread('sub')).get('b2')).toMatchObject({ n: 2, of: 2 });
  expect(materialPlaces(await listBlocksByThread('t1')).size).toBe(0);
});
it('导出再导入：组还在', async () => { await mergeLibrary(source, target); expect(materialPlaces(await blocksIn(target, 't1')).size).toBe(3); });
```

- [ ] 迁移照 v36、v38 的写法：`CREATE TABLE IF NOT EXISTS` 加一句 `ADD COLUMN`，撞上已有的列就跳过，注释写清怎么退回
- [ ] 真库副本上跑一次真迁移：块数、每个项目的编号、随机 20 块的正文前后一致；跑 `cargo test --lib`（有一条测试专门比两边的版本号）
- [ ] 没有块指着的材料，下次启动时清掉（撤销记录只活在一次运行里，所以启动时清是安全的）；提交

### 任务 4 · 接着捕，自动放在一起

**文件**：`src-tauri/src/capture.rs`（`ForegroundApp` 加 `source_kind`）、`src/hooks/useCapture.ts`、`CaptureOverlay.tsx`；新建 `src/lib/capture/joinMaterial.ts`、`joinMaterial.test.ts`。

**规矩**：

```ts
export type LabelKind = 'title' | 'app';
export interface LastCapture { blockId: string; threadId: string; label: string; kind: LabelKind; at: number }
export const joinDecision: (last: LastCapture | null, now: Omit<LastCapture, 'blockId'>) => 'auto' | 'offer' | 'none';
```

同一个项目、标签一样、30 分钟以内：标签是标题就自动放一起；标签只是软件名就只问一句；其余不提。

- [ ] **写测试**

```ts
it('同一个网页，10 分钟内：自动', () => expect(joinDecision(last('推荐信通知', 'title', 0), now('推荐信通知', 'title', 10 * MIN))).toBe('auto'));
it('标签只是「备忘录」：问', () => expect(joinDecision(last('备忘录', 'app', 0), now('备忘录', 'app', MIN))).toBe('offer'));
it('31 分钟：不提', () => expect(joinDecision(last('A', 'title', 0), now('A', 'title', 31 * MIN))).toBe('none'));
it('换了项目：不提', () => expect(joinDecision(last('A', 'title', 0, 't1'), now('A', 'title', MIN, 't2'))).toBe('none'));
it('「无标题」「Untitled」当成软件名：只问，不自动', () => {
  for (const label of ['无标题', 'Untitled', '新标签页', 'New Tab']) expect(joinDecision(last(label, 'title', 0), now(label, 'title', MIN))).toBe('offer');
});
```

- [ ] Rust：浏览器读到标题 → `title`；其余 → `app`；Windows 标题和程序名不一样 → `title`
- [ ] 自动放在一起时，卡片上写「和上一处放在一起 · 第 2 处」，旁边「分开」。问的时候写「和上一处放在一起」一个按钮。都不挡批注框，Enter 照旧就是存
- [ ] 标签晚到：卡片还在就更新那一行；卡片已经关了，照规矩自动放，不再弹
- [ ] 测试：标签在按 Enter 之后才到，结果和早到一样；提交

### 任务 5 · 项目里看得出是一组

**文件**：`src/lib/blocks/feedGroups.ts`、`BlockFeed.tsx`、`BlockItem.tsx`；新建 `feedGroups.test.ts`、`src/components/ThreadView/MaterialLine.tsx`。

**定下来的样子**：

- 挨着的几处上面共用一个标题：「网页标题 · 3 处」。每一处还是自己的编号、自己的批注。
- 不挨着的不搬动位置（每块在时间线上有自己的位置，这条不改）。编号旁写「同一份材料 · 第 2 处，共 3 处」，点一下跳到下一处。
- 块的菜单里：「和上一处放在一起」「从这一组拿出来」，都能 ⌘Z。

- [ ] **写测试**：`feedRows` 多认一种 `kind: 'material'`；挨着的三处成一组；中间隔了一条你自己写的，就不成组，只出小字；置顶的块照旧单独
- [ ] 跑，失败；写；过；单独捕的一块和现在一模一样（快照测试）；提交

### 任务 6 · 在 Spool 里，对着一块长文字批几处

**文件**：`CorrectionPopover.tsx` 旁边新建 `AnnotatePopover.tsx`；`src/lib/db/blocks.ts`；`BlockItem.tsx`；`src/lib/blocks/partMarks.ts`、`partMarks.test.ts`。

**定下来的样子**：在一块里选一段，弹出的小条多一个「批这一处」。写一句，Enter。得到一块新的：正文是选中的那段，批注是你写的，指着原来那块（`ref_kind = 'part'`，`part_nth` 记着这段字在原文里是第几次出现）。原来那块里，那一段下面有细线和一个小编号，点了跳过去。

- [ ] **写测试**

```ts
// 存进去的字用 selectionRange 的原始偏移截，一字不差；同时存下它是第几次出现
it('同一段在原文里出现两次，标的是选中的那一处', () =>
  expect(partMarks('截止了。又截止了。', [part('截止了', { nth: 2 })])).toEqual([{ start: 5, end: 8, blockId: 'p1' }]));
it('原文改了、找不到那段了：不标', () => expect(partMarks('新的正文', [part('旧的那句')])).toEqual([]));
it('两处重叠：两个编号都在，线不断', () =>
  expect(partMarks('一二三四五', [part('一二三', { id: 'p1' }), part('三四', { id: 'p2' })])).toEqual([
    { start: 0, end: 3, blockId: 'p1' }, { start: 2, end: 4, blockId: 'p2' }]));
```

- [ ] `blocks.ts:19` 的 `RefKind` 加 `'part'`。查全仓库读 `ref_kind` 的地方（TS，和 `mcp.rs` 里 122 行）：不认识的值一律当成普通引用。加一条测试：`an_unknown_ref_kind_reads_as_a_plain_citation`
- [ ] `ref_kind = 'part'` 的块属于原来那块所在的材料；原来那块没有材料就不建；提交

### 任务 7 · 交给 AI 的时候说清楚

**文件**：`assemble.ts`、`mcp.rs` 的 pack 渲染、`get_blocks_json`、金样本。

- 打包里，同一份材料的每一处在来源后面写 ` · part 2 of 3 from the same source`；没有材料的块一个字不变。
- `ref_kind = 'part'` 的块，引用行写 `↩ about this passage in: ` 加原块的编号和时间。
- MCP 的 `get_blocks`、`get_pack`：每块多一个 `material: { title, n, of }`，没有就不出现这个字段。

- [ ] 金样本：先跑一遍旧的，确认**一字不变**；再加一份带材料的新样本，两边各生成一次，逐字相同
- [ ] `golden_pack_matches_fixture` 和 `assemble.test.ts` 里那一对都过；工具说明里加一句 `material` 是什么（`get_blocks` 里最多 130 个字符，再长就过线了）；提交

### 任务 8 · 全文能不能拿到：只出一张表（一周）

⛔ 原型代码放仓库外（`~/Desktop/Spool/P33-fulltext-<日期>/`），不进 `main`。

- 软件：Safari、Chrome、Apple Mail、Outlook、预览（PDF）、Word。每个列两三个办法，在真机上逐个试。
- 只用测试数据：自己建的网页、发给自己的测试邮件、公开的 PDF。不打开 Ocean 的真邮件、真文件，日志里也不留。
- 某个办法要读的比「当前这一份」多（比如整个邮箱）：不试。
- 每格记：拿到没有；是什么（纯文字、带格式、带不带附件）；多大；多久；弹了什么授权框；会不会抢焦点；失败时什么样。没试的写「没试」，不写「应该可以」。

- [ ] 出表，加一段建议：先做哪几个、隐私说明要加哪一句、库会大多少（写明是估算）
- [ ] ⛔ **停。给 Ocean 看表，他选做哪几个。**

### 任务 9 · 行的那几个，做成功能

（Ocean 看过表、点了头才开。只做他选的软件。）

**文件**：`capture.rs`（新命令 `foreground_full_text`，异步、2 秒上限）、`materials.ts`、`CaptureOverlay.tsx`、`MaterialLine.tsx`、`mcp.rs`。

**定下来的样子**：

- 捕捉一句，后台顺手取全文，存进那份材料的 `full_text`。取不到就算了，不出错、不提示。
- 弹窗上写「全文也存下了 · 3,200 字」，旁边「不要」。
- 设置里一个总开关，默认开；默认**只存不发**：打包不带，AI 只看得到「有全文，3,200 字，用户没让读」。项目里那份材料的标题上有「让 AI 也能读全文」。
- 一份最多 20 万字，超了只存前 20 万字，并写明。

- [ ] **写测试**：`ai_access = 0` 时 `get_blocks`、`get_pack`、`search_blocks` 的输出里没有全文里的任何一句；打开之后 `get_blocks(include_extracted_text=true)` 才有；私密项目一律没有
- [ ] 取全文不能拖慢捕捉：假装它要 5 秒，卡片照样 200 ms 内出来
- [ ] `docs/PRIVACY.md` 加一句（草稿给 Ocean 看，官网那份同步改，不推送）；提交

---

## 2. 收尾

- vitest、`npx tsc -b`、`cargo test --lib`、`node scripts/i18n-check.mjs` 全过。
- HANDOFF 光标、§5.0 更新；按附录 H 第 4 条收尾。
- 发不发版、和哪一份一起发，问 Ocean。

## 3. 不做

- 不给 AI 写回加分组功能。
- 不改打包的整体格式和四种分量的写法。
- 不装第三方插件，不读整个邮箱。
- 弹窗上先不加换项目的快捷键，用过再说。

## 4. 开工前要 Ocean 定的

我替你选了三样，不同意就说一声：

1. **AI 那边也看得出是一组**（P24 原来要问的第 2 问）。选了「变」：计划三要 AI 一处一处地回，它得先认得出一处一处。代价是要改 MCP 的输出和测试。
2. **全文原型 Windows 先不做**（P25 原来的第 2 问）：不花钱，一周做得完。代价是以后要另试一次。
3. **P32 查出来的三件小事放在窗一**（任务 2a – 2c：到头了再按 ↓、点引用跳到很长的块、词在网址里）。都是原来就有的小毛病，改动很小。不放的话就留在待办里。

窗三开工前还要你告诉我：哪天可以占用屏幕、点几次授权框；邮件平时用哪个软件（拍宣传片那次用的是 Outlook）。

## 5. 什么时候停下来问

- 窗三出表之后。
- 真库副本上迁移前后有任何一处对不上：停，不修迁移，先报。
- 要占屏幕、弹授权框、改系统设置。
- 捕捉比现在慢了。

## 6. 验收单（给 Ocean，换装之后）

1. 在网页上选一句，连按两下 ⌥：弹窗第一行看得清存到哪个项目。
2. 点那个项目名，打两个字，选另一个项目：卡片没关，写到一半的话还在。
3. 同一页上再选两段，各写一句：弹窗说「和上一处放在一起」。
4. 打开项目：三处在一个标题下面，各有各的编号。
5. 让你平时用的 AI 读这个项目：问它「这三句说的是不是同一篇」。
6. 打开一块长的，选中间一句，点「批这一处」，写一句：原文那里有一条细线和小编号，点了能过去。
7. 单独存一条别的：和以前一样。
8. 打开一个项目，滚到最后一块很长的，读到一半再按 ↓：屏幕不动。
9. 点一条「引用了 #N」，那一块很长：看见的是它的开头。
10. 按 ⌘F 搜一个只在网址里的词：那条链接的文字上有框。

装上新版之后，先把平时用的 AI 客户端都完全退出、重开一次，再试第 5 步。

## 7. 回执（执行窗填，做完一窗填一行）

| 窗 | 任务 | 状态 | commit | 怎么验的（命令和结果） |
|---|---|---|---|---|
| 一 | 1、2 弹窗上的去处；2a – 2c 三件小事 | 没开 | | |
| 二 | 3 – 7 连着批几处（库升到 v40） | 没开 | | |
| 三 | 8 全文能不能拿到：只出一张表，**做完停，给 Ocean 看** | 没开；开工前先问 §4 最后那几句 | | |
| 四 | 9 行的那几个做成功能 | 没开；要 Ocean 看过表、点了头 | | |

- 真库副本迁移前后的数：
- 全文那张表（或路径）：
- 还差什么、新发现记在哪：

## 附录 A · 搬来的原文

（都从 HANDOFF 附录 I 搬来，2026-12-23。前三条是 11 月登记的，`20261223-1` – `-3` 是 P32 窗四查到的。里面写的 P24、P25 是 12-21 并进这一份的两份旧草稿。）

#### DISCOVERED-20261113-2 · 同一份材料上连着批几处

- 路线：P
- 类型：小功能
- 来源：Ocean 11-13「对每一小块的内容给出自己的理解或者指令」
- 证据：现在一次捕捉对应一条记录、一句批注；同一来源的几处批注是几条互不相干的记录
- 影响：捕捉卡、记录的展示、打包的格式
- 与当前任务关系：（11-14 补）无；第一季
- 依赖：无
- 建议：需要用户决定
- 验收标准：对同一个来源连着存三处、各写一句，在项目里和打包结果里看得出它们来自同一份材料
- 严重度：P1
- 建议位置：第一季
- 状态：approved（第 361 条）· 草稿 P24，未下发

#### DISCOVERED-20261113-3 · 捕捉时把全文一起存（先做一周原型）

- 路线：P
- 类型：战略候选
- 来源：Ocean 11-13「捕捉了邮件的一句话，spool 自动把整个邮件都记录好」
- 证据：没有。能不能拿到前台窗口的全文是推断，没在真机上核过（记忆 `verify-system-premise-before-building` 的教训）
- 影响：捕捉、库的大小、隐私说明、打包时带不带全文
- 与当前任务关系：（11-14 补）无；第一季
- 依赖：原型结果
- 建议：需要用户决定（先批原型）
- 验收标准：一张表，列出浏览器、邮件、PDF、Word 各自能不能拿到全文、拿到的是什么；默认「只存不发」
- 严重度：P1
- 建议位置：第一季
- 状态：approved（第 361 条，批的是一周原型，只出表、不做功能）· 草稿 P25，未下发

#### DISCOVERED-20261117-3 · 捕捉时看不清存到哪个项目

- 路线：P · 类型：小功能 · 严重度：P3 · 状态：approved（第 383 条）
- 来源：11-17 整理时发现，正式库一个研究项目里有一块只有一张截图，是 10-28 测试截图功能时存进去的
- 证据：那一块的图是截图测试的对话框，和那个项目无关；捕捉卡上现在显示不显示目标项目，没对代码核（下发时核）
- 影响：手机上的「收」会更频繁，存错了要事后找、事后挪
- 与当前任务关系：无（不挡 P21）
- 依赖：P24 本来就要动捕捉卡；「双击 ⌥ 直达批注框」不能破（记忆 `capture-note-first`）
- 建议：捕捉卡上看得到这一条存到哪个项目，存错了一步改对；P31 的「收」照同一规矩
- 验收标准：故意存到别的项目，在捕捉卡上一步改对；单独存的一条，样子和现在一样
- 建议位置：P24（P24-2）

#### DISCOVERED-20261223-1 · 已经是最后一块，按 ↓ 会回到它开头

- 路线：P · 类型：非阻断 bug · 严重度：P3 · 状态：captured
- 来源：P32 窗四，发版前在真库副本上一个项目一个项目地走（2026-12-23）
- 证据：按 ↓ 255 下，有 20 下是这样：人已经在最后一块里往下读，那一块比一屏还高，再按 ↓，时间线退回它的第一行（有一次往上退了 544 像素）。`viewportAnchor.ts` 126 行 `stepBlockIndex` 到头就停在最后一块，`BlockFeed.tsx` 330 – 336 行照样叫 `landOnBlock` 把它从头摆好。↑ 在第一块上同理。v0.8.2 也这样
- 影响：读到项目末尾的人多按一下 ↓，会丢掉读到的地方
- 与当前任务关系：P32 任务 13a 定的是「从哪一块接着走」，没有写到头了怎么办；原来就有，没动
- 依赖：无
- 建议：没有下一块时，只亮一下那一块，时间线不动。需要用户决定
- 验收标准：在最后一块（比一屏还高）的中段按 ↓，时间线不动；第一块按 ↑ 同理；别的块照旧
- 建议位置：P33

#### DISCOVERED-20261223-2 · 点引用、更正、右栏钉住的块，跳到很高的块时停在它中段

- 路线：P · 类型：非阻断 bug · 严重度：P3 · 状态：captured
- 来源：P32 窗四修查找那一处时看到（2026-12-23）
- 证据：`searchStore.highlight()` 除了查找还有九处在用（`CitationLine.tsx` 164 行、`CorrectedByLine.tsx` 39 行、`DateNotices.tsx` 138 行、`RightRail/index.tsx` 470 行等），都走 `BlockFeed.tsx` 195 – 218 行，把整块放正中；块比一屏还高时，开头在屏幕上面看不见（试的那一次在顶上 869 像素处）。点滑槽、按 ↓ 走的是 `landOnBlock`，装不下就从头读。v0.8.2 也这样
- 影响：点「引用了 #12」过去，看见的是 #12 的中段，要自己往上滚
- 与当前任务关系：查找走的是同一条路，那一半在 P32 `dcdb247` 修了（停在那个词上）；这一半任务书没有写
- 依赖：无
- 建议：没有要停的词时，照 `landOnBlock` 的规矩：装得下放正中，装不下从头读。需要用户决定
- 验收标准：点引用跳到一块比一屏还高的块，它的第一行在屏幕顶上；装得下的块照旧在正中
- 建议位置：P33

#### DISCOVERED-20261223-3 · 要找的词在链接的网址里，算了一处，页面上什么都没标

- 路线：P · 类型：非阻断 bug · 严重度：P3 · 状态：captured
- 来源：P32 窗四，真库副本上每个项目查一个词（2026-12-23）
- 证据：停的 485 处里有 5 处：3 处词只在 `[文字](网址)` 的网址里，页面上画的是文字，网址看不见；2 处在引用别的项目的那一行里，那一行不标查找的词
- 影响：查找条写着停在第几处，屏幕上却找不到那个词，会以为坏了
- 与当前任务关系：任务 7、8 没有写这两种；`dcdb247` 之后，词在链接的文字里的已经有框
- 依赖：无
- 建议：词在网址里，就给那条链接的文字加框；引用别的项目的那一行，照普通文字标。需要用户决定
- 验收标准：这两种地方停下来时，屏幕上看得见是哪一处
- 建议位置：P33
