# 产品任务书 P36 —— 版面和主题（计划五）

> **状态：DRAFT — 未下发**（2026-12-21 写）。不是 ACTIVE，不授权施工。计划四（P35）做完、并且 P23 那一周的结果出来之后再下发；下发那一窗按 HANDOFF 附录 H 第 6 条重核现状、改首屏、移到 `docs/` 根目录。
>
> **唯一交付**：打开一个项目，先看到的是一张排好的页面，不是一条长长的时间线。AI 排，Spool 画；样子你用一句话就能改；能发给别人看。
>
> **来历**：六份计划里的第五份。《新功能&新想法记录》第 26、28、31 条；Ocean 12-21 在设计稿上的三条批注：想要 Obsidian 那样能自己设计主题的入口，但用说的、不用写 CSS，仍然留一个代码文件给会改的人；模板按 Spool 的目标用户来，不用照他自己的用法；组件够多就能有网页不受限制的效果。
>
> **边界**：不做富文本编辑器，不做自由画布，不做多人同时编辑，不建服务器。CSP 一个字不改。AI 不写网页代码。
>
> **给执行窗**：五窗，每窗做完都能单独用。步骤用复选框记；先写会失败的测试。

**目标**：三个真实项目各排一次，两周后打开项目先看的是版面。

**做法**：版面只存「哪个组件放哪里、取哪些块」，内容永远从块里现读，所以改了块，版面跟着变。组件登记在一个文件里，界面和 AI 连接读同一份，加一个组件只动两个地方。主题是一份很小的数据文件，软件、版面、周报用同一份。

**技术**：React、SVG；Rust 校验；库从 v42 升到 v43（一张表）。

**依据**：仓库外 `~/Desktop/Spool/future-plans-20261221/00-DESIGN.md` 的「设计二」和「样子」。

---

## 「组件够多，是不是就和网页一样自由」

基本是。自由不只来自组件的个数，来自四样乘起来：**组件 × 每个组件的几种画法 × 分栏 × 主题**。这一份做到 14 个组件，每个 2 到 4 种画法，一行 1 到 3 栏，再乘上主题。

再加一个「自由画」：AI 用线、框、圆、字摆出任何静态的图，由 Spool 画出来。有了它，剩下做不到的只有会动、会算的小程序。那一类在别处做好，当文件挂进来。

缺哪个组件不靠猜：AI 排的时候想要而没有的，写一句「想要什么」，记在本机。攒够了再加。

## 共同规矩

- 推送、发版、改版本号、换装、花钱、对外发布、往正式库里写：先问 Ocean，他说「可以」再做。
- 改库只加表、加列；三处版本号一起抬；先在真库副本上跑真迁移。
- CSP 不改；主进程零出网。AI 给的任何东西都是数据，不是代码：没有 HTML、没有 CSS、没有脚本、没有外链图片。
- 私密项目能排版面，但只有你自己排（AI 读不到），也不能导出。
- `tokens.css` 裸 `:root` 那一段（经典外观）一个字不动。
- 新工具照计划四的规矩：`annotations`、连接说明、给不给引擎、长度。
- 仓库里没有浏览器环境的测试（只有 `renderToStaticMarkup` 和 node:sqlite 测试库）。点、拖、按键的判断写成纯函数或 store 动作来测，画面用静态渲染测，手感在演示版里试。不为了测试加依赖。
- 界面大白话，中英两份；经典浅、经典深、情人节都看过。提交只带自己改的文件；不用 `git stash`；提交说明不写任何 AI 或工具的名字；每次提交后跑 `CLAUDE.md` §5 的自查。

## 最容易出事的五种情况

1. 版面里用到的块被删了、移走了、被拆进子项目：那一处写「这一块不在了」，其余照画，不整页白掉。对应任务 1、3。
2. 项目很小（三块）或很大（一千块）：小的不显得空，大的 300 毫秒内画出来。对应任务 3。
3. AI 编了一句、出处写错块号、或者写了不存在的组件：退回并说清哪里错；没有出处的句子照画，但标出来。对应任务 5。
4. AI 或你配出来的颜色看不清字：自动调到看得清，并告诉你调了什么。对应任务 8。
5. 自己写的样式把界面弄到点不了：从系统菜单能一键恢复。对应任务 10。

---

## 0. 下发时先做

### 0.1 先读

