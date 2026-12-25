# 新概念英语四册 · 美式英语逐句朗读

打开任一册课文，点击原文中的句子，或解析卡片上的“听原句”。所有音频保存在本地，支持`file://`离线播放。

现在默认提供[自然美音模式](natural/README.md)，使用Ava声线，整课1遍会连贯播放完整语境。下文记录的Aria音频仍保留在“清晰美音”选项中，供比较和逐句精听。

- **连读整课**：按完整课文原始句序播放；语法筛选不会缩减朗读范围。
- **单句无限循环**：每张句卡上的“🔁 循环”会反复朗读同一句，直到点“停止”或再次点击该按钮。
- **整课无限循环**：工具栏“🔁 循环整课”按完整原文句序反复播放整课，直到点“停止”。
- **速度**：正常或0.8倍慢速，保留音高。
- **每句三遍**：留出短暂间隔，方便跟读。
- **继续播放**：点“停止”后，可从停下的那一句、那个位置接着听；切换朗读风格或换课会清除该位置。
- **下一句／停止**：手动前进或立即停音；切换页面、练习或册别也会停止，循环随之结束。

范围为第一至四册的276个学习单元、5,346处原文单位，包含第一册原书完整印出的句型示范。原文拼写、标点和讲解保持原样；相同读音共用文件，句子ID仍按册别区分。

## 声音与发音辅助

统一使用明确标注为美国英语的`en-US-AriaNeural`声线，属于**美式英语合成参考朗读**。长句整句生成，保持原始MP3字节。数字、缩写及少量语境相关读法采用有依据的辅助文字，播放时可查看提示。来源与实测信息见[AUDIO-SOURCES.md](AUDIO-SOURCES.md)。

## 维护

`source/voice-profile.json`固定声线及正常语速；`pronunciation-overrides.json`记录读法辅助和原句依据。`utterances.json`逐句对应冻结源文；`audio-plan.json`为按声线和实际朗读文字去重后的计划。各册`audio-index.js`供离线页面直接加载，不通过本地JSON请求。

生成工具需要Python 3、ffmpeg、ffprobe及隔离环境内的固定版本语音客户端；日常阅读无需安装。客户端版本见`requirements.txt`。可在仓库根目录准备隔离环境：

```sh
python3 -m venv /tmp/nce-us-audio
/tmp/nce-us-audio/bin/python -m pip install -r sentence-audio/requirements.txt
```

审核辅助配置后运行`node sentence-audio/build-data.mjs`生成计划，再执行`/tmp/nce-us-audio/bin/python sentence-audio/generate-audio.py --concurrency 6`。生成器可校验并复用已经完成的自有缓存。完成后执行：

```sh
node sentence-audio/build-data.mjs --indexes-only --require-complete
node verification/english-sentence-audio/audit-audio.mjs
```

更换声线或修改发音辅助必须重新审核计划并生成对应文件。不要改写冻结课文来迎合合成读法，也不要把技术完整性检查当作逐句人工听审。
