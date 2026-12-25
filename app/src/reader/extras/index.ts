// 精读页扩展（原 sentence-audio / lesson-video / lesson-vocab / study-lab / ai-coach）。
//
// 用法：整页包在 <ReadExtrasProvider book index lesson timeline activeSentenceId onActiveSentence> 内，
// 句卡根元素加 data-sentence-id={sentence.id}（朗读跟随滚动、迷你播放器“定位”用）；
// 盲听时给精读根节点加 `rd-blind`，偷看的句卡加 `rd-peek`（见 useBlindListening）。
//
// - SentenceAudioBar：连读整课 / 继续 / 停止 / 下一句 + 播放设置 + 状态行 + 底部迷你播放器（无 props）
// - SentencePlayButton / SentenceLoopButton({sentence})：句卡上的听原句 / 单句循环
// - PronunciationTip({sentence})：英语跟读提示（意群、重音与连读），无数据时不渲染
// - StudyLab({sentence})：🎙 跟读录音 A/B 对比 + 整句听写逐词 Diff
// - LessonVideo：▶ 课文视频按钮 + 弹层（无视频的课不渲染）
// - LessonVocab：本课词汇（英语走词光词库，日语走 N5–N1 词库）
// - BlindToggle / BlindBanner / SentencePeekButton({sentenceId})：盲听
// - AICoach({scope, contextId, lang, task, reference?, getText}) / AICoachConfig：可选 AI 批改
// - useSentenceAudioControl()：{playSentence(id), playingId, currentId, hasAudio(id)}，自绘原文区点句播放
// - diffSentences / DiffView：听写比对
export { ReadExtrasProvider, useReadExtras, useSentenceAudioControl, useBlindListening, useAudioSnapshot, type ReadExtrasProps } from "./context";
export { SentenceAudioBar } from "./SentenceAudioBar";
export { SentencePlayButton, SentenceLoopButton, BlindToggle, BlindBanner, SentencePeekButton } from "./SentenceControls";
export { PronunciationTip } from "./PronunciationTip";
export { StudyLab } from "./StudyLab";
export { LessonVideo } from "./LessonVideo";
export { LessonVocab } from "./LessonVocab";
export { AICoach, AICoachConfig, type AICoachProps } from "./AICoach";
export { diffSentences, DiffView, type DiffResult } from "./DiffView";
