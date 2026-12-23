/* Chinese copy for the site, keyed by the data-i18n attributes in the English
   HTML. Build input only — scripts/build-site-zh.mjs bakes these strings into
   site/zh/*.html, so this file is not shipped to the browser.

   The English page and the product behavior are the factual source. Chinese is
   rewritten for clarity rather than mirrored word by word. Terms stay stable:
   Workspace 工作区; Project 项目; note/block 笔记; annotation 批注;
   the action 打包 and its output Pack; source label 来源标注; Follow Up 跟进;
   Weekly Review 周回顾; proposal/review queue 提议/待审队列;
   retire/correction 作废/更正; Input Monitoring 输入监控;
   Accessibility 辅助功能; Automation 浏览器自动化. */

/* 问卷星 — the beta sign-up on the CHINESE page (2026-11-05). The English page has its OWN form,
   on SurveyMars (问卷星's international arm), hard-coded in site/index.html: 问卷星 is a
   Chinese-language site on mainland servers, so a reader arriving from HN gets a slow page they
   cannot read. The questions: ~/Movies/Spool-video/review/survey-2026-11/01-signup-v3.md.

   ⛔ **A LINK, deliberately, not an embedded iframe.** An embed would load the form service's
   scripts for every visitor who merely scrolls past — contacting a third party from a page whose
   whole claim is that it contacts nobody. A link moves that moment to the click, where the
   visitor can be told what it means first (beta-note).

   ⛔ **The link and the note saying where the answers go ship together or not at all** — they
   live in different files, so build-site-zh.test.mjs asserts the pairing.

   The feedback section used to link an eight-question survey too (2026-08-22,
   docs/FEEDBACK-FORM-2026-08-22.md). 2026-11-18, Ocean: both copies deleted, feedback is email
   only — so that section must not link a hosted form again. */
const ZH_BETA_FORM_URL = 'https://v.wjx.cn/vm/r7aA0kE.aspx';

/* <head> per page: the English HTML's title/description/OG text has no
   data-i18n hook, so it is listed here per page instead. */
export const HEAD = {
  'index.html': {
    title: 'Spool——先想明白，再问 AI',
    description:
      '专为耗时数周的事而做。在任何软件里看到有用的内容，都能顺手写一句你的看法存下来，交给任意 AI，每一步都留在你电脑的同一份记录里。AI 可以往里补充内容；但你写下的字，只有你能改。',
    ogTitle: 'Spool——先想明白，再问 AI',
    ogDescription:
      '专为耗时数周的事而做。在任何软件里看到有用的内容，都能顺手写一句你的看法存下来，交给任意 AI，每一步都留在你电脑的同一份记录里。AI 可以往里补充内容；但你写下的字，只有你能改。',
    ogImageAlt:
      'Spool 窗口界面：左侧为工作区和项目列表，右侧为项目内保存的各条内容，附带时间、来源和用户自己的批注',
  },
  'privacy.html': {
    title: 'Spool——隐私政策',
    description:
      'Spool 隐私政策：没有账号，没有服务器，没有遥测统计，Spool 自身也不会上传任何数据。由你决定何时将内容交给其他程序。',
  },
  'story.html': {
    title: 'Spool 是怎么做出来的——产品与工程手记',
    description:
      'Spool 如何成为本地优先的项目上下文中枢：产品闭环、三入口架构、AI 写入边界、发布凭证、实测数据、故障复盘与能力边界。',
  },
};