- HANDOFF §4、附录 B（外观、不做富文本那几条）；`src/lib/theme.ts`、`src/lib/colorScheme.ts` 顶上的注释；记忆 `mcp-tool-routing-required`、`spool-db-wipe-incident`。
- P23 的结果：10 个人看过版面的样子之后说了什么。**多数人没感觉的话，只做窗一、窗二，其余停下来问。**

### 0.2 现状（2026-12-21 在 `fd14bdf` 上核的；下发时重核）

| 东西 | 现在 |
|---|---|
| 「打包」按钮 | `src/components/ThreadView/ThreadActions.tsx`，项目头第一个按钮；⌘⇧P |
| 项目页的几个页签 | `src/components/ThreadView/index.tsx`：块、压缩、过期检测、块简述 |
| 有没有连上 AI | `src/lib/mcp/clients.ts:110` `readClientsSeen()`：每个客户端最后一次用的时间；`settingsStore.mcpEnabled` |
| 外观 | `src/styles/tokens.css`：约 30 个颜色和字体变量，三套（经典浅、经典深、情人节浅深）。`theme.ts` 只认两个名字，认不出的退回经典 |
| 弹窗的外观 | 单独的进程，读不了设置；由 Rust 在每次弹出时送过去（`OVERLAY_THEME_EVENT`，`overlay.rs`） |
| 画正文 | `src/lib/blocks/MarkdownContent.tsx`，不认 HTML |
| 图片 | `images.rs`：缩略图、预览、原图都以 `data:` 交给界面（CSP 允许） |
| 导出 | `src/lib/pack/folder.ts` `buildProjectExport`、`exportList.ts`、`fileGaps.ts`：能导出打包文字和原文件，能说出哪些没带 |

---

## 1. 要做的

窗一：能看（1 到 4）。窗二：AI 排（5 到 7）。窗三：样子（8 到 10）。窗四：组件加到 14 个（11、12）。窗五：发给别人（13、14）。

### 任务 1 · 排法存成什么样

**文件**：`schema.sql`、`client.ts`、`mcp.rs:5034`、`transfer.ts`；新建 `src/lib/layout/types.ts`、`src/lib/layout/check.ts`、`check.test.ts`、`src/lib/db/layouts.ts`。

```sql
CREATE TABLE IF NOT EXISTS layouts (
  id         TEXT PRIMARY KEY,
  thread_id  TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  body       TEXT NOT NULL,     -- spool-layout-1
  made_by    TEXT,              -- NULL = 你或模板；否则是哪个 AI
  note       TEXT,              -- 这一版改了什么，一句话
  wish       TEXT,              -- 想要而没有的组件，一句话
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_layouts_thread ON layouts(thread_id, created_at DESC);
```

最新一行就是现在的版面；每个项目留最近 20 版。

```ts
export interface Say { text: string; from: string[] }                    // from = 块 id；空 = 没有出处
export type BlockPick =
  | { blocks: string[] }
  | { rule: 'todo' | 'pinned' | 'mine' | 'captures' | 'answers' | 'newest' | 'dates' | 'images' | 'files'; limit?: number };
export interface Slot { part: string; look?: string; span: 1 | 2 | 3; title?: string; pick: BlockPick; says?: Say[]; props?: Record<string, unknown> }
export interface Layout { format: 'spool-layout-1'; template: TemplateId; rows: Slot[][] }   // 一行的 span 加起来不超过 3
export type TemplateId = 'research' | 'apply' | 'learn' | 'decide';
export const checkLayout: (raw: unknown, parts: PartSpec[]) => { layout: Layout; problems: string[] };
```

- [ ] **写测试**

```ts
it('不认识的组件、超过 3 栏、说了 201 个字：每样一句人话', () => expect(checkLayout(bad, PARTS).problems).toEqual([
  '没有叫「mindmap」的组件', '第 2 行加起来有 4 栏，最多 3 栏', '第 1 行那句话有 201 个字，最多 200']));
it('一句没有出处：不算错，留着标记', () => {
  const r = checkLayout(withSay({ text: '两种做法里第二种更稳', from: [] }), PARTS);
  expect(r.problems).toEqual([]); expect(r.layout.rows[0]![0]!.says![0]!.from).toEqual([]);
});
it('存着的那份读不懂：用上一版，不是空页', async () => {
  await saveLayout('t1', good); await rawInsert('t1', '{"format":"spool-layout-9"}');
  expect(await currentLayout('t1')).toEqual(good);
});
```

