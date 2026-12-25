# 言洲 · Wordscape

基于 [Word Atlas（词光）](https://github.com/designfuchen/word-atlas) 二次开发的英语精读、词汇记忆与现代情景口语教学系统。

## 核心功能

- **词光 7,298 词 + FSRS 间隔重复**：保留 `word-atlas` 全量 7,298 条雅思/核心词库、手绘插画、星图银河、FSRS 科学记忆曲线、快捷键答题与 Anki CSV 导出。
- **现代版走遍美国（Brooklyn Days）**：原创 10 幕 54 集高冲突实景口语剧，覆盖美音主角团（9 位）与英式 / 澳式 / 印度 3 种母语英语嘉宾，内置 **12 位完整人物档案**（背景故事、性格习惯、口头禅与出场剧集）、悬浮播放器、音量增益控制、角色扮演与开口操练。
- **新概念 1–4 册精读教室**（需挂载个人本地或 R2 资源包）：支持单句点读 / 单句循环、句法成分着色、课文内词卡弹窗自动发音、长篇语法精讲与听写模式。
- **零后端纯静态架构**：所有学习进度与自定义配置存储在本地浏览器（IndexedDB / localStorage），支持 JSON 一键备份恢复。

---

## 本地运行

```bash
npm install
npm run dev
```

默认访问 `http://127.0.0.1:5189/`。

### 生产构建

```bash
npm run build
```

---

## 挂载全量课文与音频（Cloudflare R2 / 私有静态源）

本公开仓库遵循版权规范，**不包含** `public/data/lessons/` 与 `public/audio/`。你可以通过以下两种方式挂载个人资源包：

### 方式一：本地开发直接放目录（零配置）

将个人准备好的文件放在以下本地路径，开发与预览自动生效：

```text
public/
├── data/lessons/b1.json ... b4.json
└── audio/
    ├── us/<unitId>/000.mp3 ...
    └── spoken/
        ├── cast/<speakerId>.mp3
        └── sp-01/000.mp3 ...
```

如需在本机一键重制 54 集《现代版走遍美国》全部 1,300 条口语音频（需 Python 3.10+、`edge-tts` 与 `ffmpeg`）：

```bash
python3 scripts/build_spoken_data.py
python3 scripts/gen_spoken_audio.py --concurrency 10
```

### 方式二：Cloudflare R2 托管 + GitHub Pages（免费、零流量费）

1. 在 Cloudflare R2 新建 Bucket，开启公共访问（`https://pub-xxxx.r2.dev` 或自定义域名），并配置 CORS 允许 `GET` / `HEAD`（`AllowedOrigins: ["*"]` 或你的 Pages 域名）。
2. 使用仓库内置脚本将本地 gitignored 的全量课文与音频同步至 R2（目录结构与 `public/` 一致）：
   ```bash
   R2_TARGET="r2:your-bucket-name" ./scripts/sync_r2.sh
   ```
3. 挂载方式二选一：
   - **运行时配置（推荐，无需暴露地址到公开仓库）**：打开部署好的网站 → **我的 → 外置资源源（Cloudflare R2 / CDN）**，填入你的 R2 域名并点击 **保存并检测**。
   - **构建期配置**：在 GitHub 仓库 `Settings → Secrets and variables → Actions → Variables` 中新增 `VITE_ASSET_BASE=https://pub-xxxx.r2.dev`，`.github/workflows/pages.yml` 会自动注入。

---

## 致谢与授权

- 界面框架、FSRS 复习引擎、7,298 词库数据、插画与音效源自 [designfuchen/word-atlas](https://github.com/designfuchen/word-atlas)（代码 [MIT License](LICENSE)，词库与音效 [CC BY 4.0](CONTENT_LICENSE.md)）。
- 完整版权边界与第三方教材免责声明请见 [CONTENT_LICENSE.md](CONTENT_LICENSE.md)。
