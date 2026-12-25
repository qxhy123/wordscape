# 汉字字典数据来源

`source/kanjidic.json` 派生自 [EDRDG 官方档案](https://www.edrdg.org/pub/Nihongo/)提供的 `kanjidic2.xml.gz`。KANJIDIC2 由 Jim Breen 编纂，并由 Electronic Dictionary Research and Development Group（EDRDG）持续维护；相关版权属于 James William BREEN 与 EDRDG。

本项目将官方XML转换为JSON，选取日语音读、训读、名乘、原始英文释义、笔画数及年级等信息，并补充六册冻结源文的覆盖统计。没有把整词读音拆给单字，没有据字形相似猜读音，也没有把英文自动翻成中文。原文旧字和异体字照留。

## 许可和更新

数据依 [EDRDG General Dictionary Licence](https://www.edrdg.org/edrdg/licence.html)及 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)使用。这个许可允许在履行署名、同方式共享等要求的情况下使用和分发数据；此JSON中来自KANJIDIC2的字典字段也标为CC BY-SA 4.0。覆盖记录所引用的课程原句仍保留原有版权归属，不因这次导入而重新授权。不要把第三方字典数据声明为本项目独有版权，也不要暗示EDRDG为本项目背书。

字典JSON的 `metadata` 包含来源URL、原文件版本、压缩文件及XML的SHA-256、改动说明、原始EDRDG许可页面副本，以及同一XML内部DTD的文档副本。页面实际展示字典信息时，应提供可见的来源署名和许可入口；不要只将来源藏在开发文件中。软件使用字典不意味着软件代码也必须采用同一许可。

定期运行以下命令更新官方文件，再检查覆盖差异。EDRDG要求提供更新流程；其在线字典服务器示例是至少每月更新。本离线项目保留可手动执行的更新方式，不擅自设置计划任务。

```sh
python3 japanese/kanji/import-dictionary.py --refresh
```

脚本仅使用Python标准库；原始下载及解压文件默认留在 `/tmp/newconcept-kanji/`。默认可复用缓存，`--refresh`会重新下载。默认只生成 `source/kanjidic.json`；显式传入 `--candidates-from` 时另生成下述少量补例候选。

## 音读、训读与课程读音

- `on`：字典音读，通常以片假名保留。
- `kun`：字典训读，保留送假名分隔点及表示前后接续的连字符。例如 `い.きる` 中点后的是送假名，不能据此说汉字「生」单独读整个 `いきる`。
- `nanori`：主要用于名字的读法，不能直接当作普通词汇的常用读音。
- `readingMeaningGroups`：保留原XML的读音与释义分组；扁平列表仅用于检索。
- `meaningsEn`、`meaningsZh`：只保留原文件对应语言的释义。若源文件没有中文释义，`meaningsZh`就是空数组；拼音不是中文释义，也不是日语读音。

**多音字必须以课程里的完整词语为准。** 连浊、促音变化、熟字训、计数及姓名的读法都不能通过逐字拼接或拆分整词读音推定。字典候选未注明某读法常用时，页面也不能自行宣称它是最常用或唯一读音。

`coverage` 单独记录原文中未收录的字形及原句。中文引文和品牌中的简体字只给日文字形参照，不自动继承参照字的音训。「々」是重复前字的记号，其读音随整词决定，不作为固定音读的独立汉字。

## 整词辞典备用数据

同一官方档案提供 `JMdict_e.gz`，包含日文词头、读音、限制信息和英文释义。可用以下命令仅将原始文件缓存到临时目录，供筛选补充例词：

```sh
python3 japanese/kanji/import-dictionary.py --with-jmdict
```

JMdict日英部分也受上述EDRDG许可约束。它用于验证完整词语，不把完整二十余万词条输出到网页。补充例词须遵守 `re_restr`、`stagk`、`stagr` 等词头与读音、词义的限制，标为 `supplementary-dictionary-example`，不能冒充课程原文词语。

```sh
python3 japanese/kanji/import-dictionary.py --candidates-from /tmp/newconcept-kanji/needs-dictionary-characters.json
```

此命令接受单字数组，或包含 `coverage.missingCharacters` 的库存对象，生成 `source/supplementary-candidates.json`。`byCharacter` 每字最多三个候选；`missing` 明确列出无候选的字。候选的 `id` 是JMdict词条编号加从1开始的读音序号，`restrictionEvidence` 保留所选词头、读音及义项的限制。不同旧字/异体词头可能共用一个词条和读音编号，实际采用时还须保留并核对 `expression`，不能只据同一ID静默替换字形。

筛选会排除标为检索专用、罕见、旧写或不规则的词头，排除罕见/过时义项及明确标记的专名，并分别比较所选词头与读音的常用优先级。`ichi1`、`news1` 等标记不等于精确词频名次，也不能从常见读音外推某个异写常见。字典并非给每个罕见词或专名都加了标签，所以候选仍标为需要按教学用途人工审阅；没有常用优先级、通常用假名写的项目另有提示。英文gloss仍是英文，不自动包装为中文释义。

仅两项经实际课程原文核对后作特例：`遣隋使`（高级上L03-S050）虽是历史用语，`新疆ウイグル自治区`（高级下L21-S065）虽较长且为地名，都是课内实际词形。它们标为 `course-word-dictionary-reading`，附原句和源文件哈希；这表示完整读音由辞典核对，**不表示原书已标注假名**。`趙`没有JMdict词头候选，保留在 `missing` 中；KANJIDIC2的 `チョウ／ジョウ／キョウ` 仅作字音参照，不据此认定课文「趙副工場長」的唯一姓氏读法。

本次导入的KANJIDIC2版本为 `2026-295`（2026-10-22），13,108字；六册实际1,690个汉字中匹配1,682个，剩下8个均为中文引文或品牌中的简体字形。JMdict_e已完整流式解析218,945词条，但仓库只保留指定352字的候选子集，不复制整个词库到网页。确切下载哈希、版本和筛选时间保存在JSON元数据中。