- [ ] 迁移照现有写法，真库副本上跑一次；提交

### 任务 2 · 组件登记在一个文件里

**文件**：新建 `src/lib/layout/parts.json`、`src/lib/layout/parts.ts`、`parts.test.ts`；`src/components/Layout/parts/*.tsx`；`mcp.rs` 用 `include_str!` 读同一份。

先做 9 个。每个组件一个 TSX 文件，登记里写：名字（中英）、一句话说它是干什么的、几种画法、能占几栏、能怎么取块、参数的形状。

| 组件 | 干什么 | 画法 |
|---|---|---|
| `head` 题头和现状 | 这个项目是什么、现在到哪了 | 大标题；窄条 |
| `dates` 日程 | 往后有哪些日子 | 列表；一条线 |
| `todo` 要办 | 要办和等你看的 | 列表；紧凑 |
| `conclusions` 结论 | 定下来的事 | 编号；卡片；大字 |
| `excerpts` 摘录和你的批注 | 原文一段，你的话一句 | 你的话在右；你的话在上 |
| `compare` 对照表 | 几样东西并排比 | 表；并排卡片 |
| `timeline` 时间线 | 想法是怎么变的 | 竖线；按周 |
| `gallery` 图片 | 存进来的图 | 一大几小；等宽 |
| `files` 文件 | 挂着的文件 | 列表；图标 |

- [ ] **写测试**

```ts
it('登记里每个组件都有对应的画法文件，反过来也是', () => expect(Object.keys(PART_VIEWS).sort()).toEqual(PARTS.map((p) => p.id).sort()));
it('每个组件、每种画法：空的、一块、二十块都画得出来', () => {
  for (const p of PARTS) for (const look of p.looks) for (const n of [0, 1, 20])
    expect(() => renderToStaticMarkup(<PartView part={p.id} look={look} blocks={many(n)} />)).not.toThrow();
});
it('块不在了：那一格说出来，别的照画', () => {
  const html = renderToStaticMarkup(<LayoutView layout={withBlocks(['b1', 'gone'])} project={P} />);
  expect(html).toContain('这一块不在了'); expect(html).toContain('b1 的正文');
});
```
```rust
#[test] fn the_server_and_the_app_read_the_same_parts_list() { assert!(parts().iter().any(|p| p.id == "compare")); assert!(parts().iter().all(|p| !p.zh.is_empty() && !p.en.is_empty() && !p.what.is_empty())); }
```

- [ ] 组件里的字一律走 `MarkdownContent`，颜色和字体只用变量，不写死；提交

### 任务 3 · 版面这一页

**文件**：新建 `src/components/Layout/LayoutView.tsx`、`Row.tsx`、`SaidLine.tsx`；`src/lib/layout/resolve.ts`、`resolve.test.ts`；`ThreadView/index.tsx`。

**接口**：`resolveSlot(slot, project): { blocks: Block[]; missing: number }`；`unplaced(layout, project): Block[]`。

**定下来的样子**：

- 每一句、每一段旁边悬停出编号，点了跳到那一块；左上角有「回到版面」。
- 没有出处的句子后面写「没有出处」，灰字。
- 按规则取块的组件自己带上新块。哪儿都没进的，放在页底「还没排进来 · 5 块」，点一下选放进哪个组件。
- 能直接动手的：收起一条要办、改截止日期、选一段「批这一处」（计划二的）、拖动一行换位置。要改正文就跳到那一块去改。
- 有新下文的地方亮一个小点。

- [ ] **写测试**：`rule: 'todo'` 只取没收起的；`unplaced` 不把已收起的算进去；一千块的项目 `resolveSlot` 全跑一遍不到 50 ms；拖动换位置存成一版，能撤回
- [ ] 用假数据量首屏：一千块 300 ms 内画出来；提交

### 任务 4 · 四套模板，按目标用户的事来

（Ocean 12-21：「不一定要和我一样，根据 Spool 的 target user 的使用场景来设计」。方向文档写的目标用户是：手上有一件拖两周以上的事、愿意先自己想的人；例子是申请、论文、调研、找工作、学一个新领域、一个要反复权衡的决定。）

