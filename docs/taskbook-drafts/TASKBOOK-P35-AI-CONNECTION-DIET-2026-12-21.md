# 产品任务书 P35 —— AI 连接减负（计划四）

> **状态：DRAFT — 未下发**（2026-12-21 写）。不是 ACTIVE，不授权施工。计划三（P34）做完再下发；下发那一窗按 HANDOFF 附录 H 第 6 条重核现状、改首屏、移到 `docs/` 根目录。
>
> **唯一交付**：AI 该直接做的直接做，该问的问，问过的记住；每次来回少带一半废话；新旧两代协议都连得上。
>
> **来历**：六份计划里的第四份。并进来的：P30 草稿、HANDOFF §5.0 第 10a 件和第 13 件的另一半、`DISCOVERED-20261113-5`、`DISCOVERED-20261117-4`、`DISCOVERED-20261110-5`，《新功能&新想法记录》第 2、6、22、25、35、38 条。权限三档是 Ocean 12-21 定的。
>
> **边界**：连接说明的瘦身在计划一已经做完，这里只在它的长度里增减。不改打包正文。不做远程服务。
>
> **给执行窗**：步骤用复选框记；先写会失败的测试。改协议那一步必须先读规范原文。

**目标**：同样一件事，AI 少问一轮、少读一半；你点过「同意」或「不用」的事，它再也不来催。

**做法**：三档权限写进代码，不写进说明书。给所有提议加一本很小的账：谁提的、你怎么定的、哪天。输出按「先给最少、要了再给」重排，用测试锁住长度。

**技术**：Rust `mcp.rs` 为主；库从 v41 升到 v42。

**依据**：仓库外 `~/Desktop/Spool/future-plans-20261221/00-DESIGN.md` 的「设计五」。

---

## 共同规矩

- 推送、发版、改版本号、换装、花钱、对外发布、往正式库里写、改你电脑上 AI 客户端的设置：先问 Ocean，他说「可以」再做。
- 改库只加表、加列；三处版本号一起抬；先在真库副本上跑真迁移。
- 新工具：有 `annotations`，连接说明里提到，明确给不给引擎。连接说明不超过 4,000 个字符，单个工具说明不超过 1,900 个字符（计划一的两条测试照旧过）。
- 私密项目：读不到、不出现在任何回执里。文件可读只认 `ai_access`。
- 主进程零出网；CSP 不改。
- 仓库里没有浏览器环境的测试（只有 `renderToStaticMarkup` 和 node:sqlite 测试库）。点、拖、按键的判断写成纯函数或 store 动作来测，画面用静态渲染测，手感在演示版里试。不为了测试加依赖。
- 提交只带自己改的文件；不用 `git stash`；提交说明不写任何 AI 或工具的名字；每次提交后跑 `CLAUDE.md` §5 的自查。

## 权限三档（Ocean 2026-12-21 定）

| 档 | 包括什么 | 代码里怎么保证 |
|---|---|---|
| 直接做，能撤回 | 置顶、写摘要和块简述、挂下文、改版面的排法 | 立即生效；写明是哪个 AI；你能一下撤掉。AI 置顶每个项目最多 3 块 |
| 等你点 | 替换、更正、挂文件、换新版、删除、移动、换工作区、拆项目、连文件夹、加一直盯着的 | 只能排队，工具里没有直接生效的路 |
| 不许 | 改你写的字、替你收起一条想法 | 根本没有这个工具 |

## 最容易出事的五种情况

1. AI 想置顶第 4 块：拒绝，并告诉它现在顶着哪 3 块，让它自己换，不许它动你顶的。对应任务 1。
2. 提议删除的那几块里，有你写的、有被别处引用的、有挂着文件的：卡片上全写清楚，点之前看得见。对应任务 2。
3. 你拒绝过的提议，三个月后情况变了，它有新理由：能再提，但要说清楚变的是什么。对应任务 3。
4. 只会新协议的客户端连上来，不走原来的握手：照样收得到连接说明，照样算「连过」。对应任务 6。
5. SPOOL.md 正被别的编辑器打开着改，你同时在 Spool 里改「你的规矩」：谁都不能盖掉谁。对应任务 8。

