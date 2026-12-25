# 假名教学录音来源

`audio/teaching/` 的104个MP3来自国際交流基金的 [MARUGOTO+ 入门A1假名教学表](https://a1.marugotoweb.jp/en/hiragana.php)。这些是该表提供的独立假名读音，按原文件完整保存，没有截剪、拉伸、重新编码或调整响度。

Source: **The Japan Foundation Japanese-Language Institute, Kansai**

版权所有者为 The Japan Foundation Japanese-Language Institute, Kansai。其[网站使用政策](https://marugotoweb.jp/en/site_policy.php)允许私人使用范围内的复制；其他目的的转载或复制受到限制。教育引用也仅限法律允许的范围，并须署名。这并不构成整套录音的公开分发授权。

本次导入仅供用户在本地个人学习。**未经版权所有者许可，不得公开再分发这些音频**，也不得随项目发布、上传公共仓库或镜像站点。如需公开发布项目，应先移除该目录的录音或取得相应许可。

`audio/teaching/manifest.json` 逐项记录实际来源URL、HTTP状态、内容类型、原文件SHA-256、大小、时长、编码、采样率和非静音检查结果，并注明本地个人使用范围。`import-teaching-audio.mjs` 从官方页面实际列出的链接取得文件，不推测音频地址，下载并发不超过4。

运行方式：

```sh
node japanese/kana/import-teaching-audio.mjs
```

导入与检查需要网络及本机的 `ffprobe`、`ffmpeg`。脚本只写 `audio/teaching/`，不修改原有合成音频、教学数据或页面。

## 例词真人录音

`audio/words/manifest-marugoto.json` 单独登记来自 [MARUGOTO-NO-KOTOBA](https://words.marugotoweb.jp/) 的例词原音。先以官方词典返回的词头、假名、中文义和 `RAWID` 核对本地例词，再依据该站实际播放代码取得相应MP3；只同读音、但属于另一个词的条目不作匹配。教材以假名书写、本地以汉字显示的同一词，会在清单中同时保存两种写法。原文件完整保存，不截剪、不拉伸、不重新编码。

Source: **The Japan Foundation Japanese-Language Institute, Kansai**

官方[关于本网站](https://words.marugotoweb.jp/static_contents/pc/about/about.php?lang=zh)列明，入门A1及初级1A2的音频由 IMAGICA WEST Corp. 制作，旁白为青木宏子、松叶恭子、松本拓也；初级2A2由 CHARA Corp. 制作，旁白为今西由利子。这是网站所列制作人员，不表示已逐文件确认具体是哪位旁白。

这些官方词音同样仅为用户在本地个人学习而保存，**未经版权所有者许可，不得公开再分发**。清单逐项记录显示词与官方词头的对应证据、API及详情页、原音URL、哈希、时长、编码、非静音检查与私人使用范围。未找到可靠官方匹配的词，不在此清单中冒充真人录音；其他来源须另行记录。

## 其余词语与听辨对比

28个例词及6个整词对比使用Google Translate公开TTS提供的完整日语词音，按已核对的假名读音生成，保留原始MP3字节。它们是合成朗读，不是真人录音；服务未披露此接口的具体模型。本页分别标明其来源，与76个教材真人词音区分。对比词使用同一来源，便于比较长音、促音及拗音。

`audio/words/manifest-google.json`记录实际输入、查询URL、时长、编码、SHA-256与解码检查结果。`audio-sources.js`为页面提供110个完整词音的对应关系。先前被指出太短、不清楚的系统短音合成已停用，生产播放不再调用它们。