| 模板 | 给谁 | 从上到下 |
|---|---|---|
| **申请和求职** `apply` | 同时追几所学校、几家公司 | 题头；日程；对照表（每家到哪一步）；要办；要求原文和你的批注；文件 |
| **论文和调研** `research` | 读了一堆材料，要得出一个说法 | 题头（要回答的问题）；结论；摘录和批注；对照表（来源）；想法怎么变的；要办 |
| **学一个新领域** `learn` | 边学边记，想真的懂 | 题头；用自己的话说一遍（结论）；还没想通的（要办）；摘录和批注；图片 |
| **做一个决定** `decide` | 反复权衡，怕想不全 | 题头（要决定什么）；对照表（几个选项）；现在倾向哪边、为什么；想法怎么变的；还差什么才能定 |

- [ ] 模板是四个 JSON，全部只用规则取块，**没连 AI 也能用**；对照表在没有 AI 排之前不画，不留空框
- [ ] 第一次打开版面：四张小图选一张，选了立刻出来；以后能换，换了不丢你自己改过的行
- [ ] 用四份编的演示项目各截一张图（⛔ 不用 Ocean 的真项目），放仓库外，请 Ocean 看样子；提交

**按钮**（Ocean 12-21 定的甲）：没连 MCP 时，项目头第一个按钮还是「打包」，版面在页签里。连上之后换成「版面」，「打包」收进「更多」，⌘⇧P 照旧。

```ts
export const primaryAction = (mcpEnabled: boolean, seen: Record<string, ClientSeen>): 'pack' | 'layout' =>
  mcpEnabled && Object.keys(seen).length > 0 ? 'layout' : 'pack';
```

### 任务 5 · AI 读得到排法，也能改

**文件**：`mcp.rs` 两个新工具；连接说明；`ENGINE_EXCLUDED_TOOLS`。

- `get_layout { thread_id }`：现在的排法（块用编号写，不用 id）；能用的组件和画法（从 `parts.json` 来）；块的目录（编号、谁写的、第一行 60 字，最多 200 块加全部置顶）；还没排进来的编号。
- `save_layout { thread_id, rows, note, wish? }`：Spool 把编号换成 id、逐条校验，过了就生效，存成新的一版。过不了退回 `problems`，一句一条，它自己改。回执里写「有 3 句没写出处，用户看得到」。
- 数字不许 AI 自己填：对照表的每一格要写出处；图表的数从块里的表读。
- 不给引擎用这两个工具；引擎那条路见任务 7。

- [ ] **写测试**

```rust
#[test] fn numbers_not_ids_go_out_and_come_back() {
    let out = get_layout_json(&c, "t1").unwrap(); assert!(suspect_raw_id(&out).is_none());
    save_layout_json(&c, "t1", rows_with_blocks(&[3, 1]), "把结论放最前", None).unwrap();
    assert_eq!(stored_block_ids(&c), [id_of(3), id_of(1)]);
}
#[test] fn a_bad_layout_is_refused_with_every_problem_at_once() { let e = save_bad(); assert!(e.contains("mindmap") && e.contains("4 栏") && e.contains("#99")); assert_eq!(layout_count(&c), 0); }
#[test] fn a_layout_cannot_carry_markup() { /* <b>、<script>、http 图片：原样当字，或退回 */ }
#[test] fn saving_a_layout_changes_no_block() { /* 前后整张 blocks 表的指纹一样 */ }
#[test] fn a_private_project_has_no_layout_to_give() { assert!(get_layout_json(&c, "private").is_err()); assert!(save_layout_json(&c, "private", rows(), "x", None).is_err()); }
```

- [ ] 提交

### 任务 6 · 每次改动留一版，能退

**文件**：`LayoutView.tsx`、新建 `LayoutHistory.tsx`。

- AI 改了之后，页顶一条：「Claude 重排了：把对照表放到最前 · 留着 / 退回」。不点也留着。
- 「更多」里能看最近 20 版：时间、谁改的、改了什么，点一下看，再点一下用。
- [ ] 测试：退回之后再改，是新的一版，不覆盖；提交

### 任务 7 · 一句话改

**文件**：新建 `src/components/Layout/AskBar.tsx`；`engineStore.ts`（`EngineAction` 加 `layout`）；`api_engine.rs`、`engine.rs`；`mcp.rs` `layout_messages(thread_id, ask)`。

- 页底一个框：「怎么改？比如：对照表只留三所，时间线放最后」。
- 连了 API 或本机 CLI：交给它，只发排法和块的目录，不发全文，所以快也省。回来走同一套校验。
- 只连了 MCP：框下面写「对你平时用的 AI 说这句就行」，附一句现成的话能复制。
- 都没连：能手动拖、手动选，框带锁，点了教怎么连。

