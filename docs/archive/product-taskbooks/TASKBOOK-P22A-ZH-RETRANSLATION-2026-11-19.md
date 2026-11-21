# 产品任务书 P22A —— 重构中文翻译：App、开箱示例项目、官网、教程的中文按英文重翻

> **状态：COMPLETE — 验收通过**（2026-11-19 下发，11-21 Ocean 看完演示版说「验收通过」，HANDOFF 第 400 条）。官网和教程还没推：推之前要 Ocean 看要发出去的英文（HANDOFF §2）；App 的新中文跟下一次发版走。HANDOFF §5.0 第 2a 件，紧接 P22。编号带 A 是为了不动 P23 – P31 草稿的编号。
>
> **唯一交付**：App 界面、开箱自带的示例项目、官网（首页、故事页、隐私说明）、使用教程的中文，换成按英文原文重翻的版本（Ocean 拿英文分批交 Gemini 网页版翻好、另一窗按代码验收过的回稿）；`mcp.rs` 里写给 AI 的中文跟着改名的术语一起改。英文是正本（HANDOFF 第 389 条），隐私说明也是（第 393 条）。
>
> **来历**：`DISCOVERED-20261118-2`（原文在附录 A）；HANDOFF 第 389、393 条。
>
> **边界**：只换中文，外加为了翻译必须先改对的几处英文（§1 ZH-1）。不改功能、不改库结构、不改按键行为。推送、发版、换装、重拍截图都先问。

---

## 0. 现状（11-19 下发时核的）

### 0.1 材料（仓库外 `~/Desktop/Spool/zh-translation-20261118/`）

- `manifest.json`：1843 条，每条编号对应仓库里的一处（App 1490、官网 290、示例项目 39、教程 16 章、P22 新说法 5、隐私说明 3）。App 那条写着现在的中文 key、英文、用到它的文件。
- `回稿/batch-01` – `batch-20`：**20 批全回来了**，逐批对过编号，一条不缺、一条不多，没有 `【？】`。`回稿/验收记录.md` 是另一窗逐批验收的记录（改了哪些、统一了哪些写法、哪些英文要先改）；Gemini 原稿在 `回稿/gemini原稿/`。
- `术语表-定稿.md`：最后一节是「和现在代码里的中文不一样的」十个改名（待审 → 待确认、库 → 资料库、块摘要 → 块简述、摘要 → 概览、整条取代 → 整条替换、连接文件夹 → 关联文件夹、标为重点 / 取消重点 → 高亮 / 取消高亮、标完成 → 标为完成、打包出来的那份 → 打包结果、不动 → 保持原样）。
- `README.md` 最后一节「给『重构中文翻译』那个任务」写了每一类回稿落在仓库哪里。
- 首页大标题和下面那段不走 Gemini，用 Ocean 自己写的中文（`README.md`「这次没放进来的」一节）。

### 0.2 App 词条（中文就是 key）

- `src/lib/i18n/index.ts`：中文字符串就是 key，`zh` 直接显示 key，`en` 查 `EN` 表；`@context` 后缀用来区分「同一句中文、不同英文」。改中文 = 改 key：调用处、`EN` 表、断言中文的测试一起换。
- 1490 条里 **1172 条要换**，318 条回稿和现在一样；牵动 **119 个源文件**（不含测试；含中文的测试文件有 142 个，哪些断言了界面字要跑了才知道）。
- **换完会撞在一起的有 20 组**（两条旧 key 译成同一句中文）。其中 15 组英文也一样，合成一条就行；**5 组英文不一样**，要给其中一条加 `@context`：删除项目（Delete project / Delete projects）、设为捕捉目标（Set as capture target / Set capture）、高亮（Highlight / highlight）、你写的（yours / Written by you）、关闭（Close / Off）。
- 有些新中文正好等于另一条的旧中文（甲换成乙、乙换成丙）：替换要一遍做完，不能一条一条顺着换。
- `scripts/i18n-check.mjs` 查 `MISSING`（调用了 `EN` 表里没有的 key）和复数写法。

