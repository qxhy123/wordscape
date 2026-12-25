# 汉字例词音频来源

本页提供完整词语及字典读法参考音，音频文件随网页保存，不依赖浏览器在线语音。正常播放不截短、不补静音、不拉伸原始录音；0.8倍速由播放器保持音高播放。

## 来源与标识

- **Google公开TTS整词合成朗读**：输入已经核对的日语假名，保存公开接口返回的完整MP3。这是合成语音，不是人工录音；提供方没有公开具体模型。本页不声称提供词典级音高标注。
- **MARUGOTO真人录音**：只有与五十音页中已核验的词形、读音完全一致时才复用。录音来自日本国际交流基金的[MARUGOTO-NO-KOTOBA](https://words.marugotoweb.jp/static_contents/pc/about/about.php?lang=zh)。每条来源在按钮旁及manifest中标明。

`audio/manifest.json`保存每条词形、假名、来源URL、原始文件SHA256、时长、采样率、解码和非静音检查结果。`audio-sources.js`是浏览器使用的轻量来源表。所有文件都经过MP3格式、完整PCM解码、非静音和SHA256校验。

## 使用范围

这份离线学习资料用于当前个人学习工作区。MARUGOTO音频按其[网站政策](https://marugotoweb.jp/en/site_policy.php)保留来源，不能据此认定具有公开再分发许可。Google音频也没有在此重新授权；公开发布或再分发前应另行核实授权。字典数据许可见 [DICTIONARY-SOURCES.md](DICTIONARY-SOURCES.md)。

## 重建

`python3 japanese/kanji/generate-audio.py --plan=/absolute/path/to/reviewed-plan.json --concurrency=3`

计划包含稳定的 `id`、`expression`、`reading`。生成器校验已有自有缓存，按原始读音请求整词音频，遇限流遵守Retry-After，不替换为旧短音。完成后运行 `node japanese/kanji/build-data.mjs` 更新来源表。

## 音读、训读、名乘参考音

每条读法可单独播放，共7,982处按钮、2,712种归一化读法，使用2,711个MP3。`audio/readings/manifest.json`为独立来源与解码校验记录，不混入原有例词manifest。`reading-audio.js`保存实际播放路径、来源、真实音节及特殊衔接说明。

只有假名发音文本精确相符时才复用已经验收的教学假名或例词录音，并保留原来源和SHA256；其余使用相同Google公开TTS生成参考音。参考音不表示该字在所有词中的固定音高，也不确认某个人的姓名读法。

显示保留训读的点和词缀连字符，实际发音不读这些标记。35种读法以小「っ」开头或结尾，需要连着相邻音节才能清楚听出促音：前补「あ」或后补「か」，页面明确显示实际示范音节及补入的字，不将它称作课文例词或真实姓名。单独「ん」使用教学发音。

`node japanese/kanji/build-reading-audio.mjs --require-complete` 从当前展示读法编译计划和浏览器映射；`python3 japanese/kanji/generate-reading-audio.py --plan=japanese/kanji/source/reading-audio-plan.json` 可按计划补齐本地音频，具体参数以脚本帮助为准。
