# 美式英语音频来源

## 声线

提供方：Microsoft Edge Read Aloud。声线：**en-US-AriaNeural**，locale为`en-US`，实时声线目录名称为“Microsoft Aria Online (Natural) - English (United States)”。美国英语的locale和声线信息可参阅[Microsoft语言支持文档](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support?tabs=text-to-speech)。实测目录元信息与样本检验见[本地声线证据](../verification/english-sentence-audio/us-voice-probe.json)。

使用[edge-tts开源客户端](https://github.com/rany2/edge-tts)的固定版本协议辅助，通过Edge Read Aloud语音服务生成。没有提供私人账户、私有令牌或付费凭据。声线、locale、语速、音高、音量及输出格式均保存在`source/voice-profile.json`，生成收据同时记录实际请求的声线。

输出格式为24kHz、48kbps、单声道MP3；语速、音高和音量使用默认值。页面的0.8倍慢速由播放器保留音高后播放。

## 原句和读法

四册冻结的`source/lessons.json`提供全部课文原句。原文和讲解保持不变，按美国英语声线朗读。缩写、电话、时刻、型号及明确语境读法的辅助文本另存，不静默改动教材的英国拼写与用词。

每个原文单位完整发送为一个语音请求，不在单词或句子中间机械切分。接收完整结束信号并保留全部MP3数据；同时核对服务返回的词语边界文字，检查输入文字是否完整覆盖。文件保存后执行完整解码、非静音检查及SHA-256检验。

音频为合成参考音，不是教材官方配套录音。声线locale和技术检查不代表所有专名、重音、语气均经过人工听审。离线网页只读取本地文件，不在点击时调用远程语音服务。详细验收记录见[verification/english-sentence-audio](../verification/english-sentence-audio/)。