### 0.3 示例项目

- `src/lib/db/client.ts` 的 `TUTORIAL.zh`、`INBOX_TITLE`、`UNSORTED_THREAD_TITLE`，`src/lib/db/demoSeed.ts` 的 `DEMO_PROJECT.zh`。
- 切换语言时按原文逐字匹配认出老库里的示例块：旧中文要挪进 `formerly`，老用户的示例项目才认得出来。**`formerly` 现在只能存一版**（`client.ts:1405`），已经存着更早版本的那些块，换进新中文以后最早那版就认不出了——施工时先核，再定怎么办（§5 停下来问）。
- 官网截图用的 shell 种子 `scripts/seed-demo-library.sh` 只有英文，这一件不用改（记忆 `demo-project-two-copies` 说的「改一份要改两份」是英文那份）。

### 0.4 官网、隐私说明、教程

- 官网：`scripts/site-zh-strings.mjs` 的 `ZH` / `HEAD`，生成 `site/zh/*.html`（`node scripts/build-site-zh.mjs`；`npx vitest run scripts/build-site-zh.test.mjs`）。
- 隐私说明：中文正文是手写的整段 `scripts/site-zh-privacy.html`；`build-site-zh.mjs` 第 144 行一带的注释和 `site-zh-privacy.html` 第一行说「中文是正本」，要一起改。英文页 `site/privacy.html` 开头那句（现在「This English translation is provided for convenience; the Chinese original is authoritative.」）改成「This English version is authoritative; the <a href="zh/privacy.html" …>Chinese translation</a> is provided for convenience.」，和中文一起改、一起上线（第 393 条）。回稿的段内换行要去掉（中文段落里的换行会显示成一个空格）。上线那天中英两页开头的日期一起改。
- 教程：仓库外 `~/Desktop/Spool/P19-guide-20261111/text/guide-zh.md`，同一个文件夹里的 `scripts/build_guide.py --strict` 出 `site/zh/guide.html`。脚本认得几个中文小标题（注意、Windows 上、截图……），回稿已经照它写。教程里第 9 章节选的 SPOOL.md 用 App 实际写出的中文。
- 教程截图（`site/assets/guide/zh/`）和官网中文截图是旧界面上的字，换完要重拍——**不在这一件里**（§3）。

### 0.5 `mcp.rs`

写给 AI 的中文约 1200 处，不在这一件里；**只改十个改名术语出现的地方**（不然 AI 跟用户说「待审」，界面上写「待确认」）。`t!` / `ts!` 宏里的中文给中文用户看，也要跟着改名。

### 0.6 要先改对的英文（`验收记录.md` 末尾两节）

- 能直接改的（英文写的东西 App 里没有，改成 App 实际的说法）：
  1. A0699：英文引用的 “What this project watches for” App 里没有（跟进面板上是 “What should this project watch?” / “Watching for”）。
  2. 第一个示例项目第 4 块：pinned blocks “lead the pack as Key Points”，打包里那一节现在叫 `## Pinned Blocks`。
  3. 示例项目 starter:ai:b6：“my notebook” 应为 “my library”。
  4. 英文隐私说明写按 “Find it”，App 上的按钮是 “Look for it”（A0239）。
- 要 Ocean 定的（§4 第 1 问）：官网 / 故事页 / 隐私说明里的 “follow-up goals” / “goal drafting”（App 里没有 goal 这个词）；三处说「AI 最先读你的话」（starter:welcome:b3、官网 l1-p、l3-p；打包里批注印在摘录后面，见 `DISCOVERED-20261118-1`——`验收记录.md` 里写的「每一块里批注当标题排在摘录前面」在打包里不对，11-19 查 `src/lib/pack/assemble.ts` 核过，只有 App 窗口里批注画在块的顶部）；官网 w3-p “Spool is the memory they do not have”（拿 memory 自称，和 P22 的说法不一样）。

### 0.7 只有中文、没有英文的字（`README.md`「只有中文、没有英文原文的字」）

