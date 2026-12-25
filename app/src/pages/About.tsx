import { ArrowUpRight, BookOpen, Github, Heart, Layers, Sparkles } from "lucide-react";
import { useAtlas } from "../atlas/context";
import { APP_EN, APP_NAME, WORD_ATLAS_URL } from "../config";
import { go } from "../lib/router";

const BASE = import.meta.env.BASE_URL;

export function About() {
  const atlas = useAtlas();
  return (
    <div className="page about">
      <header className="about-hero">
        <img src={`${BASE}brand/og.webp`} alt="" />
        <div>
          <p className="eyebrow">
            关于{APP_NAME} · {APP_EN}
          </p>
          <h1 className="display">一词一画，一课一程。</h1>
          <p className="lede">
            {APP_NAME}把《新概念英语》全四册整理为 {atlas.units.length} 篇可互动的精读课文与{" "}
            {atlas.count.toLocaleString()} 个核心词条。每一课配同步双语音频、影子跟读、逐句听写与语法精讲；每一个核心词配插画、双语例句、英美发音与词族网络。学完一课，点亮一片星空。
          </p>
          <p className="lede">
            本项目基于开源项目 <b>designfuchen/word-atlas</b>（词光）二次构建，纯前端运行、免费开放、无需注册，所有学习数据均安全存储在你的本地浏览器中。
          </p>
          <div className="about-actions">
            <button type="button" className="btn btn-primary" onClick={() => go({ page: "books" })}>
              <BookOpen size={18} /> 浏览新概念全四册
            </button>
            <a className="btn btn-ghost" href={WORD_ATLAS_URL} target="_blank" rel="noreferrer">
              <Github size={18} /> 上游开源项目 word-atlas
            </a>
          </div>
        </div>
      </header>

      <div className="about-grid">
        <section className="panel">
          <h3 className="eyebrow">
            <Layers size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
            新概念全四册教学架构
          </h3>
          <ul className="feature-list">
            <li>
              <b>四册循序渐进。</b>覆盖第一册（英语初阶）、第二册（实践与进步）、第三册（培养技能）与第四册（流利英语），共{" "}
              {atlas.units.length} 篇课文，从零基础句型一路进阶到流利阅读与写作。
            </li>
            <li>
              <b>精读课堂四维联动。</b>LRC 逐句高亮同步音频、影子跟读自动停顿（Shadowing）、可切换双语/纯英/纯中视图，以及随课关联的生词表、语法笔记与句段听写。
            </li>
            <li>
              <b>点词即查，学练闭环。</b>课文与例句中的任意词汇点击即可弹出速查卡片并直达完整词卡；每张词卡都标注所属新概念课文，支持一键回跳原课语境。
            </li>
            <li>
              <b>三维词汇星图。</b>全四册 {atlas.count.toLocaleString()} 个词条构成一片交互式星图，每学会一个词就在星空中点亮一颗星。
            </li>
          </ul>
        </section>

        <section className="panel">
          <h3 className="eyebrow">
            <Sparkles size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
            FSRS-6 记忆模型
          </h3>
          <ul className="feature-list">
            <li>
              <b>先看见，再想起。</b>新词首次见面以图画与例句建立印象，随后在选义、看图补句、听音辨词、拼写四种题型中完成主动提取。
            </li>
            <li>
              <b>在快遗忘时恰好重逢。</b>内置新版 Anki 同款开源 FSRS-6 间隔重复算法，根据每次作答速度与准确度动态计算记忆稳定度（Stability）与难度（Difficulty）。
            </li>
            <li>
              <b>诚实的记忆曲线。</b>仅首次作答计入正确率与记忆模型；答错的词会自动收录进错词本，并在本轮稍后换题复现以巩固记忆。
            </li>
            <li>
              <b>数据完全归你所有。</b>无账号、无服务器，进度持久保存于浏览器 IndexedDB 与 localStorage，随时支持 JSON 整库备份恢复与 Anki CSV 导出。
            </li>
          </ul>
        </section>

        <section className="panel">
          <h3 className="eyebrow">快捷键</h3>
          <dl className="keys">
            <div>
              <dt>
                <kbd>⌘</kbd>
                <kbd>K</kbd> 或 <kbd>/</kbd>
              </dt>
              <dd>统一搜索课文（如 b2-01 / 私人谈话）与词汇</dd>
            </div>
            <div>
              <dt>
                <kbd>1</kbd>–<kbd>4</kbd> / <kbd>A</kbd>–<kbd>D</kbd>
              </dt>
              <dd>测验选择答案（兼容小键盘与中文输入法）</dd>
            </div>
            <div>
              <dt>
                <kbd>R</kbd>
              </dt>
              <dd>测验重听当前单词发音</dd>
            </div>
            <div>
              <dt>
                <kbd>Enter</kbd> / <kbd>Space</kbd>
              </dt>
              <dd>确认 / 继续下一题</dd>
            </div>
            <div>
              <dt>
                <kbd>←</kbd> <kbd>→</kbd>
              </dt>
              <dd>单词详情页切换上一个、下一个词</dd>
            </div>
            <div>
              <dt>
                <kbd>Esc</kbd>
              </dt>
              <dd>关闭弹窗或搜索面板</dd>
            </div>
          </dl>
        </section>

        <section className="panel">
          <h3 className="eyebrow">开源致谢与许可协议</h3>
          <p className="muted">
            {APP_NAME}（{APP_EN}）的视觉设计系统、三维词汇星图、FSRS-6 复习引擎、打字练习工坊、白噪音氛围与核心词典插画/发音资源均承袭并致敬开源项目{" "}
            <b>designfuchen/word-atlas</b>（词光 Word Atlas）。
          </p>
          <p className="muted">
            上游程序代码遵循 <b>MIT License</b>，词汇释义、原创插画与音频资源遵循 <b>CC BY 4.0</b>{" "}
            协议。新概念英语四册课文同步字幕与语法学习笔记整理自社区开源教学资料，仅供个人英语学习与教学研究使用。
          </p>
          <a className="link" href={WORD_ATLAS_URL} target="_blank" rel="noreferrer">
            访问 designfuchen/word-atlas <ArrowUpRight size={14} />
          </a>
        </section>
      </div>
      <p className="colophon">
        <Heart size={14} /> 献给每一位认真精读《新概念英语》的学习者。
      </p>
    </div>
  );
}