- [ ] 测试：回来的排法不合格 → 页面不变，说一句；停得下来；提交
- [ ] ⛔ **窗二到此可以停**：拿 Ocean 的三个真项目各排一次（在他自己电脑上、他自己点），用两周再往下

### 任务 8 · 主题是一份小文件

（Ocean 12-21：「像 obsidian 那样，做一个可以让用户自己设计一些前端主题的接口……让用户简单的从一个入口去配置，提倡自然语言和本机 MCP 沟通设计，仍然提供代码文件直接修改前端，但是不提倡」。）

**文件**：新建 `src/lib/look/lookFile.ts`、`derive.ts`、`contrast.ts` 和测试；`theme.ts`、`useTheme.ts`、`settingsStore.ts`、`public/scheme-boot.js`、`overlay.rs`、`overlayProtocol.ts`。

```ts
export interface LookFile {
  format: 'spool-look-1'; name: string;
  paper: string; ink: string; accent: string;                 // 三个种子颜色，#rrggbb
  dark?: { paper: string; ink: string; accent: string };      // 没给就由 Spool 算
  fonts?: { ui?: string; body?: string; title?: string };     // 本机装着的字体名
  size?: 'small' | 'medium' | 'large';
  density?: 'tight' | 'normal' | 'loose'; corners?: 'square' | 'soft' | 'round';
  tokens?: Partial<Record<LookToken, string>>;                // 想细调的人才填
}
export const deriveTokens: (f: LookFile, scheme: 'light' | 'dark') => { tokens: Record<LookToken, string>; fixed: string[] };
```

其余二十几个颜色由三个种子算出来，所以怎么配都是一套。**看不清的会自动调**：正文对纸色至少 7 比 1，次要文字 4.5，灰字 3.4，强调色 4.5。`fixed` 里写清调了什么。

- [ ] **写测试**

```ts
it('浅黄字配白纸：调到看得清，并且说出来', () => {
  const { tokens, fixed } = deriveTokens(look({ paper: '#ffffff', ink: '#222222', accent: '#ffe066' }), 'light');
  expect(ratio(tokens.accent, tokens.paper)).toBeGreaterThanOrEqual(4.5);
  expect(fixed).toEqual(['强调色调深了一点，不然小字看不清']);
});
it('只给浅色，深色也成一套', () => {
  const { tokens } = deriveTokens(look({ paper: '#faf7f0', ink: '#1c1a16', accent: '#b45309' }), 'dark');
  expect(ratio(tokens.ink, tokens.paper)).toBeGreaterThanOrEqual(7); expect(luminance(tokens.paper)).toBeLessThan(0.1);
});
it('颜色写错、字体名里有引号分号：退回，不进页面', () => {
  expect(readLookFile({ ...ok, accent: 'red;} body{display:none' })).toEqual({ problems: ['强调色要写成 #rrggbb'] });
  expect(readLookFile({ ...ok, fonts: { body: "x'; }" } })).toEqual({ problems: ['字体名里有不能用的字'] });
});
it('选经典时，页面上一个自定义变量都没有', () => { applyLook(null, root); expect(root.getAttribute('style')).toBeNull(); expect(root.getAttribute('data-theme')).toBe('classic'); });
it('读到不认识的主题名：退回经典', () => expect(themeOrDefault('custom:gone')).toBe('classic'));
```

- [ ] 主题文件放在应用数据目录的 `looks/`，一套一个 JSON；弹窗、版面、时间线用同一份；启动第一帧就是对的，不闪
- [ ] 随软件带 6 套：经典、情人节，再加四套（一套报纸黑白、一套墨绿、一套高对比、一套夜里看的）。四套的颜色先出样张给 Ocean 选；提交

### 任务 9 · 一个入口，说一句就行

**文件**：新建 `src/components/Look/LookPanel.tsx`；`GeneralConfig.tsx`；版面页的「样子」按钮；`mcp.rs` 新工具 `set_look`。

**定下来的样子**：设置 → 外观，和版面页上的「样子」，打开的是同一个面板。从上到下：

1. **说一句**：「想要什么样子？比如：像旧报纸，字大一点」。有 API 或 CLI 就当场改；只有 MCP 就给一句能复制的话。
2. **选一套**：六张小样张，点了就换。
3. **自己拧**：纸色、字色、强调色、字体、字号、松紧、圆角。拧的时候整个窗口跟着变。
4. 底下：存成我的、退回、导出一份给别人、收一份别人的。

