# 产品任务书 P33 —— 批注做深（计划二）

> **状态：DRAFT — 未下发**（2026-12-21 写）。不是 ACTIVE，不授权施工。计划一（P32）发版之后再下发；下发那一窗按 HANDOFF 附录 H 第 6 条重核现状、改首屏、移到 `docs/` 根目录。
>
> **唯一交付**：同一份材料上能连着批几处，看得出是一组；捕捉弹窗里看得见存到哪个项目，一步改对；捕捉一句时能不能把全文一起存下，先出一张表，行的再做。
>
> **来历**：六份计划里的第二份。并进来的：P24、P25 两份草稿（做完这一份，那两份归档），`DISCOVERED-20261113-2`、`DISCOVERED-20261113-3`、`DISCOVERED-20261117-3`，《新功能&新想法记录》第 17、29 条。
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
- 改库只加表、加列，不重建表、不回填。`src/lib/db/client.ts` 的 `SCHEMA_VERSION`、`schema.sql`、`mcp.rs:5034` 的 `EXPECTED_SCHEMA_VERSION` 一起抬。先在真库**副本**上跑真迁移（记忆 `spool-db-wipe-incident` 的两条验证法），不起 debug 窗口连真库目录。
- 主进程零出网；CSP 不改；文件可读只认 `ai_access`；私密和已完成的项目不进批量 AI。
- 捕捉这条路不能变慢：按下去到卡片出来仍在 200 ms 以内；主窗口不跳到前面。
- 界面大白话，中英两份文字，三种外观都看过。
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
- 归档前的 P24、P25 草稿。

### 0.2 现状（2026-12-21 在 `fd14bdf` 上核的；下发时重核）

| 东西 | 现在 |
|---|---|
| 捕捉弹窗上的去处 | `src/overlay/CaptureOverlay.tsx`：有「工作区 / 项目 · 来源」一行，10 px、灰字，看不见。底部有「转存」，点开是按工作区列的一长串，没有搜索 |
| 转存怎么做的 | 同文件 `onRedirect`（约 859 行起）：删掉原来那块，在新项目里另建一块，图片搬过去，然后**卡片就关了**。编号变了，撤销也接不上 |
| 真移动 | `src/lib/db/blocks.ts:1182` `moveBlock(id, threadId, seq, createdAt)`：编号撞了才换，挂的文件跟着走。弹窗没用它 |
| 弹窗怎么写库 | 弹窗是单独的进程，不碰数据库。`src/lib/capture/overlayProtocol.ts` 的 `OverlayDbOps` 把操作交给主窗口（`src/hooks/useOverlayDbHost.ts`） |
| 来源标签 | `src-tauri/src/capture.rs:58` `get_foreground_app`：Mac 上浏览器取标签页标题，其余取软件名；Windows 取窗口标题。最晚 2.2 秒后补上 |
| 同一来源的几次捕捉 | 几条互不相干的块，库里没有字段连着 |
| 打包 | `src/lib/pack/assemble.ts` 和 `mcp.rs` 各一份，金样本锁着一字不差 |
| 在块里选一句 | 已经有「更正这一句」（`CorrectionPopover.tsx`、`src/lib/blocks/selectionRange.ts`） |

---

## 1. 要做的

窗一：弹窗上的去处（1、2）。窗二：连着批几处（3 到 7）。窗三：全文，只出表（8），停。窗四：行的那几个做成功能（9）。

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
- [ ] 长按 ⌥ 手写那一路（块还没建）照旧：只换卡上记着的目标；提交

### 任务 3 · 库里认得出「同一份材料」（v40）

**文件**：`src/lib/db/schema.sql`、`src/lib/db/client.ts`（`MIGRATIONS` 加 39 → 40）、`mcp.rs:5034`、`src/lib/db/blocks.ts`（`SELECT_COLS`、三处 `INSERT`、`moveBlock`）、新建 `src/lib/db/materials.ts`、`materials.test.ts`；`src/lib/db/transfer.ts`（`MERGE_TABLES` 里 `materials` 放在 `blocks` 前面）；`src/lib/split/projectSplit.ts`。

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

**文件**：`src/lib/blocks/feedGroups.ts`、`feedGroups.test.ts`、`BlockFeed.tsx`、`BlockItem.tsx`；新建 `src/components/ThreadView/MaterialLine.tsx`。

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

- [ ] 查全仓库读 `ref_kind` 的地方（TS 和 `mcp.rs`）：不认识的值一律当成普通引用。加一条测试：`an_unknown_ref_kind_reads_as_a_plain_citation`
- [ ] `ref_kind = 'part'` 的块属于原来那块所在的材料；原来那块没有材料就不建；提交

### 任务 7 · 交给 AI 的时候说清楚

**文件**：`assemble.ts`、`mcp.rs` 的 pack 渲染、`get_blocks_json`、金样本。

- 打包里，同一份材料的每一处在来源后面写 ` · part 2 of 3 from the same source`；没有材料的块一个字不变。
- `ref_kind = 'part'` 的块，引用行写 `↩ about this passage in: ` 加原块的编号和时间。
- MCP 的 `get_blocks`、`get_pack`：每块多一个 `material: { title, n, of }`，没有就不出现这个字段。

- [ ] 金样本：先跑一遍旧的，确认**一字不变**；再加一份带材料的新样本，两边各生成一次，逐字相同
- [ ] `golden_pack_matches_fixture` 和 `assemble.test.ts` 里那一对都过；工具说明里加一句 `material` 是什么；提交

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
- P24、P25 两份草稿归档；HANDOFF 光标、§5.0 更新；按附录 H 第 4 条收尾。
- 发不发版、和哪一份一起发，问 Ocean。

## 3. 不做

- 不给 AI 写回加分组功能。
- 不改打包的整体格式和四种分量的写法。
- 不装第三方插件，不读整个邮箱。
- 弹窗上先不加换项目的快捷键，用过再说。

## 4. 开工前要 Ocean 定的

我替你选了两样，不同意在下发时说一声：

1. **AI 那边也看得出是一组**（P24 原来要问的第 2 问）。选了「变」：计划三要 AI 一处一处地回，它得先认得出一处一处。代价是要改 MCP 的输出和测试。
2. **全文原型 Windows 先不做**（P25 原来的第 2 问）：不花钱，一周做得完。代价是以后要另试一次。

窗三开工前还要你告诉我：哪天可以占用屏幕、点几次授权框；邮件平时用哪个软件。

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

## 7. 回执（执行窗填）

- 改了什么（commit）：
- 怎么验的（命令和结果）：
- 真库副本迁移前后的数：
- 全文那张表（或路径）：
- 还差什么、新发现记在哪：

## 附录 A · 搬来的原文

（下发时从 HANDOFF 附录 I 搬 `DISCOVERED-20261113-2`、`DISCOVERED-20261113-3`、`DISCOVERED-20261117-3`。）