/* Body copy, keyed by data-i18n. */
export const ZH = {
  /* Navigation shared by the generated pages. */
  'nav-video': '视频',
  'nav-how': '怎么用',
  'nav-faq': '常见问题',
  'nav-guide': '指南',
  'nav-story': '故事',
  'nav-privacy': '隐私',
  'nav-dl': '下载',

  /* Hero. */
  'hero-h1': '先想明白，再问 AI。<br>每一步，都有迹可循。',
  'hero-sub': '专为那些动辄耗时数周的事而做——一份申请、一篇论文，或是一个反复权衡的决定。<br><br>看到值得留下的内容，复制，连按两下 <span class="kbd">⌥</span>（Windows 下为 <span class="kbd">Ctrl</span>），顺手写一句你的看法。它会连同出处一起，收进对应的项目里。<br><br>等你理清了思路，再把这些积累整份交给你常用的 AI，其中你写的每一句都会清晰标明出自你手。如果你允许，AI 也可以往项目里补充内容，并署上它自己的名字——但你写下的字，只有你能改。',
  'dl-btn': '下载 macOS 版',
  'dl-btn-win': '下载 Windows 版',
  'chip-free': '免费',
  'chip-arch': 'Apple Silicon Mac · Windows x64',
  'chip-notarised': 'macOS 版已通过 Apple 公证',
  'chip-offline': '离线可用',

  /* The promo in the hero (2026-11-05: it replaced the interactive demo). The Chinese page plays
     the Chinese-voiced file; build-site-zh.mjs moves it under ../assets/ like every asset. */
  'promo-src': 'assets/spool-promo-zh.mp4?v=ff242acc',
  'aria-promo': '两分钟看懂 Spool：工作时随手存下发现的内容，把项目先后交给 Claude 和 Codex，以及一周后回来继续推进。中文配音。',
  'promo-play': '<span class="hero-play-label">观看 2 分钟视频</span>',

  /* The beta call: the banner on every page, and the block under the hero. */
  'beta-banner': 'Spool 正在招募首批内测用户。<a href="./#beta">报名参与 →</a>',
  'beta-k': '招募内测用户',
  'beta-h': '帮我一起测试 Spool',
  'beta-p': '我正在找这样的朋友：手头正有一件至少还要做两周的事——一份申请、一篇论文，或是一个反复权衡的决定——愿意用 Spool 推进两周，之后花大约十分钟填一份反馈问卷。入选的每一位都会免费获得 Spool 终身使用权。内测还没开始：现在报名，开始时我会联系你。',
  'beta-cta': `<a class="btn btn-primary" href="${ZH_BETA_FORM_URL}" rel="noopener noreferrer" target="_blank">报名参加内测</a>`,
  'beta-note': '报名表托管在问卷星上，你填写的信息会保存在他们的服务器里。有疑问？发邮件到 <a href="mailto:jinhz0531@gmail.com?subject=Spool%20%E5%86%85%E6%B5%8B">jinhz0531@gmail.com</a>。',

  /* The recurring problem. */
  'moment-k': '那些你每次都要重新写一遍的背景',
  'moment-p': '周一，你新开一个对话，把前因后果从头敲一遍：这是个什么项目、给谁用的、已经定下了什么、试过又放弃了什么。周三，又开一个新对话——你再敲一遍，这回写得更短，却把真正重要的部分漏掉了。<em>用上 Spool，这些都在你推进工作的过程中顺手存好了。点一下、粘贴过去，AI 就能直接从你眼下的实际进度接手。</em>',

  /* Who it is for. */
  'w1-h': '花几个月做一个项目',
  'w1-p': '已经排除掉的 bug、选定的库和当初选它的理由、第二周就放弃的方案。新开对话时，AI 不会再带着你绕回早就走出来的死胡同。',
  'w2-h': '一门课、一篇论文，或一个正在钻研的领域',
  'w2-p': '课上没听懂的那句话、之后必须引用的论文、终于让你豁然开朗的那个解释。到了复习的时候，AI 会拿你自己的资料来考你，而不是网上泛泛的内容。',
  'w3-h': '三个 AI 客户端，三份独立的记忆',
  'w3-p': '不同的软件、不同的窗口，各自用自己的话记着你。Spool 用你自己的话留一份统一记录——复制一次，贴进哪个都能用。',

  /* How it works. */
  'how-k': '怎么用',
  'how-h': '存下、留好、交出去',
  'l1-n': '01 · 存下',
  'l1-h': '一个键，不用多想。',
  'l1-p': '复制任意内容，连按两下 <span class="kbd">⌥</span>——Windows 下为 <span class="kbd">Ctrl</span>。内容会直接收进你正在做的项目里，连同出处一起记下——精确到浏览器的具体标签页。确认弹窗出现时，光标已经停在批注框里：写下你为什么想存下这一段，不想写就点一下别处跳过。你写下的话比摘录本身更长久，而且以后交给任何一个 AI，都会标明出自你手。',
  'l2-n': '02 · 留好',
  'l2-h': '是列表，不是对话框。',
  'l2-p': '你存下的所有内容，都按时间顺序叠放在同一个项目下。只有两层结构——先是工作区，再是项目。不用建文件夹，也不用挑标签。下周再回来，最新记下的几条就能准确告诉你上次停在哪里。',
  'l2-p2': '项目里能放的不止一行行文字：拖进去的文件会一直跟着项目；内容里写到的日期，在过期前会标在项目顶部提醒你；某条内容不作数了，你可以把它标为不作数，或者在下面写上更正。旧内容还留在原处，只是下面多一行说明它后来的变化。你写下的任何字都原封不动留着——不管是你自己还是别的东西，都不会把它覆盖掉。',
  'l3-n': '03 · 交出',
  'l3-h': '点一下，就能粘贴。',
  'l3-p': 'Spool 会把整个项目整理成纯文本：你写的话标明出自你手，读到的内容保留出处，AI 写的部分也会单独标出方便你核对。你可以直接粘贴给任何 AI——或者自己通读一遍，快速找回思路。整份内容都在你本机拼接好并放进剪贴板，不会发往任何地方；同一个项目，每次打包出来的结果都完全一致。',

  /* The Pack excerpt itself stays English because it is real product output. */
  'pack-h': '这就是交出去的内容。<br>你能看懂，AI 也能看懂。',
  'pack-p': '这不是 AI 替你总结的摘要——而是你存下的一条条内容本身，按顺序排好，每一条都还带着出处。下面是 Spool 导出的一份真实项目内容，除标明处外未作任何改动。',
  'pack-cap': '这是真实输出，仅在一处做了省略：阅读规则后文还有 4,192 个字符，在标注位置做了截断。<b>Full Record</b> 下面的所有内容都与 Spool 实际生成的分毫不差。<b>#4</b> 没有标注来源——那是你写的，上面的规则会告诉 AI 给它最高权重。<b>#5</b> 是 AI 通过 MCP 写回的：带有署名，排在你那一条的下面而不是覆盖它，并且写明了它回应的是哪一条。<br>（阅读规则原本就是英文，因为它们写给模型读取；你用什么语言保存内容，Pack 就保留什么语言。）',
  'pack-s1-h': '出处始终跟着内容',
  'pack-s2-h': '你自己的话单独区分',
  'pack-s3-h': 'AI 写的内容会署名并关联对应条目',
  'pack-full': '展开查看完整的真实打包结果示例',

  /* Meaningful visual descriptions translated at build time. */
  'alt-capture-page': '完整的浏览器捕捉画面：窗口里是一篇 IBM 文章，顶部显示着标签页和网址，右上角浮现出 Spool 的捕捉卡片',
  'alt-capture-source-detail': '同一浏览器捕捉画面的特写，展示文章的标签页标题以及 ibm.com 网址',
  'alt-capture-toast': 'Spool 的捕捉卡片：显示已存下的文字、目标位置「学习 / 机器学习课程」、来源标签页标题，以及写有你输入内容的批注框',
  'alt-project-window': '完整的 Spool 窗口：左侧是工作区、项目和已存条数面板，右侧是单个项目按时间排列的内容',
  'alt-project-source-detail': '第 2 条和第 3 条内容的特写：第 2 条保留了「第 7 讲课件 · Safari」来源标注、用户的批注和摘录段落；第 3 条保留了「AI 对话 · Safari」来源标注',
  'alt-project-ai-detail': '第 4 条和第 5 条内容的特写：先是用户的修订计划，紧接着是一条带有「Claude · MCP」来源标注的 AI 内容，里面附有指向第 4 条的引用',
  'aria-keep-magnifier': '完整的项目窗口，其中两处内容区域已放大展示；在窄屏上可在图片内左右滑动查看',
  'aria-brand-video': 'Spool 图标拼合动画：依次出现琥珀色底块、玻璃圆盘与线圈，随后浮现外侧线头和 Spool 字标',

  /* Mid-page download. */
  'mid-cta-p': '整个流程就是这么简单。装好软件，选个项目，就可以开始存内容了。',
  'mid-cta-fine': '免费 · Apple Silicon Mac（arm64），已由 Apple 签名 & 公证 · Windows x64，暂未签名',

  /* Compounding value. */
  'grow-k': '接着，它会越积越厚',
  'grow-h': '第一周，省去你重复打字的功夫。<br>第六周，帮你找回早已忘记的细节。',
  'grow-p': '第一天就能派上用场：存下三条内容，粘贴一次，就省得把背景重新敲一遍。六周后，同一个项目里已经攒下了你早已不记得自己做过的决定、再也找不回来的链接，还有当初排除某个方案的原因——而这一切，依然只需点那一下就能全部交出去。你的用法一点没变，只是攒下的家底越来越厚了。',
  'grow-p2': '软件会替你记着数。在侧边栏的角落里，你存下的内容会一圈圈绕成线轴：满一百条绕满一轴，接着开始下一轴。',

  /* Break reminder (0.6.0). */
  'break-k': '它也照顾着你',
  'break-h': '它懂得效率与健康之间的平衡。',
  'break-p': '连续工作到一定时间，Spool 会把自己的窗口锁定五分钟：正中间显示倒计时，其余画面全部变暗。点一下就能提前结束；什么都不做，到点也会自动解除。连续工作多久提醒一次由你来定——30、60 或 120 分钟——也可以把整个功能关掉。',
  'break-p2': '它只计算你真正在用的时间：Spool 处于前台，而且你有操作。切去别的软件几分钟只会暂停计时，不会清零；笔记本电脑睡了一下午，也不会把你根本没工作的一小时算在里面。',
  'break-p3': '默认设为 60 分钟，这个数字不是我们拍脑袋定的。《英国运动医学杂志》2026 年的一项研究让 19,342 名成年人每隔 30、60 或 120 分钟起身活动五分钟。每 30 分钟一次对缓解疲劳和改善情绪效果最好，但能坚持下来的人太少；每 60 分钟一次是大家最能长期坚持的节奏——而且工作完全没受影响。<a href="https://doi.org/10.1136/bjsports-2025-111221">Diaz et al., BJSM 2026</a>',

  /* MCP. */
  'mcp-k': 'MCP——不止于复制粘贴',
  'mcp-h': '手动粘贴过去，<br>或者让 AI 直接来读。',
  'mcp-p1': '两条路通向同一个结果：让 AI 了解你的项目。第一种在任何浏览器标签页里都能立刻上手；第二种只需配置一次，之后就再也不用手动复制粘贴了。',
  'route-a-tag': '方式 A · 无需安装任何东西',
  'route-a-h': '打包再粘贴',
  'route-a-p': '点一下，粘贴一次，任何 AI、任何网页标签页都能用。这就是产品的完整核心——只用这一步的人也不会少任何功能，哪怕电脑上根本没装任何 AI 客户端也能照常使用。',
  'route-a-cost': '只是每次需要你自己手动搬运。',
  'route-b-tag': '方式 B · 连接一次即可',
  'route-b-h': '让 AI 直接读取你的项目',
  'route-b-p': '只要你授权，你平时在用的 AI 客户端就能自己打开 Spool：读取数周积累的上下文，搜索所有项目，并把整理出的内容写回对应的位置。你再也不用复制粘贴，直接开口问就行。',
  'route-b-cost': '只需在 Spool 的设置里打开一个开关，再重启一下那个客户端。',
  'cg1-h': '聊天类软件',
  'cg1-p': '像平时一样直接在对话框里提问就行。在 ChatGPT 客户端里，这指的是 Codex 对话——普通的 ChatGPT 对话运行在 OpenAI 的服务器上，访问不到你的电脑。',
  'cg2-h': '编程类工具',
  'cg2-p': '在编辑器的 AI 面板里，或者直接在终端里提问。',
  'cg-note': '不管用哪一种，你都不用离开手头的界面——Spool 只负责把内容递过去。点一下按钮，Spool 就能替那六款客户端写好 MCP 配置。重启客户端加载配置后，Spool 会显示有没有真正连上。用的软件不在列表里？从 Spool 里复制一小段配置粘贴过去就行。具体怎么用就写在那个按钮旁边：一小段话，你可以直接发给 AI，也可以自己看一遍。',
  'mcp-note': '上面的截图和文字用的是专门为此搭建的演示资料库，里面不包含任何私人信息。',

  /* AI writes and review boundaries. */
  'gate-k': '当 AI 写回内容时',
  'gate-h': '它会署上自己的名字，有风险的操作都要等你点头。',
  'gate-p': '连上的 AI 可以往项目里补充内容——这也是连接它的主要意义。它写下的内容会标明出自哪个客户端，排在你自己写的内容下面，绝不会覆盖原文。它改不了你写的任何一条，也删不掉任何一条。',
  'gate-more': '哪些操作会停下来等你确认',
  'gate-2h': '凡是会动到旧内容的操作，都要等你确认',
  'gate-2p': '指出某条旧内容已经过时、把一段长文字拆分到好几个项目里，以及请求读取你拖进去的文件——这三类操作都会先停在待确认队列里。由你逐条查看，决定留下还是丢弃。',
  'gate-3h': '只做更正，绝不抹掉',
  'gate-3p': '当你存下的某条内容已经过时，AI 可以标出它要更正的那一句话。旧内容还留在原处，只是下面多一行说明更正了什么。',
  'gate-x1': '<b>文件有独立的开关。</b>你添加到项目里的文档，默认从一开始就允许 AI 读取。你可以逐个文件关掉开关，关掉后 AI 就必须先征得你同意才能读。',
  'gate-x2': '<b>标为不作数的权限只归你一人。</b>你可以把某条内容标为不作数；它会从打包结果里移出，但仍留在资料库中并可正常搜索，而且打包结果里也会明确写明略去了部分内容。',
  'gate-x3': '<b>开关就在手边，一秒切换。</b>读取权限默认关闭，需要你手动打开。它下面还有第二个写入开关，打开读取后默认开启——关掉它，AI 就只能读取你的项目，不能做任何改动。',

  /* Follow Up and Weekly Review. */
  'watch-k': '在你没盯着的时候',
  'watch-h': '告诉它要盯着什么。没有变化时，它绝不打扰。',
  'watch-p': '用大白话写几行这个项目真正关心的事——比如等拍板的决定、可能会变的网页，或是值得再核对一遍的数字。Spool 会把这几行原封不动交给你已经装好的命令行 AI 去查，查到的结果会和其他内容一样，排在同一个队列里等你确认。要是没新消息，它就一声不吭。另外，周回顾可以一次扫遍所有项目；它没有联网搜索工具，也有自己单独的回顾界面。',
  'watch-3': '<b>这是 Spool 里唯一会调用联网搜索工具的操作</b>——而且只针对你亲手写下的那几行跟进项。周回顾，以及建议项目该盯着什么，都不会获得联网工具，不过它们仍会把所需的上下文传给你配置的 CLI 服务商。捕捉、整理、搜索和打包全程都在本地完成，离线也能用。装好 Spool 时引擎默认关闭，你在哪打开的，就能在哪关掉。',

  /* Download and trust. */
  'trust-k': '下载前先了解',
  'trust-h': '你装到电脑上的到底是什么',
  'perm-h': 'macOS 会向你要哪些权限，分别用来干什么',
  'perm-p1': '这一步常让人意外，所以先把话说在前面。Spool 需要<strong>输入监控</strong>权限，才能在任何软件里监听连按两下 <span class="kbd">⌥</span> 的操作。<strong>辅助功能</strong>则是可选的，作用有两点：一是 Spool 触发捕捉后吞掉第二次按键，避免同时误触其他也用这个手势的软件；二是让捕捉卡片自动接管键盘焦点，不用先点进输入框就能直接写批注。',
  'perm-p2': '第一次从浏览器里捕捉内容时，macOS 还会再问一次，请求允许 Spool 与该浏览器通信。有了这个权限，存下的内容就能一并记下你当时在看的标签页，而不只是浏览器名字。',
  'perm-p3': '拒绝输入监控，连按两下 <span class="kbd">⌥</span> 就用不了，但自定义的捕捉快捷键依然有效。拒绝辅助功能，捕捉也能照常工作，只是可能同时打开占用同一手势的其他软件，而且得先点一下批注框才能打字。拒绝浏览器的自动化权限，捕捉同样不受影响，只是来源会退回到只显示浏览器名称。无论选哪一项，都不会让 Spool 擅自往外发送任何数据。',
  'perm-win': '<strong>在 Windows 上不需要授予任何权限。</strong>连按两下 <span class="kbd">Ctrl</span> 是通过 Raw Input 读取的，既不需要申请权限，也不是杀毒软件有理由警惕的那种键盘钩子。Windows 上记下的来源是你复制时那个窗口的标题；在 Edge、Chrome、Firefox 里，就是网页的标题。',
  't1-h': 'macOS 版已公证，Windows 版暂未签名',
  't1-p': 'Mac 安装包已使用 Apple Developer ID 签名并通过 Apple 公证，因此 macOS 可以直接打开，不会弹出「来自身份不明的开发者」的警告。仅支持 Apple Silicon 芯片——Intel 芯片的 Mac 虽然能下载，但无法打开。Windows 安装包<strong>暂未签名</strong>，首次运行会被 SmartScreen 拦截：点击「更多信息」，再点「仍要运行」即可。这一点下载前知道，总比下载后再遇到强。两个平台目前都需要手动下载新版本，这也意味着软件永远不会自己联网检查更新。',
  't2-h': '一个文件，存在你自己的电脑上',
  't2-p': '所有的工作区、项目、存下的内容和批注，全都保存在一个 <code>spool.db</code> 文件里。复制、备份、删除都随你便。不用注册账号，不用把数据托付给服务器，也没有任何订阅需要取消。',
  't3-h': '没有任何追踪，你不打开开关，数据就不会离开电脑',
  't3-p': '没有数据分析，没有遥测，没有崩溃上报，Spool 自己的进程甚至发不出任何网络请求——程序里根本没内置 HTTP 客户端。内容只会在你主动打开的通道上离开你的电脑：把打包结果粘贴进某个服务、启用 MCP 客户端、让你自己装的命令行 AI 建议项目该盯着什么、执行跟进或生成周回顾，或者打开 API 引擎让 Spool 帮你压缩项目。前三种情况，数据交给对方程序后由对方决定如何处理；用 API 引擎时，请求由一个随软件附带的独立子进程发出，用的是你自己填的 key，走的是你自己的额度。Spool 只在你按下捕捉快捷键，或者在 Mac 上按下截图快捷键的那一刻读剪贴板，平时绝不碰。',
  't4-h': '一个人独立开发——包括亲手清空自己数据库的那天',
  't4-p': '没有公司，没有融资，也没有产品路线图会议。开发过程是边做边记录的，里面也如实写了那天发生了什么，以及我做了哪些改动来杜绝再犯。开发日志是公开的；源码目前尚未开源。',
  'priv-link': '阅读完整隐私政策 →',
  'maker-link': '它是怎么做出来的——以及出过哪些岔子 →',

  /* FAQ. */
  'faq-k': '常见问题',
  'faq-h': '大家最先问到的几件事',
  q1: '能在 Intel 芯片的 Mac 上运行吗？',
  a1: '目前不行。安装包仅支持 Apple Silicon（arm64）——在 Intel 芯片的 Mac 上能下载成功，但打不开，目前也没有提供 Intel 版本。',
  q2: '有 Windows 版或 iPhone 版吗？',
  a2: 'Windows 版有——0.5.0 是第一个支持它的版本。它是 x64 架构，捕捉快捷键是连按两下 <span class="kbd">Ctrl</span> 而不是 <span class="kbd">⌥</span>，安装包也还没签名，所以 SmartScreen 会提醒你一次。iPhone 版没有——目前根本没有这个版本，我宁可直接把话说清楚，也不想为一个不存在的东西挂个候补名单。',
  q9: 'AI 能修改或删除我写的内容吗？',
  a9: '不能。AI 只能往项目里新增明确署上它自己名字的内容。如果它提出旧内容里的某句话已经过时，这个提议会停在待确认队列里，等你点头才生效。把某条内容标为不作数，以及删除操作，只有你本人能做。AI 写的任何内容，都不可能冒充成你写的。',
  q10: '需要 API key 或付费的 AI 套餐吗？',
  a10: '日常使用不需要。通过 AI 客户端读取项目，用的就是你在那个软件里原有的套餐；跟进功能调用的是你电脑上已经装好并登录的命令行 AI，走的也是那个订阅本身的额度。只有一个可选功能需要 key：<b>API 引擎</b>，它可以让 Spool 帮你压缩项目，或者检查哪些旧内容已经被后面的新内容取代。这个功能默认关闭，只有你手动打开并粘贴 key 才会启用，每次运行消耗你自己的额度。',
  q11: '一定要连接 AI 才能用吗？',
  a11: '不用，就算一直不连，功能也一点不打折。把项目打包后复制粘贴，在任何浏览器标签页里都能交给任意 AI 使用，电脑上不用额外装任何东西。',
  q3: '为什么是免费的？',
  a3: '背后没有服务器，没有账号系统，也没有公司运营，几乎没什么需要收费的成本。它由一个人独立开发，而且完全运行在你自己的电脑上。',
  q4: '如果你以后不维护了，我存的东西怎么办？',
  a4: '它们依然原封不动地留在原地：你电脑上的那一个 <code>spool.db</code> 文件，采用标准的 SQLite 格式——市面上很多软件都能直接打开。就算 Spool 不在了，你存下的东西也不会跟着消失。',
  q5: '如果我平时不太用 AI，这软件还有用吗？',
  a5: '有用，不过相当于只用了一半功能。单是把整个项目打包成清晰易读的纯文本，本身就很值了——隔了一周重新捡起手头的事，大多数人就是靠从头读一遍这份打包结果找回状态的。',
  q6: '怎么更新版本？',
  a6: '目前需要手动更新：下载新的 dmg 安装包或 Windows 安装程序，直接覆盖替换旧版本就行。现在还没有自动更新通道，这也意味着软件永远不会自己联网检查更新。',
  q7: '它会一直盯着我的剪贴板吗？',
  a7: '不会。Spool 只在你用捕捉键的那一瞬间读剪贴板——macOS 上是 <span class="kbd">⌥</span>，Windows 上是 <span class="kbd">Ctrl</span>；在 Mac 上，你按截图快捷键时也会看一眼，好分清你要捕捉的是截图还是刚复制的字。其他任何时候都不会读。它不会后台轮询，也不会保存你的剪贴板历史。',
  q8: '需要自己花精力整理归类吗？',
  a8: '一共只有两层——先是工作区，下面是项目——打开软件时这两层就已经建好了。没有文件夹，也没有标签。你捕捉的所有内容，都会直接存进你标为当前在做的那个项目里。',

  /* Brand, CTA and footer. */
  'brand-cap': '图标含义：俯视视角下的一只线轴，线头正缓缓抽出。',
  'cta-h': '别再一遍遍从头解释同一个项目了。',
  'cta-p': '免费，离线可用，无需注册账号。',
  'cta-fine': 'Apple Silicon Mac（arm64），已签名并公证 · Windows x64，暂未签名 · 无需账号 · 无任何追踪 · <a href="https://github.com/KIM-ocean-HZ/spool/releases">GitHub 上的全部版本</a>',
  'fb-k': '用过之后',
  'fb-h': '跟我说说用得怎么样。',
  'fb-p': 'Spool 没有账号，也没有任何遥测——你的使用情况一点都不会传到我这里，这也意味着软件本身没法向我汇报任何问题。无论是用着顺手还是出了故障，只有你开口告诉我，我才会知道。',
  'fb-l-what': '遇到了什么情况，或者希望它增加什么功能',
  'fb-l-where': '版本号和操作系统（选填）',
  'fb-l-reply': '你的邮箱，方便我回复你（选填）',
  'fb-send': '生成邮件',
  'fb-note':
    '点这个按钮会打开你电脑上的邮件软件，并自动填好内容，发不发完全由你决定——这个网页不会擅自发出任何信息。',
  'fb-alt': '或者你也可以：<a href="mailto:jinhz0531@gmail.com?subject=Spool">直接给我发邮件</a> · <a href="https://github.com/KIM-ocean-HZ/spool/issues/new/choose">在 GitHub 上提 Issue</a> · <a href="https://github.com/KIM-ocean-HZ/spool/releases">关注 Releases 页面</a>获取新版本动态。',

  'foot-copy': 'Spool 思簿 · © 2026 · 保留所有权利',
  'foot-home': '首页',
  'foot-story': '开发故事',
  'foot-feedback': '意见反馈',
  'foot-privacy': '隐私政策',

  /* The story page (story.html). Long-form, so the copy is keyed element by
     element like the homepage rather than replaced as one hand-written body:
     the architecture diagram and the responsive figures stay in one place. */
  'story-skip': '跳到正文',
  'story-nav-aria': '主导航',

  'story-toc-aria': '故事目录',
  'story-toc-title': '目录',
  'story-toc-user': '谁适合用',
  'story-toc-product': '它能做什么',
  'story-toc-arch': '三个入口',
  'story-toc-privacy': '隐私与写入',
  'story-toc-release': '签名与公证',
  'story-toc-measurement': '实测改变了什么',
  'story-toc-failures': '故障与修复',
  'story-toc-boundaries': '边界',

  'story-h1': 'Spool 是怎么做出来的',
  'story-lede': '一份产品与工程手记，记录一个本地优先的项目上下文中枢：它为谁而做，什么会越过网络边界，AI 可以写什么，以及哪些地方是真正用起来之后才改的。',

  'story-user-h': '谁适合用',
  'story-user-p1': 'Spool 适合那些同时推进好几条长期工作线、却不得不在互不相通的工具之间来回切换的人：研究者、研究生、开发者，以及独立做产品的人。大家共同的消耗不在于「做记录」，而在于每次新开一段 AI 对话，都得把同一个项目从头拼凑一遍——哪篇论文最关键、哪个方案已经试过、行不通，上周以来又变了什么。',
  'story-user-p2': '这款产品的目标刻意定得很窄：重新回到一个项目，只需一次粘贴，而不是去聊天记录、邮件、浏览器标签页和模糊的记忆里「考古」。它处在文档工具的上游。一个项目就是一份安静、只追加不覆盖的记录流水，而不是多人协作白板，也不是 Notion 的替代品。',
  'story-user-disclosure': '<strong>调研边界。</strong>第一个版本是开发者拿自己多项目并行的真实工作量亲自试用打磨出来的。这带来了不少有价值的推翻与重来，但它不算外部用户调研；面向其他用户的验证，仍是发布之后要走的一步。',

  'story-product-h': '它能做什么',
  'story-product-p': '三个动作构成一个闭环，其中任何一步的核心路径都不依赖大模型。',
  'story-flow-aria': 'Spool 产品闭环',
  'story-flow-1-t': '捕捉',
  'story-flow-1-d': '复制后连按两下 Option，把剪贴板内容连同时间和来源归档；同时弹出的确认浮层可以让你顺手写下当时觉得它值得留下的理由。',
  'story-flow-2-t': '项目',
  'story-flow-2-d': '把零散片段按时间顺序收进流水记录，整个结构严格只有两层：先是工作区，下面就是项目。',
  'story-flow-3-t': '打包',
  'story-flow-3-d': '把当前项目组装成确定性的 Markdown，可直接粘贴进任何 AI 客户端。同一天里，同一个项目打包出的字节内容完全一致。',

  'story-alt-capture': '隔离演示版中的 Spool 捕捉画面：浏览器页面留在原位，右上角弹出 Spool 确认浮层，显示已捕捉的来源和批注输入框',
  'story-cap-capture': '隔离演示版中的捕捉画面：浏览器页面留在原位，Spool 则在角落里确认这段内容已存好。',

  'story-arch-h': '三个入口是如何协作的',
  'story-arch-p': '桌面界面、MCP 服务器和 CLI 引擎插槽，是围绕同一份本地数据源的三个入口。下面这张图把「运行在你的电脑上」和「属于 Spool 自身进程」明确分开，让你能直接看清网络边界，而不必靠猜。',
  'story-arch-scroll-aria': '架构图；在窄屏设备上可横向滑动查看各个组件与网络路径',
  'story-arch-svg-aria': 'Spool 架构：GUI 和捕捉浮层在本地连接到 Rust 与 Tauri 核心以及一个 SQLite 数据库。spool --mcp 模式通过 stdio 与外部 MCP 客户端通信。核心会将 Claude Code、Codex CLI 或 Gemini CLI 作为子进程拉起，并在开启 API 引擎时拉起内置的 spool-ai 子进程。共有三条独立的网络路径连出本机，分别来自上述子进程和 MCP 客户端；Spool 自身进程不发送任何 HTTP 请求。',
  'story-arch-svg-title': 'Spool 的本地架构与三条对外网络路径',
  'story-arch-svg-desc': 'Spool 进程内部包含桌面 GUI、捕捉浮层、Rust 与 Tauri 核心、spool --mcp 的 stdio 服务器，以及一个 SQLite 数据库。外部 MCP 客户端通过 stdio 与之连接。核心进程可以将 Claude Code、Codex CLI 或 Gemini CLI 作为独立子进程拉起；开启 API 引擎后，也会拉起内置的 spool-ai 子进程。这三类外部程序分别通过三条独立的网络路径连接各自的服务商，Spool 自身进程没有任何箭头通向网络。',
  'story-arch-your-mac': '你的电脑',
  'story-arch-one-binary': 'SPOOL · 单个本地程序',
  'story-arch-gui': '桌面 GUI',
  'story-arch-overlay': '捕捉浮层',
  'story-arch-overlay-sub': '全局手势 · 本地窗口',
  'story-arch-core-1': '捕捉 · IPC · 策略',
  'story-arch-core-2': '确定性打包器',
  'story-arch-core-3': '子进程边界',
  'story-arch-core-4': '无 HTTP 客户端',
  'story-arch-db-1': '单个本地文件',
  'story-arch-db-2': '单一真实',
  'story-arch-db-3': '数据源',
  'story-arch-mcp-sub': 'stdio MCP 服务器',
  'story-arch-client': '外部 MCP 客户端',
  'story-arch-client-sub': 'ChatGPT 桌面端中的 Codex',
  'story-arch-client-mono': '由客户端自行连接服务商',
  'story-arch-cli': 'CLI 引擎子进程',
  'story-arch-cli-sub': 'Gemini CLI · 不支持跟进',
  'story-arch-cli-mono': '用户自行安装 · 用户自行登录授权',
  'story-arch-api': 'API 引擎子进程',
  'story-arch-api-sub': '默认关闭 · 使用你自己的 key',
  'story-arch-api-mono': '应用内唯一的网络套接字',
  'story-arch-provider-1': 'MCP 客户端的服务商',
  'story-arch-provider-1-sub': '网络路径 1 · 位于 Spool 之外',
  'story-arch-provider-2': 'CLI 的服务商',
  'story-arch-provider-2-sub': '网络路径 2 · 位于 Spool 之外',
  'story-arch-provider-3': '你指定的接口地址',
  'story-arch-provider-3-sub': '网络路径 3 · 你自己的 key',
  'story-arch-flow-local': '本地',
  'story-arch-flow-spawn': '拉起子进程 + stdio',
  'story-arch-path-1': '网络路径 1',
  'story-arch-path-2': '网络路径 2',
  'story-arch-path-3': '网络路径 3',
  'story-arch-no-http': 'Spool 自身进程不发送任何 HTTP 请求。',
  'story-arch-boundary': '网络边界——只有这三条高亮路径会穿过它',
  'story-cap-arch': '这里的网络边界是实实在在的，直接划在进程边缘，而不只是一句承诺：外部 MCP 客户端、你亲自登录过的 CLI，以及在你手动开启 API 引擎后启动的内置 <code>spool-ai</code> 子进程，各自去连接对应的服务商。Spool 自身进程既不发 HTTP 请求，也不监听任何网络端口——它压根没有把 HTTP 客户端编译进去。API 引擎是唯一持有 key 的通道，默认关闭，直到你手动打开为止；而且 key 存在系统的「钥匙串」里，不会放进 Spool 的配置文件。',
  'story-arch-p2': '界面窗口和捕捉浮层都在本地与 Rust/Tauri 核心通信，而核心只管着一个 SQLite 数据库。运行 <code>spool --mcp</code> 会通过 stdio 把同一份资料库开放给 AI 客户端；而 CLI 引擎位则会把 Claude Code、Codex CLI 或 Gemini CLI 作为独立进程启动。其中 Gemini 支持周回顾和建议项目该盯着什么，但不支持执行跟进。API 引擎是第三条也是最新加入的通道：它会启动软件内置的小型可执行程序 <code>spool-ai</code>，从 stdin 读入一条 JSON 请求，发起一次 HTTPS 调用，再写回一条 JSON 响应。它拒绝明文 <code>http://</code>，而且 key 只通过 stdin 传入——绝不走命令行参数，免得本机其他进程都能读到。三条通道守着同一条界线：哪些事由 Spool 在本地做，哪些事交由另一个进程联网完成。',

  'story-alt-project': '隔离演示资料库中的「机器学习课程」项目界面，展示了固定的工作区与 Spool 侧边栏、按时间排序的编号块、充当标题的批注，以及右侧的 AI 客户端动态栏',
  'story-cap-project': '当前项目界面一览：左侧是固定导航和 Spool 面板，中间流水记录里是带编号的块，批注可以直接充当标题，右侧则是 AI 客户端的动态。',

  'story-privacy-h': '隐私与写入边界',
  'story-privacy-p': '读取和写入是两项分开的权限。内容只有在用户自己安装并授权的程序里才会离开本机；每条路径具体由哪个程序联网，也都标得清清楚楚。',
  'story-table-aria': '网络与写入路径；窄屏设备上可横向滑动查看',
  'story-th-path': '路径',
  'story-th-what': '允许传出的内容',
  'story-th-client': '联网客户端',
  'story-td-1-a': 'MCP 客户端',
  'story-td-1-b': '客户端从本地 stdio 服务器主动读取的内容',
  'story-td-1-c': '外部 AI 客户端',
  'story-td-2-a': 'CLI 引擎操作',
  'story-td-2-b': '所选操作需要用到的项目块',
  'story-td-2-c': 'Claude Code、Codex CLI 或 Gemini CLI；其中 Gemini 不支持跟进',
  'story-td-3-a': '其他所有情况',
  'story-td-3-b': '无',
  'story-td-3-c': '无',

  'story-rule-1': '<strong>AI 可以追加，但不能覆盖。</strong>机器写入的块带有服务端强制标记的来源标注，无法替换用户亲手写的块。',
  'story-rule-2': '<strong>AI 不能冒用用户的名义。</strong>系统会记下每条批注是谁写的，因此机器写的批注会明确显示为机器视角，不会混同于你自己的判断。',
  'story-rule-3': '<strong>AI 可以提议更正，最终由用户拍板。</strong>原始内容依然可见、可搜索，把内容标为不作数只能由人来操作。',

  'story-alt-writeback': '当前隔离演示版的项目详情：用户编写的第 4 号块后面紧跟着第 5 号块，后者带有 Claude · MCP 标记，并附有指向前面原始来源的引用',
  'story-cap-writeback': '当前版本中的写入边界示例：一条署名 <span class="nowrap">Claude · MCP</span> 的块追加在用户的原始来源后面，并引用了它；既没有覆盖原文，也没有冒充用户本人。',

  'story-release-h': '分发、签名与公证',
  'story-release-p': '在 macOS 上，Spool 直接以经过 Developer ID 签名并通过 Apple 公证的磁盘映像分发。之所以不走 Mac App Store，是因为沙盒机制与系统级的全局捕捉手势冲突。应用程序和磁盘映像需要分开验证：用户下载的是外层映像包，光有内部应用过了公证、外层磁盘映像没过公证是不够的。Windows 安装包由 CI 自动构建，在首个版本中以<strong>未签名</strong>形式发布——代码签名证书是一笔持续的开销，而这个平台还没被验证过；在下载页上装作没这回事，只会比 SmartScreen 的警告更糟。',
  'story-release-kicker': '发布凭证',
  'story-release-title': 'v0.4.0 签名与公证回执',
  'story-dt-app': '应用提交',
  'story-accepted': '已通过',
  'story-dt-dmg': 'DMG 提交',
  'story-dt-commit': '打了标签的提交',
  'story-dt-artifact': '构建产物',
  'story-dd-gatekeeper': '<code>accepted</code> · <code>source=Notarized Developer ID</code> · 两项产物均通过',
  'story-evidence-source': '来源：<a href="https://github.com/KIM-ocean-HZ/spool/blob/main/docs/CASE_STUDY_LEDGER.md#12-release-record">Case Study Ledger §1.2</a>，记录于 2026-08-08。',
  'story-release-link': '<a href="https://github.com/KIM-ocean-HZ/spool/releases/latest">前往 GitHub 查看该发布版本及附件</a>。官网上固定不变的下载链接，指向与带版本号的安装包一同发布、文件名固定的那份副本。',

  'story-measurement-h': '实测改变了什么',
  'story-measurement-p': '案例研究台账记录了每一个公开数据背后的命令与原始凭证。有两项实测结果不只是在描述成品的状态，而是直接改写了产品的开发优先级。',
  'story-m2-h': '去重只是一次性的救急',
  'story-m2-p': '实测发现，一组重复内容就占了<strong>打包结果的 13%</strong>。把旧块标为不作数，既当场压下了体积，又让旧块继续留在资料库里供日后检索。',
  'story-m3-h': '外部写入路径足够直观，AI 能自己摸索通',
  'story-m3-p': '仅凭一句大白话指令，外部客户端就新建了一个项目，并存入了 <strong>11 个块</strong>，平均每块 <strong>970 个字符</strong>。中途遇到 <strong>2 次报错</strong>也没靠人工帮忙就自己恢复了，最后还调用打包工具检查了自己的成果。',
  'story-measurement-cost': '另一次真实联网搜索测试花费了约 <strong>$0.45</strong>，暴露出了模拟测试和光看提示词时根本没发现的问题。',

  'story-failures-h': '真正改变了系统的几次故障',
  'story-failures-p': '复盘里真正有价值的不是那次临时补丁，而是事后留下来防患于未然的护栏。',
  'story-f1-h': '正式数据库被清空了',
  'story-f1-p': '一次开发版构建遇到了更新的正式库结构，结果直接走上了无条件重建数据库的分支。事后从 SQLite 空闲页里抢救出了 <strong>33 个块</strong>，但所有项目标题全丢了。这次事故留下的长期机制包括：遇错即停的数据库迁移策略、带跨语言版本校验的具名迁移注册表、迁移前自动快照、本机隔离构建，以及一条铁律——首次运行的初始示例数据只能在数据库为空时写入。',
  'story-f2-h': '一条提示词规则在首次实战中就失灵了',
  'story-f2-p': '跟进结果本应附上来源链接，但 <strong>3 条提议里有 2 条</strong>漏掉了，因为模型把链接全堆在了结尾的回复正文里。把提示词改得按字段精确约束后，下一轮实测的 <strong>5 条提议全部</strong>带上了链接。由此立下的规矩很简单：写进提示词的话，要等真实运行验证过，才算模型真的会这么做。',
  'story-f3-h': '所有自动化检查全绿，构建好的应用窗口却是一片空白',
  'story-f3-p': '一个状态选择器每次调用都会分配新数组，引发了无限重渲染；而整套自动化测试里没有任何一步会真正打开构建好的应用窗口。现在，发布验证把亲眼检查隔离环境下的已签名构建列为必选项——再也不靠「编译通过」去推断界面正常。',

  'story-boundaries-h': '边界，而不是承诺',
  'story-b1': '<strong>双平台支持，但深度并不对等。</strong>Windows 版在 0.5.0 加入，资料库和捕捉手势都与 Mac 版相同（手势通过 Raw Input 而非键盘钩子读取）。没有同步移植过去的是 macOS 专属的焦点处理和浏览器标签页来源识别，因此 Windows 版只会记录来源应用名称，不会记下你当时正在看的具体网页。',
  'story-b2': '<strong>不支持自动更新。</strong>有新版本时，需要手动前往发布页直接下载安装。',
  'story-b3': '<strong>源码可见，保留所有权利。</strong>代码仓库未附带允许复用或二次分发的开源许可证。',
  'story-b4': '<strong>有两项检查仍需人工把关。</strong>经过系统授权的捕捉手势位于模拟事件的上游，而构建好的应用里的 webview 也不能单靠模拟点击去验证；这两项都会交由真人实测，不会包装成全自动流程。',
  'story-b5': '<strong>Spool 不是服务器、云同步服务、团队协作空间，也不是文档编辑器。</strong>它只保存一份本地项目记录，并为你已经选好的工具准备好上下文。',

  'story-demo': '<a href="./#video">首页上的两分钟视频</a>用演示版完整走了一遍同样的闭环——捕捉、整理进项目、交给 AI；上方截图则来自当前的隔离桌面构建版。',
  'story-colophon': 'Spool 由 Ocean（<a href="https://github.com/KIM-ocean-HZ">KIM-ocean-HZ</a>）设计与开发。源码、路线图以及完整的产品准则都放在 <a href="https://github.com/KIM-ocean-HZ/spool">GitHub</a> 上；所有可复现的公开数据则记录在 <a href="https://github.com/KIM-ocean-HZ/spool/blob/main/docs/CASE_STUDY_LEDGER.md">Case Study Ledger</a> 中。',
};
