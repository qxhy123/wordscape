# 五十音入门

在言洲 Wordscape 中打开 `#/kana`（图表、发音与练习分别为 `#/kana/chart`、`#/kana/sounds`、`#/kana/practice`），也可从日语六册目录或各册导航进入。音频保存在本仓库或资源源中。

## 学习内容

- 46项基本假名与拨音、25项浊音及半浊音、33项常用拗音；平片假名对照，可单独显示一种字形或遮住罗马字。
- 点击假名查看发音提示、例词并听音；可以按行连读，选择单遍或三遍跟读、播放速度与跟读间隔。
- 13条说明讲解元音、特殊辅音、拨音、长音、促音、小假名、拗音、助词读法与拍数；另有3组整词对比。

## 记忆练习

回想卡片先遮答案再自评；听音题认字；读音题用罗马字回忆；平片配对联系两种字形；易混专项练习8组假名。现代标准日语中同音的「じ／ぢ」「ず／づ」结合词语拼写练习。

每轮普通练习10题，配对最多4对。可以限定一行、切换平片假名或只复习没记准的假名。客观题连续答对两次后，该假名从待复习列表中移出；卡片自评单独记录。

复习记录保存在当前浏览器的`jp-kana-progress-v1`，不自动同步账号，也不录制或识别用户声音。清空按钮需要连续确认两次，只清除五十音复习记录。

## 维护与音频来源

`data.js`保存手工教学内容，由 `scripts/build-app-course.mjs` 编译为前端读取的 `app/public/data/kana.json` 与 `kana-audio.json`；图表、播放与练习由 `app/src/jp/Kana*.tsx` 与 `app/src/pages/jp/Kana.tsx` 实现。

单音教学录音与词语读音分别保存于`audio/teaching/`和`audio/words/`，逐条来源由清单与`audio-sources.js`记录；不得用字面拼音或同音异义词自动替代。详见[AUDIO-SOURCES.md](AUDIO-SOURCES.md)。

```sh
node --check japanese/kana/data.js
node scripts/build-app-course.mjs
node scripts/check-all.mjs
```

页面与音频的验收记录放在`../verification/kana/`。音频适用于当前用户本地个人学习，公开分发前须处理原音频的授权。
