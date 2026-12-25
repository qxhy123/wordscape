# 现代版走遍美国 · Brooklyn Days

原创情景口语剧，来自 [qxhy123/wordscape](https://github.com/qxhy123/wordscape)，内容采用 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)；言洲扩写的对白沿用同一许可。

- `source/spoken.json`：wordscape 上游的冻结剧本（10 幕 54 集、1,287 句、12 位人物），不要手改。
- `app/scripts/spoken_extra.json`：言洲扩写的对白（每集 8–12 句、共 478 句），按「插在原剧本第 N 句之后」记录，不改动任何原句。
- 言洲前端（`#/spoken`）读取 `app/public/data/spoken.json`（共 1,765 句）。重新生成：
  1. `python3 app/scripts/build_spoken_data.py`：合并上游剧本与扩写对白；
  2. `python3 app/scripts/gen_spoken_audio.py`（需要 `edge-tts`、`ffmpeg`）：只为缺失或文本有变的句子配音，并写回时长与时间轴。
- `audio/<集>/<句>.mp3`、`audio/cast/<人物>.mp3`：edge-tts 逐句配音，不纳入 Git；可从部署用的 R2 `audio/spoken/` 同步到本地。原句沿用上游文件名（`000.mp3`…），扩写句为 `x01.mp3`…，所以已部署的音频和浏览器缓存不受影响。缺失时依次尝试「我的」中的外置资源源、构建变量 `VITE_SPOKEN_AUDIO_BASE` / `VITE_ASSET_BASE` 与浏览器朗读。
