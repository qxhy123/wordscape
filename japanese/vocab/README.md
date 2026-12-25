# N5–N1 日语词汇

在言洲 Wordscape 中打开 `#/jvocab`：今日 `#/jvocab`、图鉴 `#/jvocab/atlas`（可带 `?level=N3&q=…&lesson=beginner-1-L01`）、词条 `#/jvocab/w/<id>`、书房 `#/jvocab/reading`、练习 `#/jvocab/practice`、我的学习 `#/jvocab/me`。数据由 `scripts/build-app-jvocab.mjs` 从本目录 `data/*.js` 编译为 `app/public/data/jvocab/` 下的 JSON（例句与短读为私有数据，放在 `app/public/data/private/jvocab/`）。

## 功能

- **今日**：按当前级别安排每日新词与到期复习，显示连续天数、已学、掌握数、正确率、本周节奏和今日队列。
- **图鉴**：7,743 个 N5–N1 词条，可按汉字、假名、罗马字、中文释义搜索，按级别、学习状态、教材出处筛选。
- **词条**：假名、罗马字、中文义项、词性、教材出处、同音词、学习记录、本地朗读，以及从六册课文／表达库匹配到的真实例句。
- **会话**：新词先显示「新词先导」卡，给出词形、假名、罗马字、释义、教材出处和原句朗读，点「记住了，开始作答」后才进入看词选义、看词选读音、听音选义；答错在本轮追加一次，按答题结果更新间隔。
- **练习**：打字练习，三种模式（罗马字输入、例句输入、听写）× 四个词源（本级词库、最近学习、我的收藏、待复习）；记录 WPM、准确率和最近 30 轮，不写复习卡、不改变复习排期。
- **书房**：从六册《标准日本语》提取 199 篇会话与课文短读，按初级／中级／高级和教材筛选；逐段展开中文，日文词语可跳转 N5–N1 词卡；已读进度保存在本地并包含在 JSON 备份中，不影响复习排期。
- **我的学习**：5 项真实学习统计、20 周热力图、7 天到期预测、每日新词 1–200 个及快捷步进、考试计划、主题／字体／插画等外观设置、学习数据 JSON 导出／导入。
- **外观**：主题设置保存在本地，作用于今日、图鉴、词条、练习、我的与书房页面；每日功能导览按日期限制重复展示。

学习记录保存在 `localStorage` 的 `nce-jp-vocab-v1` 键。换浏览器或设备前先导出 JSON。

## 数据与边界

- 词表来自 OpenJLPT 的 N5–N1 分级，中文释义与教材出处来自 judict-cn。不是 JLPT 官方词表，也不是《标准日本语》官方电子词库。
- 只保留有中文释义的词条，共 7,743 条；没有用机器翻译补齐。
- 教材词表只标书名，不标课号：judict-cn 的课号无法可靠对应本地六册的课程编号。
- 例句只从仓库内的六册《标准日本语》课文、逐句用词例句和表达库原句匹配，保留原句和中文句意；本地语料没有匹配时明确显示「暂未找到」，不补写没有出处的句子。当前 4,047 / 7,743 个词条至少有 1 条匹配例句。
- 朗读优先播放本地 MP3：7,743 个词条全部有音频，其中 2,459 条复用现有标日／汉字／表达音频，5,284 条（5,007 个读音）按公开 Google 日语 TTS 生成。浏览器 `speechSynthesis` 仅作缺失或损坏时的后备。
- 首次直接打开词条时，浏览器可能拦截自动播放；点击「朗读这个词」即可播放。听音题在进入会话的点击之后播放，不受影响。
- 数据许可为 CC BY-SA 4.0，详见 [source/SOURCE.md](source/SOURCE.md) 与 [source/LICENSE-DATA.md](source/LICENSE-DATA.md)。音频来源与许可边界单列在 [source/AUDIO-SOURCES.md](source/AUDIO-SOURCES.md)。

## 校验

```sh
node scripts/build-app-jvocab.mjs
node scripts/check-all.mjs
node --check japanese/vocab/source/build-reading.mjs
node --check japanese/vocab/data/reading.js
node --check japanese/vocab/source/build-data.mjs
node --check japanese/vocab/source/build-audio.mjs
node --check japanese/vocab/source/generate-audio.mjs
node --check japanese/vocab/source/build-examples.mjs
node --check japanese/vocab/data/examples.js
```

短读索引由 `source/build-reading.mjs` 从六册课文生成，输出 `data/reading.js`；运行 `node japanese/vocab/source/build-reading.mjs` 可重建。按初级、中级、高级标注教材级别，不映射成 JLPT 级别。短读字段为 `id`、`book`、`level`、`lesson`、`title`、`paragraphs`、`chars`、`sentences`。

数据字段：`id`、`word`、`reading`、`romaji`、`level`、`meanings`、`pos`、`books`，可选 `forms`。例句索引单独放在 `data/examples.js`，字段为 `id → [{ j, c, b, l, s, a, k, t? }]`。计数写在 `data/meta.js`；改动 `data/` 后运行 `node scripts/build-app-jvocab.mjs` 更新前端 JSON。重新生成数据、例句和音频的命令分别在 [source/SOURCE.md](source/SOURCE.md) 与 [source/AUDIO-SOURCES.md](source/AUDIO-SOURCES.md)。
