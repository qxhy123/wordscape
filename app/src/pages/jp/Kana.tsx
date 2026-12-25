/* 五十音入门：听、认、记、练（移植自原站点 japanese/kana/）。 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { loadPublic } from "../../course/data";
import { href, type Route } from "../../lib/router";
import { JpToolNav, scrollToSection } from "../../jp/JpToolNav";
import { KanaChart } from "../../jp/KanaChart";
import { KanaPractice } from "../../jp/KanaPractice";
import { KanaProgressPanel } from "../../jp/KanaProgressPanel";
import { KanaSounds } from "../../jp/KanaSounds";
import {
  kanaAudioUrl,
  loadKanaProgress,
  persistKanaProgress,
  recordKanaAnswer,
  recordKanaSelf,
  type KanaAudioSettings,
  type KanaClipSpec,
  type KanaProgress,
} from "../../jp/kanaModel";
import type { KanaPracticeConfig } from "../../jp/kanaSession";
import { toast } from "../../ui/Toast";
import { useLoaded } from "../../jp/shared";
import type { KanaAudioMap, KanaData, KanaItem } from "../../jp/types";
import { useJpAudio } from "../../jp/useJpAudio";
import "../../styles/jp-tools.css";

interface KanaBundle {
  data: KanaData;
  audio: KanaAudioMap;
}

const loadKana = () =>
  Promise.all([loadPublic<KanaData>("kana"), loadPublic<KanaAudioMap>("kana-audio")]).then(
    ([data, audio]): KanaBundle => ({ data, audio }),
  );

const SECTIONS = [
  { id: "chart", label: "五十音图" },
  { id: "sounds", label: "发音要点" },
  { id: "practice", label: "记忆练习" },
];

export function KanaPage({ route }: { route: Extract<Route, { page: "tool" }> }) {
  const { data: bundle, error } = useLoaded(loadKana, "五十音数据未能加载，请稍后重试。");
  if (error) return <div className="page jpt-page"><p className="nce-empty">{error}</p></div>;
  if (!bundle) {
    return (
      <div className="boot" aria-busy="true">
        <span className="spinner" />
      </div>
    );
  }
  return <KanaTool bundle={bundle} section={route.rest[0]} />;
}

function KanaTool({ bundle, section }: { bundle: KanaBundle; section?: string }) {
  const { data, audio: audioMap } = bundle;
  const byId = useMemo(() => new Map(data.items.map((item) => [item.id, item])), [data.items]);
  const [{ progress, storageOK }, setStore] = useState(() => loadKanaProgress(byId));
  const [settings, setSettings] = useState<KanaAudioSettings>({ speed: 1, repeats: 3, gap: 1200 });
  const [config, setConfig] = useState<KanaPracticeConfig>({
    mode: "flash",
    group: "basic",
    rowKey: "all",
    script: "hiragana",
    reviewOnly: false,
    confusionId: data.confusions[0]?.id || "",
  });
  const [restartNonce, setRestartNonce] = useState(0);
  const [focus, setFocus] = useState<{ id: string; n: number } | undefined>(undefined);
  const player = useJpAudio("点击任意假名开始听音。读音为随页附带的录音，无需安装日语语音。");

  useEffect(() => {
    if (section && SECTIONS.some((item) => item.id === section)) {
      window.setTimeout(() => scrollToSection(section), 60);
    }
  }, [section]);

  const commit = useCallback((update: (current: KanaProgress) => KanaProgress) => {
    setStore((current) => {
      const next = update(current.progress);
      return { progress: next, storageOK: persistKanaProgress(next) };
    });
  }, []);

  const playClips = useCallback(
    (clips: KanaClipSpec[]) => {
      void player.play(
        clips.map((clip) => ({ url: kanaAudioUrl(clip.key, byId), label: clip.label, key: clip.highlight ?? undefined })),
        {
          speed: settings.speed,
          repeats: settings.repeats,
          gap: settings.gap,
          betweenGap: clips.length > 1 ? settings.gap : 0,
          playingText: (clip, iteration, repeats) => `正在播放：${clip.label} · 第${iteration}/${repeats}遍`,
          gapText: "留一点时间，试着跟读刚才的声音……",
          endedText: (clip, repeats) => `已播放：${clip.label} · 共${repeats}遍。可以再听一次并跟读。`,
          errorText: "读音暂时未能播放。请重试，并确认资源源中保留了五十音的 audio 文件夹。",
        },
      );
    },
    [player, byId, settings],
  );

  const updateConfig = (patch: Partial<KanaPracticeConfig>) => setConfig((current) => ({ ...current, ...patch }));

  const startShort = () => {
    setConfig((current) => ({ ...current, mode: "flash", group: "basic", rowKey: "basic:0", reviewOnly: false }));
    setRestartNonce((n) => n + 1);
    scrollToSection("practice-heading", true);
  };

  const review = (item: KanaItem) => {
    setFocus({ id: item.id, n: Date.now() });
    playClips([{ key: item.id, label: `${item.hiragana}／${item.katakana}`, highlight: item.id }]);
    scrollToSection("chart");
  };

  const counts = useMemo(() => {
    const count = (id: string) => data.items.filter((item) => item.group === id).length;
    return { basic: count("basic"), voiced: count("voiced"), contracted: count("contracted") };
  }, [data.items]);

  return (
    <div className="page jpt-page">
      <JpToolNav current="kana" sections={SECTIONS} />
      <section className="jpt-hero">
        <div className="jpt-hero-copy">
          <p className="eyebrow">日语学习 · 从这里开始</p>
          <h1>
            把每一个假名，
            <br />
            变成听得懂的声音。
          </h1>
          <p className="lede">
            先听一遍，看清字形；遮住提示，再自己读出来。从一行五个开始，逐步把平假名、片假名和读音联系起来。
          </p>
          <div className="chips">
            <span className="chip">{counts.basic} 个清音</span>
            <span className="chip">{counts.voiced} 个浊音／半浊音</span>
            <span className="chip">{counts.contracted} 个拗音</span>
            <span className="chip">真人读音</span>
          </div>
        </div>
        <aside className="jpt-hero-plan">
          <p className="eyebrow">给自己五分钟</p>
          <h2>今天先记「あ行」</h2>
          <ol>
            <li>点开五个假名，听音并跟读。</li>
            <li>用卡片回想，记住声音和字形。</li>
            <li>听音辨认，再做平片配对。</li>
          </ol>
          <button type="button" className="btn btn-primary" onClick={startShort}>
            开始五个元音的练习 →
          </button>
          <p className="jpt-muted">先求认得准，再慢慢加量。</p>
        </aside>
      </section>

      <section id="chart" className="jpt-section" aria-labelledby="chart-heading">
        <div className="jpt-section-head">
          <div>
            <p className="eyebrow">01 / 听与认</p>
            <h2 id="chart-heading">五十音图</h2>
          </div>
          <p>点击假名听读音，并查看发音提示和例词。表格空位表示现代常用五十音在此处没有对应假名。</p>
        </div>
        <KanaChart
          data={data}
          byId={byId}
          audioMap={audioMap}
          progress={progress}
          player={player}
          settings={settings}
          onSettings={(patch) => {
            setSettings((current) => ({ ...current, ...patch }));
            player.stop("播放设置已更新，点击假名重新播放。");
          }}
          focus={focus}
          onPlayClips={playClips}
        />
      </section>

      <KanaSounds data={data} audioMap={audioMap} onPlay={playClips} activeKey={player.activeKey} />

      <section id="practice" className="jpt-section" aria-labelledby="practice-heading">
        <div className="jpt-section-head">
          <div>
            <p className="eyebrow">03 / 从回想到熟练</p>
            <h2 id="practice-heading" tabIndex={-1}>
              换一种方式，再记一次
            </h2>
          </div>
          <p>每轮十题，配对每轮最多四对，不设倒计时。先想一想再作答；答错的假名会进入待复习列表。</p>
        </div>
        <KanaPractice
          data={data}
          byId={byId}
          progress={progress}
          config={config}
          onConfig={updateConfig}
          restartNonce={restartNonce}
          onRecord={(id, correct) => commit((current) => recordKanaAnswer(current, id, correct))}
          onSelf={(id, known) => commit((current) => recordKanaSelf(current, id, known))}
          onPlay={playClips}
          onStop={() => player.stop()}
        />
        <KanaProgressPanel
          items={data.items}
          progress={progress}
          storageOK={storageOK}
          onReview={review}
          onReset={() => {
            commit(() => ({}));
            toast("五十音复习记录已清空。", "ok");
            setRestartNonce((n) => n + 1);
          }}
        />
      </section>

      <footer className="jpt-footer">
        <p>
          认熟假名之后，开始读短句。
          <a href={href({ page: "books", book: 5 })}>进入《标准日本语》初级上册 →</a>
        </p>
        <p className="jpt-muted">小步学习，反复回想。不用一次背完整张表。</p>
      </footer>
    </div>
  );
}