`set_look { look?, why? }`：不带 `look` 就给出现在的样子和能填什么；带了就校验、生效，窗口顶上出一条「Claude 换了样子：更像旧报纸 · 留着 / 退回」。属于「直接做，能撤回」那一档。

- [ ] **写测试**：`a_look_is_colours_and_names_never_css`；退回之后和原来逐项相同；收到别人的主题文件走同一套校验；提交

### 任务 10 · 代码文件，留给会改的人

**文件**：新建 `src/lib/look/customCss.ts`；`lib.rs` 的菜单；设置面板最底下。

- 设置 → 外观，最底下一行小字：「自己写样式（CSS）」。默认关。打开后在 `looks/custom.css`，旁边写一句：「写错了可能会看不见按钮。从菜单栏选『恢复默认外观』就能回来。」
- 只管主窗口，不管捕捉弹窗；存盘后切回 Spool 就生效；最大 200 KB。
- 去掉 `@import` 和一切外链。不能写脚本。AI 没有工具能写这个文件。
- 在页面上给 20 个固定的记号（`data-look="rail"` 之类）并写进教程；别的类名以后可能会变，说清楚。

- [ ] **写测试**：外链和 `@import` 去得掉；关掉开关后页面上没有这段；「恢复默认外观」在窗口白掉时也点得到（菜单在系统那一层）；按住 ⌥ 启动时不加载；提交

### 任务 11 · 组件加到 14 个，画法加到 2 到 4 种

| 组件 | 干什么 | 数从哪来 |
|---|---|---|
| `figure` 大数字 | 一个数，一句话说它是什么 | 必须写出处的块 |
| `quote` 原话 | 你自己写过的一句，放大 | 块里一字不差地找得到，找不到就退回 |
| `steps` 步骤 | 一步一步怎么走，现在在哪步 | 每步写出处 |
| `chart` 图表 | 柱、线、点 | 从块里的一张表读，AI 只说用哪几列 |
| `drawing` 自由画 | 关系图、流程、示意 | 见任务 12 |

- [ ] **写测试**：表改了一个数，图跟着变；`quote` 差一个字就退回；提交

### 任务 12 · 自由画

```ts
type Ink = 'ink' | 'ink-2' | 'muted' | 'line' | 'accent' | 'accent-soft' | 'paper-2';
type Shape =
  | { t: 'box'; x: number; y: number; w: number; h: number; round?: boolean; fill?: Ink; edge?: Ink }
  | { t: 'dot'; x: number; y: number; r: number; fill?: Ink; edge?: Ink }
  | { t: 'line'; pts: [number, number][]; ink: Ink; width?: 1 | 2 | 3; curve?: boolean; arrow?: boolean; dash?: boolean }
  | { t: 'say'; x: number; y: number; say: Say; size?: 's' | 'm' | 'l'; align?: 'start' | 'middle' | 'end' }
  | { t: 'block'; x: number; y: number; w: number; n: number };           // 把一块放进图里，点了能过去
```

画布宽 1000，高不超过 1400，最多 200 笔。颜色只能用主题里的名字，所以换了主题图也跟着变。没有路径字符串，没有外链，没有脚本。

- [ ] **写测试**：201 笔、出界、不认识的颜色 → 退回并说清；字和字重叠超过一半时回执提醒它；截成图看一遍四个演示项目；提交
- [ ] 「更多」里列出攒下来的「想要什么组件」（只在本机）；提交

### 任务 13 · 导出成一个网页文件

**文件**：新建 `src/lib/layout/exportPage.ts`、`exportPage.test.ts`、`src/components/Layout/ExportDialog.tsx`；复用 `exportList.ts`、`fileGaps.ts`。

**定下来的样子**：

- 一个 `.html`，双击就能看，不用联网，手机上也能看。里面**没有脚本**：展开靠 `<details>`，跳到出处靠锚点。
- 页面后半是「出处」：带出去的每一块，编号、日期、谁写的、原文、你的批注。
- 同一个文件里还放着一份数据（`<script type="application/json" id="spool-page-1">`，不会执行），计划六里对方用 Spool 打开靠它。
- **页面上点不出来的，文件里也没有。** 不写内部编号、不写本机路径、不写别的项目的名字。
- 导出之前看一张清单：带出去哪些块（能去掉勾），哪些文件没带进去、为什么。你的名字填不填由你。