前端三处：`RefBlockItem.tsx:77`「（已删除）」、`blocks.ts:1400`「(无来源)」、`LibraryTransfer.tsx:21` 导出文件名里的「库」；Rust 和启动失败页四处：`pack.rs`、`transfer.rs` 的报错，`capture.rs` 菜单栏兜底文字，`main.tsx` 启动失败页。英文界面下这些照样显示中文。要不要这一件补，§4 第 3 问。

---

## 1. 要做的（按这个顺序）

### ZH-1 · 先改对英文

- §0.6 能直接改的四处；§4 第 1 问定了的几处。改完的英文要重出中文的，照新英文译（这几条不发 Gemini，我照术语表和验收记录的写法译，回执里列出来给 Ocean 看）。
- 验收：`node scripts/i18n-check.mjs` 不报；官网重新生成后测试绿。

### ZH-2 · App 词条

- 脚本（放 scratchpad，不进仓库）读 `manifest.json` + 回稿，生成「旧 key → 新 key」表：`@context` 后缀照留；§0.2 那 5 组英文不一样的撞车，给其中一条加 `@context`；15 组英文一样的合成一条。
- 一遍替换：只换引号里**整个字符串正好等于旧 key** 的地方，范围是 manifest 写的文件 + `EN` 表 + 测试文件；不碰注释。
- 去掉 `README.md` 说没人用的三条旧词条（让 AI 维护、AI 活动、没有新增块），先核真的没人用。
- 验收：`node scripts/i18n-check.mjs` 无 `MISSING`；`npx tsc -b`；`npx vitest run` 全绿（断言中文的测试跟着换的，回执里点名）；`grep` 旧 key 在 `src/` 里只剩 `formerly` 和注释。

### ZH-2b · 只有中文的字补英文（第 396 条）

- 前端：`RefBlockItem.tsx` 的「（已删除）」、`blocks.ts` 合并块时写进来源的「(无来源)」、`LibraryTransfer.tsx` 导出库的默认文件名，走 `t()`。
- Rust：`pack.rs`、`transfer.rs` 的报错，`capture.rs` 菜单栏兜底文字，跟界面语言走（先看 `mcp.rs` 的 `t!` / `ts!` 怎么拿语言，能复用就复用）；`main.tsx` 启动失败页（那时设置还没读出来，按系统语言判）。
- 验收：英文界面下这几处都是英文；对应的 Rust / vitest 测试中英各一条。

### ZH-3 · 示例项目

- `TUTORIAL.zh`、`INBOX_TITLE`、`UNSORTED_THREAD_TITLE`、`DEMO_PROJECT.zh` 换成回稿；旧中文进 `formerly`。
- 验收：`client.test.ts` 里切换语言、老库认示例块的那几条照样过；新加一条测试：存着上一版中文的老库切到英文能认出来。

### ZH-4 · `mcp.rs` 改名术语

- 十个改名在 `mcp.rs` 写给用户 / AI 的中文里逐个换；英文不动。
- 验收：`cargo test --lib` 绿（golden 有变就重生成并逐行看 diff，只许改名那几处变）。

### ZH-5 · 官网和隐私说明

- `ZH` / `HEAD` 换成回稿（第 13、14、15、20 批）；首页 `hero-h1` / `hero-sub` 用 Ocean 自己写的中文；隐私说明正文换成第 16 批（去段内换行），改「正本」的两处注释，英文页开头那句一起改。
- 官网和隐私说明里引用的按钮、菜单名和 ZH-2 的新中文逐个对上。
- 验收：`node scripts/build-site-zh.mjs`；`npx vitest run scripts/build-site-zh.test.mjs` 绿（测试里写死的中文跟着换）；中文首页、故事页、隐私说明本地截图逐段看过；全站中文搜不到旧术语（待审、整条取代……）和「笔记」自称。

### ZH-6 · 教程

