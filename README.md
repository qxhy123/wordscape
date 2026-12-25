# 言洲 Wordscape · 新概念英语 × 标准日本语 × 词光 × 走遍美国

新概念英语第一至四册与标准日本语六册的逐句语法与用词教程，合并了 [Word Atlas（词光）](https://github.com/designfuchen/word-atlas) 词汇图鉴与原创口语剧《现代版走遍美国 · Brooklyn Days》。整个站点是 React 前端“言洲 Wordscape”，在线入口为 <https://qxhy123.github.io/wordscape/>（旧 `/app/` 地址会跳转到根路径）；今日 / 课程 / 口语 / 词光 / 练习 / 我的均在同一应用中，课程覆盖新概念四册与标日六册逐句点读、精读解析、整课工坊与自主造句。

`app/` 是 React + Vite 源码；课程数据保留在各册源目录，再由 `scripts/build-app-data.mjs`、`build-app-course.mjs`、`build-app-readings.mjs`、`build-app-jvocab.mjs` 生成到 `app/public/data/`（私有课文等经 `scripts/sync-r2.sh` 上传到资源源）。

## 本地运行与访问

`cd app && npm install && npm run dev` 会在 http://127.0.0.1:5189 启动开发服务器，并把仓库根目录的数据挂在 `/__site`；也可执行 `cd app && npm run build && node scripts/serve.mjs`，在 http://localhost:8765/ 提供构建后的站点（同时支持局域网访问与同步）。外部词典链接需要联网。

| 册别 | 入口 | 学习内容与范围 |
| --- | --- | --- |
| **今日** | `#/` | 跨英/日双语今日待办、上次续读、四册与标日六册总入口 |
| 第一册 | `#/books/1` | 原书144课按相邻两课组成72组，2237个分析单位 |
| 第二册 | `#/books/2` | 原书96篇课文正文，181段，1055个分析单位 |
| 第三册 | `#/books/3` | 60篇，162段，1302个分析单位 |
| 第四册 | `#/books/4` | 48篇，153个源段块，752个分析单位 |

词汇区入口是 `#/atlas`（书房 `#/readings`），日语工具入口是 `#/kana`、`#/kanji`、`#/jvocab`、`#/expressions`，口语剧入口是 `#/spoken`，我的页是 `#/me`；各册页头与各工具之间均已互通。

### 阅读器增强功能

- **进度追踪、五步流转与视觉**：每课顶部提供**五步吃透本课进度条**（课文精读 / 词光核心词 / 自主造句 / 整课工坊 / 难句留存）及下一步建议，支持「✓ 标记本课已精读」与侧边栏打勾；页头提供**字号（标准/偏大/大号）**与**主题（自动/浅色/深色）**切换，跨英/日阅读器共享。
- **跟读录音 A/B 对比、整句听写与盲听快捷键**：每句拆解卡片支持纯本地 `MediaRecorder` **跟读录音 +「原音→我的 A/B 对比」**以及**整句听写逐词 Diff**；点击「盲听模式」或按 `B` 遮盖原文与句意；英/日听读均支持快捷键 `Space`（播/停）、`←/→`（切句）、`R`（重播）、`S`（0.8× 慢速），英语另支持 `L`（单句循环）。
- **跨册 `⌘K` 全局检索与 SRS 难句复习**：英四册（5,346 句）与标日六册（5,700 句）均支持按 `⌘K` / `Ctrl+K` 跨册检索；每句可点击 `☆ 收藏`，在 `#/bookmarks` 集中回看，英语难句另支持 `#/bookmarks/review` **中译英主动召回 + 逐词 Diff + D1/D3/D7/D14/D30 间隔复习**。
- **局域网移动伴侣、全站快照与可选 AI 批改**：运行 `node scripts/serve.mjs` 后可在同一 Wi-Fi 的 iPad / iPhone 上流畅访问全套 2.8 GB 音频与词库，并自动通过 `user-data.json` 同步进度；`#/me` →「数据与备份」的「全站数据快照」支持全站单文件 JSON 备份恢复；英/日造句练习的题目卡提供可选 BYOK / 本机 Ollama 批改入口（未配置时不联网批改，API Key 不随同步或快照导出）。

第一册的 `L01` 对应第1–2课，`L101` 对应第101–102课。每组包括奇数课实际对话或短文，以及偶数课**原书已经完整印出的句型示范**；示范单独标记，不冒充对话的后续发言。纯图片、词表、填空、需选择的斜杠替代项和重复抄写不补造为英文正文。对话只展示原书实际印出的说话者，不自行给无标签例句指定人物。

第二至四册收录课文正文，不把听录音提问、独立图片说明、词表、中文注释或课后题目混入文章。每册具体页码、材料范围、扫描疑点及核图记录见本册 `source/extraction-report.md`。

## 怎样精读每句话

每个源分析单位都有中文句意、主干、上下文解释和 `deepDive`。先看谁做什么、谁处于什么状态，再读“逐层还原这句话”和具体原文片段的语法说明。用词部分解释本句义、词性、搭配形式、近义表达的区别，并提供新的双语例句。长句分别说明真实分句、从句和省略，不只贴标签；短答、感叹和承前片段也保留，不假装每个单位都是独立完整句。

“放回上下文理解”逐句说明对话角色、前后指代、转折、铺垫和人物判断。关键表达另有“语气、语境与分寸”：包括态度、语体、适用场合、可能失礼或误解之处，以及更直接或更客气的替换。普通陈述不硬套成讽刺。人物的传言、偏见、推测和玩笑归给相应说话者，不改教成客观事实。

从句卡可分别进入句法推导、用词和表达深讲。示例：

- `#/read/1/L129?s=L129-S023&view=grammar`
- `#/read/2/L50?s=L50-S012&view=wording`
- `#/read/2/L50?s=L50-S012&view=usage`

语法索引只收录实际讲解的结构；筛选仅过滤句卡，原文段块仍完整。可点击“隐藏语法分析”先自拆，再显示核对。句子 ID 在册内稳定，跨册相同 ID 不是同一句。

## 美式英语逐句听读

在 `#/books/1`、`#/books/2`、`#/books/3` 或 `#/books/4` 打开任一课文单元，点击标题下的「课文视频」即可离线观看。第一册按原阅读器的 72 个双课单元制作，收录奇数课正文和偶数课印出的完整句型示范；片中以 `PATTERN` 标明句型示范。第二、三、四册分别为 96、60、48 支视频，每课一支。

字幕可选双语、英文、中文或关闭；播放模式可选顺序播放、整片循环、单句循环或逐句暂停。可切换语速、选句重播，或点「精读本句」回到对应的语法和用词分析。「听写本句」会暂时关闭字幕，播放本句后自动暂停，输入英文即可逐词核对。退出听写会恢复原字幕和播放模式。「下载双语 MP4」提供独立播放的文件：仅[第三册第一课](videos/L01.mp4)为固定字幕，其余课为可开关的软字幕。MP4 文件不纳入 Git，复制到另一台设备时需保留各册的 `videos/` 目录和文件。

制作其他课或更换模型时，从[四册视频制作包](videos/kit/README.md)选择单元。每课含剧情、原句、音频引用、分镜和字幕时间；可复用人物、道具和场景。分镜底稿不代表各课已有成片。制作工具单独安装，不影响阅读器离线使用。

标日六册另有[离线课文视频](japanese/README.md#离线课文视频)，覆盖 130 个单元，支持日中字幕、单句循环和日语听写。

四册课文原句支持离线美音朗读：点击原文句子或解析卡片上的“听原句”，可选正常／0.8倍慢速、每句三遍跟读、下一句及整课连读；停止后可用“继续播放”从原处接着听，也可用“🔁 循环”单句无限复读，或用“🔁 循环整课”反复连读全文。整课播放始终沿完整原文句序；切换页面或册别立即停音。可选Ava自然美音与Aria清晰美音，两者均为明确标注的美国英语合成参考音，原文拼写与用词保持原样。范围、来源和维护方法见[逐句朗读说明](sentence-audio/README.md)。

默认使用[自然美音](sentence-audio/natural/README.md)：使用Ava美国英语声线，单句可精听，整课1遍按完整段落或对话连贯朗读，并同步高亮原句。原有Aria声线可在“清晰美音”中选择。12处代表句另有意群、重音、弱读与衔接的跟读提示；语气建议结合具体上下文使用。

## 雅思词汇图鉴（词光）

词汇区把 [Word Atlas](https://github.com/designfuchen/word-atlas) 的数据与核心功能并入言洲前端（`#/atlas`）：7,298 个雅思词，每个词有插画、英式/美式音标与发音、例句朗读、义项、搭配、词族、近反义词和用法提示。图鉴支持中英文搜索，按 19 个话题、CEFR A1–C2 和学习状态筛选；网格、列表与暗色银河星图共用一套版式，桌面为 808×760 星图加右侧 19 张话题星座卡，窄屏自动上下堆叠。

“我的”页整合学习统计、20 周热力图、7 天复习预测、学习设置与数据备份；每日新词可自定义为 1–200 个，旧词复习另计。浅色主题在所有词汇页面保持浅色底色与文字对比；极光和星光也会全局应用于雅思图鉴、星图、今日、书房、练习、词卡与“我的”页面。

“书房”另提供 732 篇 Word Atlas 短读，可按 19 个话题、CEFR 和阅读状态筛选；正文中英逐段对照，重点词跳转词卡，每篇附 3 道 T/F/NG 理解题并记录最佳成绩。短文索引与正文分卷按需加载，全部离线可用。

每课正文下方的“本课词汇 · 词光”面板结合句子 `verbForms` / 谓语消歧并关联本课 `deepDive.wording`，按 CEFR 难度降序（C2→A1）排列，支持 `精讲与进阶 / 本课精讲 / B1+ / 全部实义词` 四档筛选、美/英音切换，以及一键「去词光刷本课词」「打字练本课词」。直接点击句卡正文中的英文单词（或在顶部原文开启「原文点词查义」）可原地弹出词光悬浮词义卡（插画、音标、本课语境义、完整义项、例句与发音）。词卡反向展示该词在新概念四册出现的**中英对照原句、目标词高亮与离线 Ava 美音朗读**，并支持句内点词查义。图鉴（含星图视图）与打字练习均支持按新概念册别与课号选词刷词。词光“我的”页备份已同步包含书房短读记录 `nce-vocab-read-v1`。

媒体约 708 MB（插画 199 MB、缩略图 84 MB、录音 419 MB、音效与品牌图 6 MB）；媒体文件不纳入 Git，图鉴默认从 `ATLAS_MEDIA_BASE`（Word Atlas 的 jsDelivr CDN）加载插画与词条音频，可用 `VITE_ATLAS_MEDIA_BASE` 指向本地包或自建资源源。

词库、短文、插画、录音、音效与品牌图按 CC BY 4.0 使用，署名 “Word Atlas contributors”；代码为 MIT。功能、数据生成与许可说明见[词汇区说明](vocab/README.md)，本轮图鉴验收见 [vocab-atlas-v2](verification/vocab-atlas-v2/)，书房短文验收见 [vocab-reading](verification/vocab-reading/)。

## 现代版走遍美国 · Brooklyn Days

`#/spoken` 是来自 wordscape 的原创情景口语剧：10 幕 54 集、1,765 句对白、12 位人物（美音主角团与英式、澳式、印度口音嘉宾），每集含对白剧本（在上游剧本基础上每集扩写 8–12 句并配音）、角色扮演、开口操练、地道表达与连读弱读拆解、文化札记。对白支持逐句播放、整集连播、单句循环、0.75–1.25 倍速与中英/纯英/纯中字幕；角色扮演时系统替其他角色配音，轮到你的台词自动停下。点击英文单词就地查词光词条并可跳转词卡。进度随言洲学习记录保存在浏览器，并包含在全站快照与局域网同步中。

上游剧本冻结在 `spoken/source/spoken.json`，扩写对白在 `app/scripts/spoken_extra.json`；言洲前端读取 `app/public/data/spoken.json`（由 `python3 app/scripts/build_spoken_data.py` 合并生成，新句配音用 `python3 app/scripts/gen_spoken_audio.py`，详见 `spoken/README.md`）。逐句录音放在 `spoken/audio/<集>/<句>.mp3` 与 `spoken/audio/cast/<人物>.mp3`（不纳入 Git）；缺失时依次尝试部署配置的公共音频地址（`VITE_ASSET_BASE` / `VITE_SPOKEN_AUDIO_BASE` 或「我的」中的外置资源源）和浏览器朗读。

## 句法与搭配自我造句

每个学习单元提供3个造句目标，兼顾句法与搭配。每项目标先写两句不同情境的英文，至少一句联系自己，再按专属检查点修改，并换情境或改句式写一句迁移练习。参考例句和课文用法默认收起，帮助比较，不是唯一答案。

页头“造句练习”或课文中的按钮可进入，例如 `#/compose/1/L143`、`#/compose/2/L60`。每单元共有6句基础自写和3句迁移位置，不再提供旧选择题、填空答题或解析问答。原书已完整印出的句型示范属于源阅读材料，与这些自写任务分开展示。

草稿保存在当前浏览器，按册别隔离，支持三位课号；禁用存储时会显示仅在当前页暂存。可用“清空本课草稿”重练。页面统计已写句数和自查进度，不提供自动语法批改；勾选自查不代表句子一定正确。

## 整课工坊

从各册页头的「整课工坊」或课文页的「整课工坊」进入。四册共 276 个训练包（第一册 72 个双课单元、第二册 96 课、第三册 60 课、第四册 48 课），由 `app/public/workshop/` 的 3D 卡牌 Boss 战引擎呈现。

| 册别 | 工坊入口 | 范围 |
| --- | --- | ---: |
| 第一册 | `#/workshop/1` | 72 个双课单元 |
| 第二册 | `#/workshop/2` | 96 课 |
| 第三册 | `#/workshop/3` | 60 课 |
| 第四册 | `#/workshop/4` | 48 课 |

每册工坊首页含讨伐地图、圣物商店、雕像图鉴与成就勋章。每课 Boss 对应课文原文；牌局中可使用护盾牌、原声洞察、剧情共鸣、深度审讯、语法捉虫、段落重构与盲拼暴击等卡牌，并携带药水腰带与圣物。讨伐成功后收服该课 Boss 雕像。 首页另提供四种玩法：

- **今日复习**（`#/workshop/<册>/review`）：按 D1/D3/D7/D14/D30 安排 Boss 复活，3 幕极速牌局冷召回，胜利后推进到下一轮。
- **5 层尖塔远征**（`#/workshop/<册>/gauntlet`）：逐层迎战 Boss，途中可选择圣物。
- **60 秒听音快打**（`#/workshop/<册>/blitz`）：限时听音作答累计得分。
- **无尽尖塔**（`#/workshop/<册>/endless`）：持续迎战各波次，挑战最高分。

用 `#/workshop/3/L01?stage=review` 可直达某一课的 Boss 战（`stage=review` 进入间隔复习牌局）；同一 `L01` 在不同册指不同课。第一册可按原书任一课号查找，例如搜 144 即可找到 `L143`（第 143–144 课）。

记录存在当前浏览器的 `nce-workshop-v1-book-<册号>`（日语六册为 `jp-workshop-v1-book-<册别>`），包含讨伐进度、金币、圣物、成就与 D1/D3/D7/D14/D30 复习排期。可在工坊首页导出 JSON 并在同册导入；第三册仍可导入旧版无册号备份，其他册的备份不会覆盖当前册。

训练包仍保留旧五阶段的素材（`spine` 骨架、`damage` 毁文、`rebuild` 重建、`transform` 变形、`interrogate` 质询），供 Boss 意图、牌组与段落重构等机制取用；新牌局不再按五个阶段依次作答。第三册 L01 为精修包，其余 275 包自动派生，未逐课人工复核。工坊牌局不提供 AI 批改。

## 目录与数据约定

- `book1/`、`book2/`、根目录和 `book4/` 保存新概念四册的冻结源文与课程数据；`japanese/` 保存标日六册（`beginner-1`…`advanced-2`）及各日语工具（`kana/`、`kanji/`、`vocab/`、`expressions/`、`sentence-audio/`）。
- 各册 `lessons/Lxx.js` 登记到 `window.NCE_LESSONS`（标日为 `window.JP_LESSONS`）；第一册高课号使用 `L101.js` 等三位编号。`lessons/catalog.js` 保存实际可读目录和语法索引；`book-config.js` 提供标题、说明和切换信息。
- 各册 `source/lessons.json` 为冻结源文，含稳定 ID、源段块、逐句文本及 PDF/印刷页码。第一册另有配对课号、配套标题及原书说话者信息。
- 各册 `exercises/Lxx.js` 为独立加载的3项造句任务；`grammar/schema.json` 为字段规范。`app/src` 是四册与标日共用的 React 阅读器与全部页面。
- `vocab/` 是词光的源数据与媒体：`source/` 为冻结词库与许可，`data/` 为生成的索引、词条分块、课文词表与反向索引，`media/` 为插画与录音；`scripts/build-vocab.mjs` 从 `vocab/source/word-atlas.json` 重建 `vocab/data/`（加 `--media <上游 public/atlas>` 同时复制媒体）。言洲前端读取 `app/public/data/words.json` 与 `app/public/data/readings/`（书房短文由 `scripts/build-app-readings.mjs` 生成）。
- `scripts/build-app-*.mjs` 把各册源数据编译到 `app/public/data/`：`build-app-data.mjs` 生成课程目录与私有课文/工坊包，`build-app-course.mjs` 生成精读、造句、检索与日语工具数据，`build-app-readings.mjs` 生成书房短文，`build-app-jvocab.mjs` 生成日语词汇数据；私有部分在 `app/public/data/private/` 与 `app/public/data/lessons/`。
- `scripts/lesson-authoring.mjs` 只序列化手工讲解并严格复制源文；作者与复核记录在 `verification/books12-authoring/` 和 `verification/books12-cross/`。
- 每册 `workshops/Lxx.js` 保存训练包，登记到 `window.NCE_WORKSHOPS`；四册与标日共用 `app/public/workshop/workshop.js`、`workshop-3d.js`、`workshop.css`，字段规范为 `workshop/schema.json`。训练包以句子 ID 和精确片段引用原课，不另存一份课文。

英文必须逐字等于冻结源文，段落、句号 ID、顺序、归段、页码和说话者不能悄悄改动。疑似原书错误保留，并在具体句的“原书疑似”说明中给出标准形式。PDF 页序与纸书页码分别记录，不能混用。

主干中不存在的成分用 `null`，不为了填表虚构宾语。系动词后的地点或状态应保留；`there be` 说明有什么，后面的名词不标成普通系表句的表语。并列连接词不是自由状语。需要术语时立即用当前句说明，避免用抽象角色名替代自然中文。

## 在线版与资源源

公开仓库 [qxhy123/wordscape](https://github.com/qxhy123/wordscape) 只发布代码、课程目录、语法分类、词光（CC BY 4.0）、口语剧（CC BY-NC-SA 4.0）与日语词汇插画；新概念与标日课文正文、引用原文的练习/工坊/索引、录音与视频不公开。界线定义在 `scripts/public-site.mjs`，导出前会扫描公开文件，混入教材原句即中止。

- 发布：`node scripts/public-site.mjs export <wordscape 工作区>`，在该工作区提交并推送；其 `.github/workflows/pages.yml` 把仓库部署到 GitHub Pages，并按仓库变量 `ASSET_BASE`（缺省读 `VITE_ASSET_BASE`）配置站点资源地址。
- 资源源：`R2_TARGET="r2:<bucket>" scripts/sync-r2.sh [--videos]` 把私有文本、录音与视频按仓库目录结构上传到 R2 的 `site/` 前缀；言洲前端默认从 `VITE_CONTENT_BASE` 或同源站点读取 `app/public/data/`，也可在 `#/me` →「数据与备份」的「课程资源源」填写公开地址（保存在本机浏览器 `nce-content-source-v1`）。
- 词光媒体：插画与词条录音默认从 `ATLAS_MEDIA_BASE`（Word Atlas 的 jsDelivr CDN）加载，可用构建变量 `VITE_ATLAS_MEDIA_BASE` 覆盖。

## 开发与验收

前端是 React + Vite 项目（依赖见 `app/package.json`），数据构建与校验使用 Node.js 脚本：

```sh
cd app && npm install
cd app && npm run dev                 # 开发服务器 http://127.0.0.1:5189
cd app && npm run build && node scripts/serve.mjs  # 构建并启动局域网服务 http://localhost:8765/
node scripts/check-all.mjs            # 一键体检（语法 + 英语四册/工坊 + 日语六册 + 词课索引 + 前端类型检查）
node scripts/check-all.mjs --rebuild  # 重建词表与检索索引后全量体检
node scripts/build-app-data.mjs       # 生成课程目录与私有课文/工坊包
node scripts/build-app-course.mjs     # 生成精读、造句、日语工具与检索数据
node scripts/build-app-readings.mjs   # 生成书房短文数据
node scripts/build-app-jvocab.mjs     # 生成日语词汇数据
node scripts/build-vocab.mjs
node scripts/build-search-index.mjs
node scripts/build-jp-lesson-vocab.mjs
node scripts/build-jp-search-index.mjs
node scripts/update-catalog.mjs 1 2
node scripts/validate.mjs --output=verification/current-validation.json
node scripts/build-workshop.mjs
node scripts/validate-workshop.mjs
node scripts/public-site.mjs scan     # 公开文件教材原文扫描
```

`build-workshop.mjs` 默认从已有课文和造句数据重建第一、二、四册的训练包，不改第三册；可用 `--books=1,2,3,4` 指定需重建的册别。`validate-workshop.mjs` 默认检查四册，核对包数、同册句子 ID、原文答案、句序、词块和结构正则，并检查新包的挖空不重叠。

目录更新命令只更新指定册别。校验检查四册的源文逐字对齐、ID/元信息/顺序、schema、目录标签、逐句深讲和3项造句任务。开发时可用 `--books=1,2` 或 `--lessons=L01,L03` 缩小范围；带 `--lessons` 的报告明确标为部分检查，不能代替全量终验。

实际浏览器验收通过言洲前端路由进行：至少抽查一个新概念单元（如 `#/read/1/L129`）与一个标日单元（如 `#/read/5/L01`），覆盖册别切换、搜索、语法筛选、深链接、隐藏分析、三位课号和草稿隔离。词汇与日语工具另查图鉴筛选、词卡发音、四类题型、会话续做、打字练习、星图、分享卡、课文词表与窄屏布局，对应 `#/atlas`、`#/readings`、`#/w/<id>`、`#/practice`、`#/jvocab`、`#/kana`、`#/kanji`、`#/expressions`，记录在 `verification/vocab-atlas-v2/`。字段齐全不等于解释正确；语义复核与浏览器验证分别记录。本教程由助手编写和复核，不声称教师审定或出版社电子底稿认证。

第三、四册既有历史验收与修改记录保留在 [verification/verification-report.md](verification/verification-report.md)。第一、二册的最终源对齐、浏览器记录、交叉修改与旧数据保全结果见 [本次完整验收报告](verification/books12-final-report.md)。本次四册工坊验收见 [verification/workshop-four-books/README.md](verification/workshop-four-books/README.md)；原第三册验收另存于 [verification/workshop-book3/README.md](verification/workshop-book3/README.md)。

`AGENTS.md` 记录仓库结构、命令与验收指引，与本 README 同步维护。
