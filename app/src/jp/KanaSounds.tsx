/* 五十音：发音要点、长音／促音对比与音频来源说明。 */
import type { KanaClipSpec } from "./kanaModel";
import type { KanaAudioMap, KanaData } from "./types";

export function KanaSounds({
  data,
  audioMap,
  activeKey,
  onPlay,
}: {
  data: KanaData;
  audioMap: KanaAudioMap;
  activeKey: string | null;
  onPlay: (clips: KanaClipSpec[]) => void;
}) {
  return (
    <section id="sounds" className="jpt-section" aria-labelledby="sounds-heading">
      <div className="jpt-section-head">
        <div>
          <p className="eyebrow">02 / 把声音读准</p>
          <h2 id="sounds-heading">不只背字母表</h2>
        </div>
        <p>罗马字帮助查读音，不能直接按英语或中文拼读。跟读时留意口形、拍数和小假名。</p>
      </div>
      <div className="jpt-guide-grid">
        {data.guides.map((guide, index) => (
          <article key={guide.title} className="jpt-card">
            <p className="eyebrow">{String(index + 1).padStart(2, "0")}</p>
            <h3>{guide.title}</h3>
            <p>{guide.body}</p>
            {guide.examples.map((example) => (
              <p key={example.japanese}>
                <span lang="ja">{example.japanese}</span>{" "}
                <span className="jpt-muted" lang="ja">
                  {example.reading}
                </span>{" "}
                · {example.chinese}
              </p>
            ))}
          </article>
        ))}
      </div>
      {data.contrasts.length > 0 && (
        <div className="jpt-card jpt-contrast">
          <h3>听听看：只差一拍，意思就变了</h3>
          <p>点开一组中的两个词，跟着读，比较长音与促音。每个按钮播放整个词。</p>
          <div className="jpt-contrast-groups">
            {data.contrasts.map((group) => (
              <div key={group.title} className="jpt-contrast-pair">
                <h4>{group.title}</h4>
                <p>{group.note}</p>
                <div className="jpt-contrast-buttons">
                  {group.items.map((item) => {
                    const key = `contrast-${item.id}`;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`jpt-contrast-btn${activeKey === key ? " is-playing" : ""}`}
                        onClick={() => onPlay([{ key, label: item.reading, highlight: key }])}
                      >
                        <strong lang="ja">{item.japanese}</strong>
                        <span lang="ja">{item.reading}</span>
                        <span>{item.chinese} · ▶</span>
                        <small>{audioMap[key]?.label || "完整词语读音"}</small>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      <p className="jpt-source">
        假名单音及例词教学录音来源：国际交流基金{" "}
        <a href="https://a1.marugotoweb.jp/en/hiragana.php" target="_blank" rel="noopener noreferrer">
          MARUGOTO+
        </a>
        、
        <a href="https://words.marugotoweb.jp/" target="_blank" rel="noopener noreferrer">
          MARUGOTO-NO-KOTOBA
        </a>
        。署名 The Japan Foundation Japanese-Language Institute, Kansai。部分例词另用完整词语合成朗读，点击处会标出来源。音频仅用于个人学习。发音讲解另参考
        <a href="https://coelang.tufs.ac.jp/ja/en/pmod/practical/01-07-01.php" target="_blank" rel="noopener noreferrer">
          东京外国语大学发音模块
        </a>
        。
      </p>
    </section>
  );
}