- `guide-zh.md` 换成第 17 – 19 批 + 第 20 批的开头那段（改前备份 `guide-zh.md.before-p22a`）；加粗的按钮名和 ZH-2 对上。
- 验收：`build_guide.py --strict` 缺图 0；`site/guide.html`（英文）零改动。

### ZH-7 · 收尾

- 全量：`npx tsc -b`、`npx vitest run`、`node scripts/i18n-check.mjs`、`cargo test --lib`。
- 隔离构建一个演示版看一眼中文界面（记忆 `isolated-verify-workflow` §42：不碰真库；要抢前台先问）。
- 回执；推送、发版、换装、重拍截图按 §4 第 2 问的答案另问。

## 2. 收尾规矩

- 每一步一个提交，只带自己改的文件（不用 `git stash`，提交前看 `git diff --stat`）；提交说明不加任何署名、不写执行用的工具名；每次提交后跑 `CLAUDE.md` §5 那条自查。
- 做完按 HANDOFF 附录 H 第 4 条：回执、首屏 COMPLETE、移进 archive、HANDOFF §2 和 §5.0 跟着改。

## 3. 不做

- `mcp.rs` 里改名术语以外的中文；`src/lib/ai/compress.ts` 的压缩实测报告；语言切换里的「中文」「语言 / Language」、侧栏字标「思簿」。
- 重拍教程中文截图和官网中文截图（App 中文换了以后另起一件）。
- 宣传片（中文配音版）。
- README（只有英文）。
- 改功能、改库结构、改按键行为。

## 4. 要 Ocean 定的（11-19 三问都答了，HANDOFF 第 394 – 396 条）

1. **§0.6 那三处英文先改对再翻吗**（follow-up goals、「AI 最先读你的话」、「Spool is the memory they do not have」）——**甲 三处都改**：drafting follow-up goals → suggesting what a project should watch；l1-p 末句 → every AI you hand it to sees them marked as yours；l3-p → your own words marked as yours；w3-p → each keeps its own memory of you, in its own words. Spool keeps one record in yours；示例项目「AIs read them first」同样意思。推送前整批给 Ocean 看。
2. **什么时候上线**：官网和教程的中文引用的是 App 的新按钮名，可 App 的新中文要等下次发版才到用户手里。——**乙 官网和教程先上**：P22A 做完就推（连同 P22 的英文；推之前照旧问），App 下次发版。
3. **§0.7 只有中文的那几处这一件补不补英文**。——**乙 全补**：前端三处 + Rust 报错 + 菜单栏兜底文字 + 启动失败页，并进 ZH-2 之后单列一步 ZH-2b。

## 5. 什么时候停下来问

- 推送（会重新部署官网）、发版、改版本号、换装、花钱、往 Spool 正式库里写。
- `formerly` 只能存一版、换进新中文会让更早的老库认不出示例块：先报现象和改法，再动。
- 回稿和 App 实际界面对不上、又不在验收记录里的：记下来，成批问，不自己改译文的意思。
- 想改清单以外的英文：记 HANDOFF，问。

## 6. 验收单（给 Ocean）

1. 打开演示版（中文），从左栏点到设置，扫一遍：读着顺不顺，有没有还是旧说法的（待审、整条取代……）。
2. 第一次打开时的三个示例项目，读第一个。
3. 官网中文首页、故事页、隐私说明（本地或上线后），读首屏和隐私说明开头那句。
4. 中文教程，读开头和第 1 章。
5. P22 的验收单第 2 条（中文首页读一遍）在这里一起做。

## 7. 回执（执行窗填）

