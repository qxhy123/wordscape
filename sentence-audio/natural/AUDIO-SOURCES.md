# 自然朗读音频来源

默认声线为Microsoft Edge Read Aloud的`en-US-AvaNeural`，locale为`en-US`。实时目录将其标注为Expressive、Caring、Pleasant、Friendly；这里用作表达性声线的来源说明，不据此断言每个词都带有特定情绪。

本次比较了原Aria、Ava多语和Andrew多语声线，并实际验证Ava英语声线。采用Ava英语声线的配置、目录和长句实测见[benchmark](../../verification/english-prosody/ava-standard-benchmark.json)，早期候选比较见[voice-comparison](../../verification/english-prosody/voice-comparison.json)。所有比较使用默认语速、音高与音量。

[Microsoft声线与语言支持](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support?tabs=text-to-speech)说明不同声线类型的能力；[edge-tts的SSML范围](https://github.com/rany2/edge-tts#custom-ssml)说明当前Edge接口的限制。没有将Azure专用的情绪、重音或停顿标签当作Edge已经支持的功能，也不把所用声线称为HD或真人录音。

连贯音频使用完整原文语境：同类对话/示范成组、正文按原段落处理，读法辅助沿用已经记录的明确缩写、时刻、过去式等依据。原始课文文字不改写。最长输入保持单个受支持文本块，不截断单词或尾句。

每个请求校验声线、请求ID、音频流ID、完整结束信号及词边界输入对应；随后严格解码MP3、检测非静音并保存SHA-256。词边界不等于音素级听审，人工跟读建议也不等于语音已逐项服从这些建议。自然段原音直接用于连贯播放，另有独立整句音频供精听。
