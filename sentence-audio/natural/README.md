# 自然美音与连贯听读

课文页的“朗读”可以选择**自然美音**或**清晰美音**。自然美音使用Ava美国英语声线，清晰美音保留原有Aria声线；两种模式均可离线使用。

- **听整课语气**：自然美音、每句1遍，再点“连读整课”。对话和原文段落连续生成，保留上下文衔接；段内不再逐句插入额外空隙。播放到的原句同步高亮。
- **自己跟读**：点击单句可精听，选0.8倍慢速或每句3遍后模仿。三遍模式按句播放，并保留跟读间隔。
- **看具体技巧**：部分代表句有“跟读提示”，讲意群、信息重心、可选弱读及衔接方式。示范是结合语境的练习建议，不要求每次都照同一套读法。

## 实际升级范围

四册5,346个原文单位均有新的独立自然美音。另按原文语境制作639块连贯音频：第一册相邻的对话、短文和句型示范分别成组，第二至四册按原段落朗读。相同文字按声线去重后共5,727个文件。原文、讲解和原有音频均保留。

“有感情”来自更有表达性的声线、完整语境和自然语流。当前语音服务不提供可验证的逐词情绪、强弱或音素控制；没有把未受支持的标签当作已经生效。语气是否适合仍需结合人物、场合与论述立场，跟读提示不等于唯一正确表演。

## 数据与维护

`source/utterances.json`记录独立原句、语境分组、原文与朗读文字的对应范围；`audio-plan.json`是去重后的生成计划。`coaching.json`保存12条人工编写、跨度严格对应原文的跟读示范。各册`natural-audio-index.js`加载可播放路径与原句时间范围。

时间来自服务返回的词边界，只用于高亮和“下一句”跳转；单句直接使用独立生成的整句文件，不从长音频机械切片。文件按原始字节保存，经过完整解码、非静音、哈希与输入对应检查。

生成工具沿用隔离Python环境与固定客户端依赖：

```sh
node sentence-audio/natural/build-data.mjs
/tmp/nce-us-audio/bin/python sentence-audio/natural/generate-audio.py --concurrency 8
node sentence-audio/natural/build-data.mjs --indexes-only --require-complete
node verification/english-prosody/audit-natural.mjs
```

来源与能力范围见[AUDIO-SOURCES.md](AUDIO-SOURCES.md)，本次检查见[验收记录](../../verification/english-prosody/)。