- **改了什么（commit，都没推）**：
  - `41c1c91` ZH-1 英文先改对：官网 follow-up goals（首页两处、隐私说明三处、故事页一处）、l1-p / l3-p「AI 最先读」、w3-p 拿 memory 自称；隐私说明按钮名 Find it → Look for it；App 跟进说明里引用的面板名；示例项目英文三块（旧英文进 formerly，formerly 改成能存好几版）。
  - `0bdd6de` ZH-2 App 界面：1170 条中文 key 换成回稿（调用处、`EN` 表、断言界面字的测试）。和回稿不同的三处：厂商名「通义千问」照旧（回稿写 Qwen，和「智谱 GLM」不一致）；工作区太大那句照旧用万字；几条多出来的行首空格去掉。撞车且英文不同的 6 组加了 `@context`（删除项目@many、设为捕捉目标@short、高亮@inline、你写的@legend、关闭@off、添加@review）；英文相同的 15 组合并；三条没人用的旧词条删掉。
  - `2955658` ZH-2b 只有中文的字补英文（第 396 条）：前端三处；`pack.rs`、`transfer.rs`、`images.rs` 的报错和菜单栏兜底文字跟界面语言走（`mcp.rs` 新加 `ui_lang_now()` / `zh_en()`，每次现读设置）；启动失败页跟系统语言。
  - `3aa59b5` ZH-3 示例项目：两个入门项目和示例项目换成回稿（欢迎项目第 3 块照新英文我自己译）；旧中文全进 formerly，改了名的项目加 formerTitles / formerSummaries。
  - `58bb341` ZH-4 `mcp.rs`（和 `compress_sweep.rs` 同一份提示词）里的十个改名。
  - `681c99b` ZH-5 官网首页、故事页 289 条 + 三页 head；首页大标题用 Ocean 自己写的中文；隐私说明中文正文换成第 16 批、英文页开头改成英文为准、日期 2026-11-19。
  - `261d804` ZH-6 中文教程（仓库外 `guide-zh.md`，改前备份 `guide-zh.md.before-p22a`），重出 `site/zh/guide.html`。
- **怎么核的**：`npx tsc -b` 干净；`node scripts/i18n-check.mjs` 无缺失；`npx vitest run` 152 个文件、1392 条全过（新加：合并记号中英、改译前的中文入门项目 / 示例项目切到英文）；`cargo test --lib` 330 过（新加：拒绝导出、菜单栏兜底各验中英）；`npx vitest run scripts/build-site-zh.test.mjs` 14 / 14；`build_guide.py --strict` 两页 13 章 50 图缺 0，英文教程零改动、中文教程页面结构和改前一样。替换是脚本一遍做完的（只换「整个字符串正好等于旧 key」的字面量）；改完再跑一遍，源码里除了「新 key 正好等于别的条目的旧 key」那两处连环改名，没有旧 key 留下。测试里只自动换了 `t('…')` 的参数，其余按失败信息逐条改（周回顾解析的是 AI 写的标签，那几处是数据，不改）。中文首页本地用 WebKit 截过 1280 宽。查过：中文三页和中文教程里没有旧术语、没有拿「笔记」自称。
- **和回稿不同、要 Ocean 知道的**：官网中文页自己的东西照旧（报名按钮和说明指问卷星、邮件主题中文、宣传片说「中文配音」——回稿照英文页写成了 SurveyMars 和「英文旁白」）；Pack 截图说明里截图上看得到的 Full Record 不译，保留「阅读规则原本就是英文」那句（「保存笔记」改成「保存内容」）；中文隐私说明的表单服务写问卷星。
- **还差什么**：
  1. ~~ZH-7 的演示版目检~~ 11-21 演示版已重建（第 399 条）：`~/Desktop/Spool/Spool-Demo-v0.7.4/Spool-video.app` 换成当前源码（`com.oceanjin.spool.demo074`，Developer ID 签名，构建目录 `~/Movies/Spool-video/build/demo074-r1/`，日志 `build-p22a.log`；上一版留在同目录 `Spool-video-0.8.2-p20-before-p22a.app`），二进制里只有 demo074 的数据目录；数据换成 P19 的 `zh-T4open` 快照（中文、求职例子，原来的数据挪进 `snapshots/_auto-backup/20261121-170634`）。⚠️ 演示版有捕捉授权，一起来就装了自己的双击 ⌥ 监听、会和正式版抢 ⇒ 停掉、在它自己的 settings.json 里写 `captureDisabled: true`（暂停捕捉手势：监听照装但事件全放行，⌘⇧K 也注销）再后台起；`lsof` 核过只开 demo074 的库。等 Ocean 自己打开看。看完要拍「第一次打开」的三个入门项目时用 `snap.py t0 zh`。
  2. 推送：P22 的英文和这一件一起推，推之前给 Ocean 看要发出去的英文（见 HANDOFF §2 那张清单）。
  3. HANDOFF 里新记的三件要 Ocean 定：`DISCOVERED-20261119-1`（英文隐私说明只写了 SurveyMars，中文首页用的是问卷星——英文是正本了，最好两个都写）、`-2`（首页 w3 那张卡的标题和新正文对不上）、`-3`（SPOOL.md 那段中文还写「待审」）。
  4. App 的新中文要下次发版才到用户手里；中文教程和官网中文截图是旧界面（第 395 条接受了这段时间对不上），换完要重拍。
  5. 回稿整体语气有几处偏书面（「该块已移至」「请先打开该项目」），另一窗验收过，这一件没再改；Ocean 读演示版时看到哪句别扭，记下来成批改。