- [ ] **写测试**

```ts
it('没勾的块，文件里一个字都没有', () => expect(html).not.toContain('这句没勾'));
it('没有脚本、没有外链', () => { expect(html).not.toMatch(/<script(?![^>]*application\/json)/); expect(html).not.toMatch(/(src|href)="https?:/); });
it('块里写着 </script> 也不会把页面弄破', () => {
  const html = exportPage(withBlock('a</script><b>x'));
  expect(html.match(/<\/script>/g)).toHaveLength(1); expect(readIsland(html).blocks[0].text).toBe('a</script><b>x');
});
it('没有内部编号、没有本机路径', () => { expect(html).not.toContain(blocks[0]!.id); expect(html).not.toMatch(/\/Users\/|[A-Z]:\\\\/); });
it('私密项目没有导出', () => expect(() => exportPage({ ...page, isPrivate: true })).toThrow());
```

（块里本来就有的来源网址照样能点，用 `rel="noreferrer"`，不算外链资源。上面第二条测试只查资源，不查出处里的链接，写的时候分开。）

- [ ] 提交

### 任务 14 · 打印和 PDF

- [ ] ⚠️ 先试再做，这一步在 Spool 里没核过。按这个顺序试，哪个行用哪个：① Mac 自带的 [`WKWebView.createPDF`](https://developer.apple.com/documentation/webkit/wkwebview/createpdf(configuration:completionhandler:))，直接出 PDF 文件；② `window.print()`，弹系统打印窗口（Tauri 自带这条路，[源码](https://docs.rs/crate/tauri/2.10.3/source/src/webview/scripts/print.js)；有人报告过在新系统上打出空白页）；③ 都不行，就用浏览器打开任务 13 那个文件再打印，按钮的字也改成这样。Windows 另试一遍
- [ ] 打印样式：A4，不断在一句中间，出处放最后，颜色在黑白打印机上也分得清；真打一张看；提交

---

## 2. 收尾

- vitest、`npx tsc -b`、`cargo test --lib`、`node scripts/i18n-check.mjs` 全过。
- 教程和官网加「版面」，讲清「同一个位置，连上 AI 之后按钮会变」；宣传里不写效果数字。只提交，不推送。
- P26 草稿归档（取消；「哪些文件没带进去」在任务 13 做了）；HANDOFF 光标、§5.0 更新；发不发版问 Ocean。

## 3. 不做

- 富文本编辑、自由摆放、动画、小程序、公式计算。
- 在线链接、账号、多人同时编辑。
- 主题商店。主题文件能互相传，够了。
- AI 写 CSS、HTML。

## 4. 开工前要 Ocean 定的

1. P23 那 10 个人看了样子之后，五窗都做，还是先做两窗。
2. 四套模板的样张（任务 4）和四套新主题的样张（任务 8），出来之后各看一眼。

## 5. 什么时候停下来问

- 窗二做完（用两周）。
- 想放宽 CSP、想让 AI 写代码、想加服务器。
- 打印那一步三条路都不通。
- 一千块的项目 300 毫秒画不出来。

## 6. 验收单（给 Ocean，换装之后）

1. 打开一个真项目，点「版面」，选一套模板：立刻出来一页，不用等 AI。
2. 对你平时用的 AI 说：「帮我把这个项目的版面排一下，结论放最前。」回来看：顶上一条写着它改了什么，能退。
3. 点页面上任意一句：跳到那一块。点「回到版面」：回来。
4. 去改那一块的字，再回版面：跟着变了。
5. 在版面上收起一条要办、选一句「批这一处」：时间线上都看得到。
6. 打开「样子」，说一句「像旧报纸，字大一点」：整个软件跟着变。点「退回」：和刚才一样。
7. 配一个很浅的强调色：它告诉你调深了一点。
8. 导出一个网页文件，发到手机上打开：看得清，点一句能到出处。清单里去掉的那块，文件里搜不到。
9. 断开所有 AI：按钮变回「打包」，版面还在页签里，手动也能排。

## 7. 回执（执行窗填）

- 改了什么（commit，按窗）：
- 怎么验的（命令和结果；一千块的首屏时间）：
- 打印那一步走的哪条路：
- 攒下来的「想要什么组件」：
- 还差什么、新发现记在哪：