---

## 0. 下发时先做

### 0.1 先读

- HANDOFF §4「MCP 和引擎」；记忆 `mcp-tool-routing-required`、`mcp-tool-annotations-required`、`chatgpt-mcp-forensics`、`isolated-verify-workflow`。
- 任务 6 之前：MCP 2026-07-28 版规范原文（[发布说明](https://blog.modelcontextprotocol.io/posts/2026-07-28/)、[兼容规则](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning)）。

### 0.2 现状（2026-12-21 在 `fd14bdf` 上核的；下发时重核）

| 东西 | 现在 |
|---|---|
| 工具 | 30 个，说明一共 34,709 个字符。计划三之后是 31 个 |
| 置顶 | 只有人能顶（`blocks.pinned`）。没记是谁顶的 |
| 提议 | 七种，各有各的表，过 7 天作废；你点了「不用」就整行删掉，不留痕迹（`followUpItems.ts` 末尾那段注释写着理由：不留拒绝记录） |
| 你怎么定的 | AI 看不到。11-21 0:36 你就确认过的一份文件，AI 之后还在催 |
| 列项目 | `mcp.rs:1813` `list_threads_json`：只能按标题筛。每行约 20 个字段 |
| 只读新加的 | `mcp.rs:3908` `get_blocks_json_since`：带着整张文件清单（2 块正文配 1,800 字，`DISCOVERED-20261110-5`） |
| 协议 | `mcp.rs` `initialize` 约 14210 行：照抄客户端发来的版本号；连接说明只在这个回执里 |
| 关联文件夹 | 一个工作区连一个（`folder_link.rs`）。不能写「还有哪几个相关的」 |
| SPOOL.md | `spool:begin` 到 `spool:end` 归 Spool；下面「你自己的规矩」归你，但只能用别的编辑器改 |

---

## 1. 要做的

窗一：权限和记账（1 到 3）。窗二：找得到、说得短（4、5）。窗三：两代协议（6）。窗四：文件夹（7、8）。

### 任务 1 · AI 能置顶，最多 3 块

**文件**：`schema.sql`、`client.ts`、`mcp.rs`、`blocks.ts`、`BlockItem.tsx`、`assemble.ts`。

```sql
ALTER TABLE blocks ADD COLUMN pinned_by TEXT;   -- NULL = 你顶的；否则是哪个 AI
```

**接口**：新工具 `pin_block { block_id, pin: boolean, why: string }`。`why` 一句话，显示在图钉旁边。

- [ ] **写测试**

```rust
// 一个项目，五块 #1 到 #5；#5 是用户自己顶的；pin(n, true, 理由) 走 pin_block
#[test] fn an_ai_pin_is_signed_and_takes_effect() { pin(1, true, "整个计划在这").unwrap(); assert_eq!(pin_of(1), (1, Some("Codex".into()))); }
#[test] fn the_fourth_ai_pin_is_refused_and_names_the_three() {
    for n in 1..=3 { pin(n, true, "要紧").unwrap(); }
    let e = pin(4, true, "也要紧").unwrap_err();
    assert!(["#1", "#2", "#3"].iter().all(|n| e.contains(n)) && !e.contains("#5")); assert_eq!(pin_of(4).0, 0);
}
#[test] fn an_ai_cannot_unpin_what_the_user_pinned() { assert!(pin(5, false, "").is_err()); assert_eq!(pin_of(5).0, 1); }
#[test] fn pins_made_before_this_version_count_as_the_users() { /* 迁移前 pinned = 1 的行，pinned_by 是 NULL：不占那 3 个名额，AI 去不掉 */ }
```

- [ ] 界面：AI 顶的图钉颜色浅一点，悬停写「Codex 顶的：理由」。点一下，要么去掉，要么「留着，算我顶的」
- [ ] 打包：AI 顶的照样进 Pinned Blocks，行首写 `pinned by an AI`；全是你顶的项目，打包**一字不变**
- [ ] `annotations`：`destructiveHint: false, idempotentHint: true`；进 `ENGINE_EXCLUDED_TOOLS`；提交

### 任务 2 · AI 能提议删除、移动、换工作区

**文件**：`mcp.rs` 新工具 `propose_tidy`；新表；新建 `src/lib/db/tidyProposals.ts`、`src/components/Review/TidyCard.tsx`、`TidyCard.test.tsx`；`proposalsStore.ts`、`librarySignature.ts`、`transfer.ts`（和别的提议表一样不带走）。

```sql
CREATE TABLE IF NOT EXISTS tidy_proposals (
  id           TEXT PRIMARY KEY,
  kind         TEXT NOT NULL,               -- delete_blocks | move_blocks | move_project
  thread_id    TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  block_ids    TEXT NOT NULL DEFAULT '[]',  -- 最多 50 块
  to_thread    TEXT,
  to_workspace TEXT,
  why          TEXT NOT NULL,
  client       TEXT NOT NULL DEFAULT '',
  created_at   INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL             -- 7 天
);
```

**定下来的样子**：一张卡写清：哪个 AI、想干什么、为什么；每一块的编号、谁写的、第一行；三样特别标出来：你写的、被别处引用的、挂着文件的。每块前面能单独去掉勾。按钮「删掉这几块 / 不用」。做完能 ⌘Z 一次全回来（走现有的删除和移动）。

- [ ] **写测试**：`the_tool_only_queues`（调完库里一块没少）；`more_than_fifty_is_refused`；TS：去掉两个勾之后只动剩下的；点之后某一块已经不在了，跳过它并说一句；私密项目提议不了
- [ ] 一个工具管三件事，说明不超过 1,900 字；进 `ENGINE_EXCLUDED_TOOLS`；提交

### 任务 3 · 让 AI 知道你怎么定的

**文件**：新表；新建 `src/lib/db/decisions.ts`、`decisions.test.ts`；`proposalsStore.ts` 每一处同意、拒绝；`mcp.rs` 各 `propose_*`、`suggest_follow_up_item`、`get_project_overview_json`。

```sql
CREATE TABLE IF NOT EXISTS decisions (
  id          TEXT PRIMARY KEY,
  thread_id   TEXT REFERENCES threads(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,    -- 和提议的种类同名
  what        TEXT NOT NULL,    -- 一句话：文件名、那句跟进、要替换的那块的编号和第一行
  fingerprint TEXT NOT NULL,    -- 用来认「又提了一遍」
  client      TEXT NOT NULL DEFAULT '',
  decision    TEXT NOT NULL,    -- approved | rejected | expired
  decided_at  INTEGER NOT NULL
);
```

⚠️ 这推翻一条旧规矩：以前拒绝了不留痕迹，理由是「拒绝记录是垃圾场」。现在留，是因为不留的代价更大（AI 反复催）。限两样：只留 180 天；只给 AI 看，不做成一个页面。

**定下来的样子**：

- `get_project_overview` 多一个 `your_proposals`：最近 30 天、最多 10 条，`{ what, kind, state: "approved" | "rejected" | "waiting" | "expired", when }`。
- 再提一件 90 天内拒绝过的：退回「用户 12 月 20 日说过不用。情况变了的话，在 why 里写清楚变的是什么，再提」。带了新理由（`changed_since` 参数）就放行，卡片上写「上次你说过不用，这次的理由是……」。
- 已经同意过的：退回「已经挂上了，不用再提」。

- [ ] **写测试**

```rust
#[test] fn an_approved_file_is_never_asked_for_again() { decide("file", "runbook.md", "approved", days_ago(1)); assert!(propose_file("runbook.md", None).unwrap_err().contains("已经挂上")); }
#[test] fn a_rejected_line_comes_back_only_with_a_new_reason() {
    decide("follow_up", "盯住学费会不会涨", "rejected", days_ago(30));
    assert!(suggest("盯住学费会不会涨", None).unwrap_err().contains("说过不用"));
    assert!(suggest("盯住学费会不会涨", Some("学校今天发了涨价通知")).is_ok());
    decide("follow_up", "盯住场地", "rejected", days_ago(91)); assert!(suggest("盯住场地", None).is_ok());      // 90 天之后可以再提
}
#[test] fn the_overview_says_what_became_of_each_proposal() { assert_eq!(overview()["your_proposals"][0], json!({ "what": "runbook.md", "kind": "file", "state": "approved", "when": "2026-12-20" })); }
#[test] fn decisions_about_private_projects_are_not_told() { decide_in("private", "file", "工资单.pdf", "approved"); assert!(!overview().to_string().contains("工资单")); }
```

- [ ] TS：八种提议每一种的同意、拒绝、过期都记一行（一张表逐个走一遍）；180 天前的启动时清掉；提交

### 任务 4 · 别名：换个说法也搜得到

**文件**：`schema.sql`（`ALTER TABLE blocks ADD COLUMN aliases TEXT`，JSON 数组）、`mcp.rs`（`add_block`、`propose_blocks`、`set_block_gist` 多一个 `aliases`；`search_blocks_json`）、`src/lib/search/query.ts`、`src/components/Gist/GistBoard.tsx`。

**规矩**：最多 5 个，每个不超过 24 个字。只写「同一件事的另一种叫法」：中英对照、缩写、全称。只给搜索用：不进打包，不进正文，命中了要说「按别名找到的」。你能看、能改、能删。

- [ ] **写测试**：`an_alias_finds_the_block_and_says_so`；`aliases_never_reach_a_pack`；`more_than_five_are_refused_with_the_count`；共用例子 `terms.json` 加两条，两边一起过
- [ ] 排序：按别名命中的排在正文命中的后面；提交

### 任务 5 · 说得短

**文件**：`mcp.rs`。

- `list_threads` 加 `workspace`（名字，写一部分就行）和 `brief`（默认 `true`）：默认每行只给标题、工作区、`thread_id`、摘要、最后一块的时间、`latest_seq`、`todo_open`、捕捉目标。要全部字段就 `brief: false`。
- `get_blocks` 带 `after_seq` 时不带文件清单，只写 `files_changed: true / false`；要清单就 `include_files: true`。
- 每个工具说明不超过 1,900 个字符，加起来不超过 22,000（现在 34,709）。删的是道理和来历，留的是「什么时候用、填什么、会发生什么」。
- 项目摘要超过 150 字：照存，回执里软提醒写成一句。

- [ ] **写测试**：`a_sweep_of_a_hundred_projects_stays_under_12000_chars`；`only_what_changed_carries_no_file_table`；`all_descriptions_together_fit`；旧字段名不改（老客户端照旧读得懂）
- [ ] 前后各量一次，写进回执：列 100 个项目、读一次概览、只读新加的 2 块，各多少字；提交

### 任务 6 · 新旧两代协议都连得上

（原来的 P30。原文的来历和边界照旧，写在草稿里，归档前搬进附录 A。）

- [ ] 先读规范原文，写一页「差在哪」：新版怎么开始一次会话、说明放在哪、版本怎么商量、新旧互连会怎样。主流客户端各用哪一代，查不到就写没查到
- [ ] ⛔ 规范原文和我们以为的对不上（「新版去掉了握手」只是写规划时读到的），停下来问
- [ ] 改：旧的那条路一字不变；新的那条路也拿得到同一份连接说明，也记下是哪个客户端连过
- [ ] **写测试**：`an_old_client_still_connects_exactly_as_before`（逐字比回执）；`a_new_client_gets_the_same_instructions`；`both_are_remembered_as_seen`
- [ ] 用探针和真客户端各连一次（库副本）。要改哪家客户端的设置先问，备份，验完改回；提交

### 任务 7 · 一个项目，几个相关的文件夹

**文件**：新表 `related_folders(id, workspace_id, path, note, created_at)`；`folder_link.rs`、`FolderCard.tsx`、`mcp.rs`。

- 你写路径和一句「放的是什么」。Spool 只存这两样，**不读里面的任何东西**：文件夹里可能有密钥，而会读文件的 AI 自己就能去读。
- `get_project_overview` 的 `folder` 里多一个 `related: [{ path, note }]`；SPOOL.md 由 Spool 管的那一段也列出来。
- 每个工作区最多 10 个；路径不在了写「找不到」，不自动删。

- [ ] **写测试**：`related_folders_are_never_opened`（给一个没有权限读的文件夹，全程不报错）；私密项目的工作区不列；提交

### 任务 8 · 「你自己的规矩」能在 Spool 里看和改

**文件**：`folder_link.rs` 两个新命令、`FolderDialogs.tsx`。

**接口**：

```rust
#[tauri::command] pub fn folder_own_rules(app, workspace_id: String) -> Result<OwnRules, String>;   // { text, stamp }
#[tauri::command] pub fn folder_save_own_rules(app, workspace_id: String, text: String, stamp: String) -> Result<OwnRules, String>;
```

- 只动 `spool:end` 之后的部分；`stamp` 对不上（有人在外面改过）就不写，把外面的新内容给你看，由你合。
- 写之前照现有做法留备份；换行符照原文件的。

- [ ] **写测试**：`saving_touches_nothing_between_the_markers`；`an_outside_edit_is_not_overwritten`；`windows_line_endings_survive`；`a_broken_marker_pair_is_left_alone`；提交

---

## 2. 收尾

- vitest、`npx tsc -b`、`cargo test --lib`、`node scripts/i18n-check.mjs` 全过。
- `server.json`、官网和教程讲工具个数的地方跟着改，只提交，不推送。
- P30 草稿归档；HANDOFF 光标、§5.0、附录 I 相应几条更新。发不发版问 Ocean。

## 3. 不做

- 远程（HTTPS）服务。
- AI 直接删、直接移、直接改你的字。
- 把「你怎么定的」做成一个页面。
- 读关联文件夹里的内容；读别家 AI 存在本机的对话。
- 向量搜索。

## 4. 开工前要 Ocean 定的

1. 任务 6 那一页读完后，改法用哪个。
2. 真客户端验要接哪几家：每接一家要临时改那家的设置，验完改回。

## 5. 什么时候停下来问

- 协议原文和这里写的对不上。
- 要改 AI 客户端的设置文件。
- 工具说明压不到 22,000 字而不丢规矩。
- 真库副本迁移前后有任何一处对不上。

## 6. 验收单（给 Ocean，换装之后）

1. 完全退出再打开你平时用的 AI。问「最近在忙什么」：照样用得上 Spool。
2. 让它把这个项目最要紧的一块顶上去：它直接做了，图钉旁边写着是谁顶的、为什么。
3. 让它顶第四块：它说顶满了，问你换掉哪个。
4. 让它把几块没用的删掉：它说在 Spool 里等你点。打开看：哪些是你写的，标出来了。
5. 点「不用」。过一会儿让它再整理一次：它不再提同一件。
6. 用一个缩写搜一块只写了全称的：搜得到，写着「按别名找到的」。
7. 在右栏的文件夹那里打开「你的规矩」，加一句，存。用别的编辑器打开 SPOOL.md：看得到这一句，上面那段没动。

## 7. 回执（执行窗填）

- 改了什么（commit，按窗）：
- 怎么验的（命令和结果；哪几家客户端、哪一版）：
- 长度前后对比：
- 规范核的结果：
- 还差什么、新发现记在哪：

## 附录 A · 搬来的原文

（下发时从 HANDOFF 附录 I 搬 `DISCOVERED-20261113-5`、`DISCOVERED-20261117-4`、`DISCOVERED-20261110-5`。）