- **新发现记在哪**：HANDOFF 附录 I `DISCOVERED-20261119-1` – `-3`；`验收记录.md` 里「批注在打包里排在摘录前面」不对，写在本任务书 §0.6。

## 附录 A · 搬来的原文（2026-11-19 下发时从 HANDOFF 附录 I 搬走，那里只留「已下发到 P22A」）

#### DISCOVERED-20261118-2 · 重构中文翻译：中文全部按英文重翻

- 路线：P · 类型：文案 · 严重度：P2 · 状态：approved（第 389 条，紧接 P22）· 11-19 下发成 P22A，active
- 来源：Ocean 11-18 下发 P22 时的拍板：「P22 改成只做英文。中文这一轮一个字都不碰」；现在的中文到处生硬，英文是正本
- 范围：App 界面、开箱自带的示例项目、官网（首页、故事页、隐私说明）、使用教程的中文，全部按英文原文重翻
- 怎么翻：Ocean 拿英文分批交给 Gemini 网页版做。批次文件、对照表和说明在仓库外 `~/Desktop/Spool/zh-translation-20261118/`（`README.md`、`manifest.json`、`batch-01` 到 `batch-19`；回稿放在 `回稿/`，同名文件）；那份 `README.md` 末尾有一节写给接这个任务的窗口：每一批回稿落在仓库哪里、怎么验
- 首屏中文：用 Ocean 自己写的那版（在那份 `README.md` 里），不发 Gemini
- P22 改过的英文（`hero-h1`、`hero-sub`、`site/index.html` 首页 head 那几样对应的 `HEAD['index.html']`、`guide-en.md` 的 `## start` 第一段、README 不用翻）：等 P22 定稿后再补一小批；清单在 P22 任务书的回执里
- 隐私说明：**已定：英文为正本，第 16 批照常发**（第 393 条）。英文页 `site/privacy.html` 开头那句（现在是「This English translation is provided for convenience; the Chinese original is authoritative.」）**在这一件里改**，和中文正文一起改、一起上线，改成：`This English version is authoritative; the <a href="zh/privacy.html" hreflang="zh-Hans" lang="zh">Chinese translation</a> is provided for convenience.`（P22 不碰隐私说明）。中文页的对应说法跟着中文正文一起换，`scripts/site-zh-privacy.html` 整段按英文重翻
- 连带要守的：改示例项目要两份一起改（记忆 `demo-project-two-copies`）；官网和教程里加粗的按钮、菜单名要和 App 新中文逐个对上；App 里的字走 i18n，`node scripts/i18n-check.mjs` 要过
- 验收标准：上面四处的中文都换成按英文重翻的版本；官网 `npx vitest run scripts/build-site-zh.test.mjs` 绿；教程 `build_guide.py --strict` 过；中文首页、中文教程开头说的是「想清楚了，再问 AI」；P22 验收单第 2 条（中文首页读一遍）挪到这里
- 建议位置：§5.0 第 2a 件
