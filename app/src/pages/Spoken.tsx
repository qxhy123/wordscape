import {
  ArrowLeft,
  ArrowRight,
  AudioWaveform,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Eye,
  EyeOff,
  Globe2,
  Headphones,
  MessageCircle,
  Mic,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Sparkles,
  Users,
  Volume2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  formatSpokenDuration,
  loadSpoken,
  spokenAudioUrl,
  type CastMember,
  type SpokenCourse,
  type SpokenEpisode,
} from "../atlas/spoken";
import { bindElementVolume, setMasterAudioVolume } from "../lib/audioVolume";
import { go, type Route, type SpokenTab } from "../lib/router";
import { cue } from "../lib/sound";
import { toggleSpokenDone, useStore } from "../store/store";
import { Sheet } from "../ui/Sheet";
import { VolumeControl } from "../ui/VolumeControl";
import { InteractiveSentence } from "../ui/WordLookup";
import "../styles/spoken.css";

const RATES = [0.75, 1, 1.15, 1.25] as const;

type ViewMode = "both" | "en" | "zh";

function CastAvatar({
  member,
  size = "md",
}: {
  member: CastMember | undefined;
  size?: "sm" | "md" | "lg";
}) {
  const tone = member?.tone ?? "sage";
  const initial = member?.name?.slice(0, 1).toUpperCase() ?? "?";
  const cls =
    size === "sm"
      ? "spk-avatar spk-avatar-sm"
      : size === "lg"
        ? "spk-avatar spk-avatar-lg"
        : "spk-avatar";
  return (
    <span className={`${cls} tone-${tone}`} aria-hidden="true">
      {initial}
    </span>
  );
}

function CharacterDossierSheet({
  member,
  course,
  onClose,
}: {
  member: CastMember | null;
  course: SpokenCourse;
  onClose: () => void;
}) {
  const sfx = useStore((s) => s.settings.sfx);
  const audioVolume = useStore((s) => s.settings.audioVolume ?? 1);
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    audioRef.current?.pause();
    audioRef.current = null;
    setPlaying(false);
    return () => {
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, [member?.id]);

  const appearances = useMemo(() => {
    if (!member) return [];
    return course.episodes.filter(
      (ep) =>
        ep.speakers.includes(member.id) ||
        (member.id === "host" && ep.lines.some((l) => l.speaker === "host")),
    );
  }, [course.episodes, member]);

  const toggleSample = () => {
    if (!member) return;
    if (sfx) void cue("tap");
    if (playing && audioRef.current) {
      audioRef.current.pause();
      setPlaying(false);
      return;
    }
    audioRef.current?.pause();
    const url = spokenAudioUrl(`audio/spoken/cast/${member.id}.mp3`);
    const audio = new Audio(url);
    bindElementVolume(audio, url, audioVolume);
    audioRef.current = audio;
    setPlaying(true);
    audio.onended = () => setPlaying(false);
    audio.onerror = () => setPlaying(false);
    void audio.play().catch(() => setPlaying(false));
  };

  return (
    <Sheet
      open={!!member}
      onClose={onClose}
      label={member ? `${member.name} · ${member.zhName} 人物档案` : "人物档案"}
      wide
      className="spk-dossier-sheet"
    >
      {member && (
        <div className={`spk-dossier tone-${member.tone}`}>
          <header className="spk-dossier-head">
            <CastAvatar member={member} size="lg" />
            <div className="spk-dossier-title">
              <div className="spk-dossier-name-row">
                <h3>
                  {member.name} · {member.zhName}
                </h3>
                {member.accent && (
                  <span
                    className={`spk-accent-pill${member.accentGroup === "intl" ? " is-intl" : ""}`}
                  >
                    {member.accentGroup === "intl" && <Globe2 size={11} />}
                    {member.accent}
                  </span>
                )}
              </div>
              <p className="spk-dossier-role">{member.role}</p>
              <div className="spk-dossier-meta">
                {member.age && <span>{member.age}</span>}
                {member.origin && <span>{member.origin}</span>}
                {member.relationships && <span>{member.relationships}</span>}
              </div>
            </div>
            <button
              type="button"
              className={`btn spk-dossier-voice${playing ? " btn-primary" : ""}`}
              onClick={toggleSample}
            >
              {playing ? (
                <Pause size={14} fill="currentColor" />
              ) : (
                <Volume2 size={14} />
              )}
              {playing ? "停止试听" : "听 TA 自我介绍"}
            </button>
          </header>

          {member.traits && member.traits.length > 0 && (
            <div className="spk-dossier-traits">
              {member.traits.map((t) => (
                <span key={t} className="spk-trait-pill">
                  {t}
                </span>
              ))}
            </div>
          )}

          {member.sampleEn && (
            <blockquote className="spk-dossier-sample">
              “{member.sampleEn}”
            </blockquote>
          )}

          {member.backstory && (
            <section className="spk-dossier-block">
              <h4>人物背景</h4>
              <p>{member.backstory}</p>
            </section>
          )}

          {member.habits && member.habits.length > 0 && (
            <section className="spk-dossier-block">
              <h4>性格与日常习惯</h4>
              <ul className="spk-dossier-list">
                {member.habits.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ul>
            </section>
          )}

          {member.speechStyle && (
            <section className="spk-dossier-block">
              <h4>听辨与表达特征</h4>
              <p>{member.speechStyle}</p>
            </section>
          )}

          {member.catchphrases && member.catchphrases.length > 0 && (
            <section className="spk-dossier-block">
              <h4>标志性口头禅</h4>
              <div className="spk-dossier-phrases">
                {member.catchphrases.map((c, i) => (
                  <div key={i} className="spk-dossier-phrase">
                    <strong>{c.en}</strong>
                    <span>{c.zh}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {appearances.length > 0 && (
            <section className="spk-dossier-block">
              <h4>出场剧集（共 {appearances.length} 集）</h4>
              <div className="spk-dossier-eps">
                {appearances.slice(0, 18).map((ep) => (
                  <a
                    key={ep.id}
                    href={`#/spoken/${ep.id}`}
                    className="spk-dossier-ep-link"
                    onClick={onClose}
                  >
                    <b>EP {String(ep.num).padStart(2, "0")}</b> {ep.titleZh}
                  </a>
                ))}
                {appearances.length > 18 && (
                  <span className="spk-dossier-more">
                    等全部 {appearances.length} 集
                  </span>
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </Sheet>
  );
}

export function SpokenPage({
  route,
}: {
  route: Extract<Route, { page: "spoken" }>;
}) {
  const [course, setCourse] = useState<SpokenCourse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    loadSpoken().then(
      (data) => {
        if (alive) setCourse(data);
      },
      (err: Error) => {
        if (alive) setError(err.message);
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  if (error) {
    return (
      <div className="page">
        <div className="nce-empty">
          <h3>口语剧场加载失败</h3>
          <p>{error}</p>
          <button className="btn btn-primary" onClick={() => location.reload()}>
            重新加载
          </button>
        </div>
      </div>
    );
  }

  if (!course) {
    return (
      <div className="page">
        <div className="boot" aria-busy="true">
          <span className="spinner" />
        </div>
      </div>
    );
  }

  const activeEp = route.ep
    ? course.episodes.find((e) => e.id === route.ep)
    : undefined;

  if (route.ep && activeEp) {
    return (
      <SpokenClassroom
        course={course}
        episode={activeEp}
        tab={route.tab ?? "script"}
      />
    );
  }

  return <SpokenCatalog course={course} />;
}

/* ======================== CATALOG VIEW ======================== */

function SpokenCatalog({ course }: { course: SpokenCourse }) {
  const spokenDone = useStore((s) => s.progress.spokenDone);
  const sfx = useStore((s) => s.settings.sfx);
  const audioVolume = useStore((s) => s.settings.audioVolume ?? 1);
  const [actFilter, setActFilter] = useState<number | "all">("all");
  const [accentFilter, setAccentFilter] = useState<string>("all");
  const [playingCast, setPlayingCast] = useState<string | null>(null);
  const [activeMember, setActiveMember] = useState<CastMember | null>(null);
  const castAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      castAudioRef.current?.pause();
      castAudioRef.current = null;
    };
  }, []);

  const castMap = useMemo(
    () => new Map(course.cast.map((c) => [c.id, c])),
    [course.cast],
  );

  const doneCount = useMemo(
    () => course.episodes.filter((ep) => !!spokenDone?.[ep.id]).length,
    [course.episodes, spokenDone],
  );

  const nextEp = useMemo(
    () => course.episodes.find((ep) => !spokenDone?.[ep.id]) ?? course.episodes[0],
    [course.episodes, spokenDone],
  );

  const previewVoice = (member: CastMember) => {
    if (sfx) void cue("tap");
    const prev = castAudioRef.current;
    if (playingCast === member.id && prev) {
      prev.pause();
      setPlayingCast(null);
      return;
    }
    prev?.pause();
    const url = spokenAudioUrl(`audio/spoken/cast/${member.id}.mp3`);
    const audio = new Audio(url);
    bindElementVolume(audio, url, audioVolume);
    castAudioRef.current = audio;
    setPlayingCast(member.id);
    audio.onended = () => setPlayingCast((cur) => (cur === member.id ? null : cur));
    audio.onerror = () => setPlayingCast((cur) => (cur === member.id ? null : cur));
    void audio.play().catch(() => setPlayingCast(null));
  };

  const usCast = useMemo(
    () => course.cast.filter((c) => (c.accentGroup ?? "us") === "us"),
    [course.cast],
  );
  const intlCast = useMemo(
    () => course.cast.filter((c) => c.accentGroup === "intl"),
    [course.cast],
  );

  const accentOptions = useMemo(() => {
    if (course.accents?.length) return course.accents;
    const seen = new Set<string>();
    for (const ep of course.episodes) {
      for (const a of ep.accents ?? []) seen.add(a);
    }
    return [...seen];
  }, [course.accents, course.episodes]);

  const visibleActs = course.acts.filter(
    (act) => actFilter === "all" || act.id === actFilter,
  );

  const renderCastCard = (member: CastMember) => {
    const isPlaying = playingCast === member.id;
    return (
      <article
        key={member.id}
        className={`spk-cast-card tone-${member.tone} is-clickable`}
        onClick={() => {
          if (sfx) void cue("tap");
          setActiveMember(member);
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (sfx) void cue("tap");
            setActiveMember(member);
          }
        }}
      >
        <div className="spk-cast-top">
          <CastAvatar member={member} />
          <div className="spk-cast-name">
            <strong>
              {member.name} · {member.zhName}
            </strong>
            <span>{member.role}</span>
          </div>
          <button
            type="button"
            className={`spk-voice-btn${isPlaying ? " is-playing" : ""}`}
            onClick={(e) => {
              e.stopPropagation();
              previewVoice(member);
            }}
            aria-label={
              isPlaying
                ? `停止试听 ${member.name}`
                : `试听 ${member.name} 的声音`
            }
            title={isPlaying ? "停止试听" : "试听声线"}
          >
            {isPlaying ? (
              <Pause size={14} fill="currentColor" />
            ) : (
              <Volume2 size={14} />
            )}
          </button>
        </div>
        <div className="spk-cast-accent">
          {member.accent && (
            <span
              className={`spk-accent-pill${member.accentGroup === "intl" ? " is-intl" : ""}`}
            >
              {member.accentGroup === "intl" && <Globe2 size={11} />}
              {member.accent}
            </span>
          )}
          {member.traits?.map((t) => (
            <span key={t} className="spk-trait-pill is-sm">
              {t}
            </span>
          ))}
        </div>
        <p className="spk-cast-bio">{member.bio}</p>
        <div className="spk-cast-foot">
          <span>{member.origin ?? member.role}</span>
          <span className="spk-cast-more">
            人物档案 <ChevronRight size={13} />
          </span>
        </div>
      </article>
    );
  };

  return (
    <div className="page">
      <header className="page-head">
        <div className="eyebrow">
          <Headphones size={14} strokeWidth={2} /> 现代口语情景剧 · 第 {course.season} 季 · {accentOptions.length || 1} 种真实口音
        </div>
        <h1 className="display">
          {course.title} <small>{course.enTitle}</small>
        </h1>
        <p className="lede">
          把经典的《走遍美国》搬到 2026 年的布鲁克林与全球名利场：从落地破冰、职场博弈一路升级到裁员伏击、股权背叛、数据吹哨、海关小黑屋、急诊生死、食安封店、抓包决裂、遗产争夺与全球直播对辩，完整覆盖 {course.acts.length} 幕 {course.episodeCount} 集高能剧情。美音主角团搭档英式、澳式与印度口音嘉宾，全员地道母语英语配音、每句独立音频零串音，内置连读弱读拆解与主动开口操练。
        </p>

        <div className="spk-hero-meta">
          <a className="btn btn-primary" href={`#/spoken/${nextEp.id}`}>
            <Play size={15} fill="currentColor" />{" "}
            {doneCount === 0
              ? `开始第 1 集：${nextEp.titleZh}`
              : doneCount === course.episodeCount
                ? "重温第 1 集"
                : `继续第 ${nextEp.num} 集：${nextEp.titleZh}`}
          </a>
          <div className="spk-stat-strip">
            <span className="spk-stat-pill">
              <b>{course.episodeCount}</b> 集剧情
            </span>
            <span className="spk-stat-pill">
              <b>{course.lineCount}</b> 句对白
            </span>
            <span className="spk-stat-pill">
              <b>{course.exprCount}</b> 地道表达
            </span>
            {(course.drillCount ?? 0) > 0 && (
              <span className="spk-stat-pill">
                <b>{course.drillCount}</b> 开口操练
              </span>
            )}
            <span className="spk-stat-pill">
              <b>{accentOptions.length || 1}</b> 种口音
            </span>
            <span className="spk-stat-pill">
              <b>
                {doneCount}/{course.episodeCount}
              </b>{" "}
              已完成
            </span>
          </div>
        </div>
      </header>

      {/* Cast showcase */}
      <section className="spk-section" aria-label="演员与配音阵容">
        <div className="spk-section-head">
          <h2>美音主角团</h2>
          <small>点击人物卡片查看背景故事与性格习惯 · 点击喇叭试听独立声线</small>
        </div>
        <div className="spk-cast-grid">{usCast.map(renderCastCard)}</div>

        {intlCast.length > 0 && (
          <>
            <div className="spk-section-head" style={{ marginTop: 28 }}>
              <h2>
                <Globe2
                  size={17}
                  style={{ verticalAlign: "-3px", marginRight: 6 }}
                />
                全球口音嘉宾团
              </h2>
              <small>英式 · 澳式 · 印度</small>
            </div>
            <div className="spk-cast-grid">{intlCast.map(renderCastCard)}</div>
          </>
        )}
      </section>

      {/* Episodes by act */}
      <section className="spk-section" aria-label="分幕剧集列表">
        <div className="spk-section-head">
          <h2>剧集目录</h2>
          <small>按 {course.acts.length} 幕递进训练，支持按口音精准筛选</small>
        </div>

        <div className="spk-act-filters" role="group" aria-label="按幕筛选">
          <button
            type="button"
            className={`chip-btn${actFilter === "all" ? " is-on" : ""}`}
            onClick={() => setActFilter("all")}
          >
            全部 {course.episodeCount} 集
          </button>
          {course.acts.map((act) => (
            <button
              key={act.id}
              type="button"
              className={`chip-btn${actFilter === act.id ? " is-on" : ""}`}
              onClick={() => setActFilter(act.id)}
            >
              {act.title}
            </button>
          ))}
        </div>

        {accentOptions.length > 1 && (
          <div className="spk-accent-filters" role="group" aria-label="按口音筛选">
            <span className="spk-filter-label">
              <Globe2 size={12} /> 口音筛选
            </span>
            <button
              type="button"
              className={`spk-accent-chip${accentFilter === "all" ? " is-on" : ""}`}
              onClick={() => setAccentFilter("all")}
            >
              全部口音
            </button>
            {accentOptions.map((acc) => (
              <button
                key={acc}
                type="button"
                className={`spk-accent-chip${accentFilter === acc ? " is-on" : ""}`}
                onClick={() => setAccentFilter(acc)}
              >
                {acc}
              </button>
            ))}
          </div>
        )}

        <CharacterDossierSheet
          member={activeMember}
          course={course}
          onClose={() => setActiveMember(null)}
        />

        {visibleActs.map((act) => {
          const eps = course.episodes.filter(
            (e) =>
              e.act === act.id &&
              (accentFilter === "all" || (e.accents ?? []).includes(accentFilter)),
          );
          if (eps.length === 0) return null;
          return (
            <div key={act.id} className="spk-act-block">
              <div className="spk-act-header">
                <h3>
                  {act.title} <span>{act.enTitle}</span>
                </h3>
                <p>{act.desc}</p>
              </div>
              <div className="spk-ep-grid">
                {eps.map((ep) => {
                  const done = !!spokenDone?.[ep.id];
                  const intlBadges = (ep.accents ?? []).filter((a) => a !== "美音");
                  return (
                    <a
                      key={ep.id}
                      href={`#/spoken/${ep.id}`}
                      className={`spk-ep-card${done ? " is-done" : ""}`}
                    >
                      <div className="spk-ep-top">
                        <span className="spk-ep-num">
                          EP {String(ep.num).padStart(2, "0")}
                        </span>
                        <span className="spk-ep-badges">
                          <span className="spk-level-chip">{ep.level}</span>
                          {done && (
                            <CheckCircle2
                              size={16}
                              className="spk-done-icon"
                              aria-label="已完成"
                            />
                          )}
                        </span>
                      </div>
                      <div className="spk-ep-title">
                        <strong>{ep.titleEn}</strong>
                        <span>{ep.titleZh}</span>
                      </div>
                      <div className="spk-ep-scene">{ep.scene}</div>
                      {intlBadges.length > 0 && (
                        <div className="spk-ep-accents">
                          {intlBadges.map((acc) => (
                            <span key={acc} className="spk-accent-pill is-intl">
                              <Globe2 size={10} /> {acc}
                            </span>
                          ))}
                        </div>
                      )}
                      <p className="spk-ep-summary">{ep.summaryZh}</p>
                      <div className="spk-ep-foot">
                        <div className="spk-avatar-stack">
                          {ep.speakers.slice(0, 5).map((sid) => (
                            <CastAvatar
                              key={sid}
                              member={castMap.get(sid)}
                              size="sm"
                            />
                          ))}
                        </div>
                        <span className="spk-ep-meta">
                          {ep.lineCount} 句
                          {(ep.drillCount ?? 0) > 0 ? ` · ${ep.drillCount} 操练` : ""}
                          {" · "}
                          {ep.duration > 0 ? formatSpokenDuration(ep.duration) : "多角色"}
                        </span>
                      </div>
                    </a>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}

/* ======================== CLASSROOM VIEW ======================== */

const TABS: { id: SpokenTab; label: string; icon: typeof MessageCircle }[] = [
  { id: "script", label: "对白剧本", icon: MessageCircle },
  { id: "roleplay", label: "角色扮演", icon: Users },
  { id: "drills", label: "开口操练", icon: AudioWaveform },
  { id: "expressions", label: "地道表达", icon: Sparkles },
  { id: "culture", label: "文化札记", icon: Compass },
];

function SpokenClassroom({
  course,
  episode,
  tab,
}: {
  course: SpokenCourse;
  episode: SpokenEpisode;
  tab: SpokenTab;
}) {
  const spokenDone = useStore((s) => s.progress.spokenDone);
  const sfx = useStore((s) => s.settings.sfx);
  const audioVolume = useStore((s) => s.settings.audioVolume ?? 1);
  const isDone = !!spokenDone?.[episode.id];

  const castMap = useMemo(
    () => new Map(course.cast.map((c) => [c.id, c])),
    [course.cast],
  );

  const epIndex = course.episodes.findIndex((e) => e.id === episode.id);
  const prevEp = epIndex > 0 ? course.episodes[epIndex - 1] : null;
  const nextEp =
    epIndex >= 0 && epIndex < course.episodes.length - 1
      ? course.episodes[epIndex + 1]
      : null;

  const [currentIdx, setCurrentIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [waitingUser, setWaitingUser] = useState(false);
  const [loopOne, setLoopOne] = useState(false);
  const [rate, setRate] = useState<number>(1);
  const [viewMode, setViewMode] = useState<ViewMode>("both");
  const [roleSpeaker, setRoleSpeaker] = useState<string | null>(null);
  const [hideMyEn, setHideMyEn] = useState(true);
  const [revealedLines, setRevealedLines] = useState<Set<number>>(new Set());
  const [revealedDrills, setRevealedDrills] = useState<Set<number>>(new Set());
  const [dossierMember, setDossierMember] = useState<CastMember | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const gapTimerRef = useRef<number | null>(null);
  const playSeqRef = useRef(0);
  const lineRefs = useRef<(HTMLDivElement | null)[]>([]);

  const stateRef = useRef({
    episode,
    loopOne,
    rate,
    roleSpeaker,
    isPlaying,
    waitingUser,
  });
  stateRef.current = {
    episode,
    loopOne,
    rate,
    roleSpeaker,
    isPlaying,
    waitingUser,
  };

  const stopPlayback = useCallback(() => {
    playSeqRef.current++;
    if (gapTimerRef.current !== null) {
      window.clearTimeout(gapTimerRef.current);
      gapTimerRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current = null;
    }
    setIsPlaying(false);
    setWaitingUser(false);
  }, []);

  // Reset cleanly on episode switch
  useEffect(() => {
    stopPlayback();
    setCurrentIdx(0);
    setLoopOne(false);
    setRoleSpeaker(null);
    setRevealedLines(new Set());
    setRevealedDrills(new Set());
  }, [episode.id, stopPlayback]);

  // Cleanup on unmount
  useEffect(() => stopPlayback, [stopPlayback]);

  // Auto-scroll active line into comfortable view
  useEffect(() => {
    if (!isPlaying && !waitingUser) return;
    const el = lineRefs.current[currentIdx];
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [currentIdx, isPlaying, waitingUser]);

  const playLineAt = useCallback(
    (
      idx: number,
      opts?: { continuous?: boolean; forcePlayMine?: boolean; loop?: boolean },
    ) => {
      const { episode: ep, rate: playbackRate, roleSpeaker: role } = stateRef.current;
      if (idx < 0 || idx >= ep.lines.length) {
        stopPlayback();
        return;
      }

      playSeqRef.current++;
      const seq = playSeqRef.current;
      if (gapTimerRef.current !== null) {
        window.clearTimeout(gapTimerRef.current);
        gapTimerRef.current = null;
      }
      if (audioRef.current) {
        audioRef.current.onended = null;
        audioRef.current.onerror = null;
        audioRef.current.pause();
        audioRef.current = null;
      }

      const line = ep.lines[idx];
      setCurrentIdx(idx);

      // In role-play mode, pause and prompt the user when it's their turn
      if (opts?.continuous && role && line.speaker === role && !opts.forcePlayMine) {
        setIsPlaying(false);
        setWaitingUser(true);
        return;
      }

      const audioUrl = spokenAudioUrl(line.audio);
      const audio = new Audio(audioUrl);
      bindElementVolume(audio, audioUrl);
      audio.playbackRate = playbackRate;
      audioRef.current = audio;
      setWaitingUser(false);
      setIsPlaying(true);

      audio.onended = () => {
        if (playSeqRef.current !== seq) return;
        const curLoop = opts?.loop ?? stateRef.current.loopOne;
        if (curLoop) {
          gapTimerRef.current = window.setTimeout(() => {
            if (playSeqRef.current !== seq) return;
            playLineAt(idx, {
              continuous: opts?.continuous,
              forcePlayMine: true,
              loop: true,
            });
          }, 320);
          return;
        }
        if (opts?.continuous) {
          const nextIdx = idx + 1;
          if (nextIdx >= stateRef.current.episode.lines.length) {
            stopPlayback();
            return;
          }
          gapTimerRef.current = window.setTimeout(() => {
            if (playSeqRef.current !== seq) return;
            playLineAt(nextIdx, { continuous: true });
          }, 280);
          return;
        }
        setIsPlaying(false);
      };

      audio.onerror = () => {
        if (playSeqRef.current !== seq) return;
        setIsPlaying(false);
      };

      void audio.play().catch(() => {
        if (playSeqRef.current === seq) setIsPlaying(false);
      });
    },
    [stopPlayback],
  );

  // Sync live playbackRate changes
  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate]);

  // Keep master voice gain synced with persisted volume setting
  useEffect(() => {
    setMasterAudioVolume(audioVolume);
  }, [audioVolume]);

  const togglePlayAll = useCallback(() => {
    if (isPlaying) {
      stopPlayback();
      return;
    }
    if (waitingUser) {
      const nextIdx = currentIdx + 1;
      if (nextIdx < episode.lines.length) playLineAt(nextIdx, { continuous: true });
      else stopPlayback();
      return;
    }
    playLineAt(currentIdx, { continuous: true });
  }, [isPlaying, waitingUser, currentIdx, episode.lines.length, playLineAt, stopPlayback]);

  const advanceFromUserTurn = useCallback(() => {
    const nextIdx = currentIdx + 1;
    if (nextIdx < episode.lines.length) {
      playLineAt(nextIdx, { continuous: true });
    } else {
      stopPlayback();
    }
  }, [currentIdx, episode.lines.length, playLineAt, stopPlayback]);

  // Keyboard shortcuts: Space to play/pause/continue, ←/→ for prev/next line
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable) return;
      if (e.code === "Space" && tab === "script") {
        e.preventDefault();
        togglePlayAll();
      } else if (e.key === "ArrowLeft" && tab === "script" && currentIdx > 0) {
        e.preventDefault();
        playLineAt(currentIdx - 1, { continuous: isPlaying });
      } else if (
        e.key === "ArrowRight" &&
        tab === "script" &&
        currentIdx < episode.lines.length - 1
      ) {
        e.preventDefault();
        playLineAt(currentIdx + 1, { continuous: isPlaying });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tab, togglePlayAll, currentIdx, episode.lines.length, playLineAt, isPlaying]);

  const speakerCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of episode.lines) {
      if (l.speaker === "host") continue;
      map.set(l.speaker, (map.get(l.speaker) ?? 0) + 1);
    }
    return map;
  }, [episode.lines]);

  const cycleRate = () => {
    const idx = RATES.indexOf(rate as (typeof RATES)[number]);
    setRate(RATES[(idx + 1) % RATES.length]);
  };

  const startRolePlay = (speakerId: string) => {
    if (sfx) void cue("tap");
    stopPlayback();
    setRoleSpeaker(speakerId);
    setRevealedLines(new Set());
    go({ page: "spoken", ep: episode.id, tab: "script" });
    setCurrentIdx(0);
    window.setTimeout(() => playLineAt(0, { continuous: true }), 80);
  };

  const activeLine = episode.lines[currentIdx];
  const activeSpeaker = activeLine ? castMap.get(activeLine.speaker) : undefined;

  return (
    <div className="page spk-classroom">
      {/* Top breadcrumb */}
      <div className="spk-crumb">
        <a className="spk-back" href="#/spoken">
          <ArrowLeft size={16} /> 现代版走遍美国
        </a>
        <div className="spk-crumb-actions">
          <button
            type="button"
            className={`btn btn-ghost${isDone ? " is-on" : ""}`}
            onClick={() => {
              if (sfx) void cue(isDone ? "tap" : "complete");
              toggleSpokenDone(episode.id);
            }}
          >
            <CheckCircle2 size={15} />
            {isDone ? "已完成" : "标为已完成"}
          </button>
        </div>
      </div>

      {/* Episode hero */}
      <header className="spk-ep-hero">
        <div className="spk-ep-hero-top">
          <span className="spk-ep-num">
            EP {String(episode.num).padStart(2, "0")}
          </span>
          <span className="spk-level-chip">{episode.level}</span>
          <span className="spk-ep-scene">{episode.scene}</span>
          {episode.duration > 0 && (
            <span className="spk-ep-meta">
              · {formatSpokenDuration(episode.duration)}
            </span>
          )}
        </div>
        <h1>
          {episode.titleEn}
          <small>{episode.titleZh}</small>
        </h1>
        <p className="spk-ep-goal">
          <b>本集目标：</b>
          {episode.goalZh}
        </p>
        {episode.accents && episode.accents.length > 0 && (
          <div className="spk-ep-accents" style={{ marginTop: 10 }}>
            {episode.accents.map((acc) => (
              <span
                key={acc}
                className={`spk-accent-pill${acc !== "美音" ? " is-intl" : ""}`}
              >
                {acc !== "美音" && <Globe2 size={10} />}
                {acc}
              </span>
            ))}
          </div>
        )}
        {episode.accentTip && (
          <div className="spk-accent-tip">
            <b>
              <Globe2 size={13} style={{ verticalAlign: "-2px", marginRight: 5 }} />
              口音听辨提示
            </b>
            <span>{episode.accentTip}</span>
          </div>
        )}
      </header>

      {/* Role-play quick selector */}
      <div className="spk-rp-strip" role="group" aria-label="选择扮演角色">
        <span className="spk-rp-label">
          <Mic size={13} /> 角色模式
        </span>
        <button
          type="button"
          className={`spk-rp-chip${roleSpeaker === null ? " is-on" : ""}`}
          onClick={() => {
            setRoleSpeaker(null);
            setWaitingUser(false);
          }}
        >
          旁观收听
        </button>
        {episode.speakers.map((sid) => {
          const m = castMap.get(sid);
          const on = roleSpeaker === sid;
          return (
            <button
              key={sid}
              type="button"
              className={`spk-rp-chip tone-${m?.tone ?? "sage"}${on ? " is-on" : ""}`}
              onClick={() => {
                setRoleSpeaker(on ? null : sid);
                setWaitingUser(false);
                setRevealedLines(new Set());
              }}
            >
              扮演 {m?.name ?? sid} ({speakerCounts.get(sid) ?? 0}句)
            </button>
          );
        })}
      </div>

      {/* Tabs */}
      <nav className="spk-tabs" aria-label="本集学习视图">
        {TABS.filter(
          (t) => t.id !== "drills" || (episode.drills && episode.drills.length > 0),
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`spk-tab${tab === id ? " is-on" : ""}`}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => go({ page: "spoken", ep: episode.id, tab: id }, null, true)}
          >
            <Icon size={15} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* TAB: Script */}
      {tab === "script" && (
        <section>
          <div className="spk-toolbar">
            <div className="spk-toolbar-group segmented" role="group" aria-label="字幕语言">
              {(
                [
                  ["both", "中英"],
                  ["en", "纯英"],
                  ["zh", "纯中"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={viewMode === id ? "is-on" : ""}
                  onClick={() => setViewMode(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="spk-toolbar-group">
              {roleSpeaker && (
                <button
                  type="button"
                  className={`chip-btn${hideMyEn ? " is-on" : ""}`}
                  onClick={() => {
                    setHideMyEn((h) => !h);
                    setRevealedLines(new Set());
                  }}
                >
                  {hideMyEn ? <EyeOff size={13} /> : <Eye size={13} />}
                  {hideMyEn ? "隐藏我的台词" : "显示我的台词"}
                </button>
              )}
              <span className="spk-ep-meta">
                点任意单词查词 · 空格播放/继续
              </span>
            </div>
          </div>

          <div className="spk-lines">
            {episode.lines.map((line, idx) => {
              const member = castMap.get(line.speaker);
              const isActive = currentIdx === idx;
              const isNarrator = line.speaker === "host";
              const isMine = !!roleSpeaker && line.speaker === roleSpeaker;
              const masked =
                isMine && hideMyEn && !revealedLines.has(idx) && viewMode !== "zh";
              const lineLoopOn = loopOne && isActive;

              return (
                <div
                  key={idx}
                  ref={(el) => {
                    lineRefs.current[idx] = el;
                  }}
                  className={`spk-line tone-${member?.tone ?? "sage"}${isNarrator ? " is-narrator" : ""}${isActive ? " is-active" : ""}${isMine ? " is-mine" : ""}`}
                >
                  <button
                    type="button"
                    className="spk-avatar-btn"
                    onClick={() => member && setDossierMember(member)}
                    title={member ? `查看 ${member.name} 的人物档案` : undefined}
                    aria-label={member ? `查看 ${member.name} 的人物档案` : undefined}
                  >
                    <CastAvatar member={member} />
                  </button>
                  <div className="spk-line-body">
                    <div className="spk-line-head">
                      <button
                        type="button"
                        className="spk-speaker-btn"
                        onClick={() => member && setDossierMember(member)}
                        title={member ? `查看 ${member.name} 的背景故事与性格习惯` : undefined}
                      >
                        <span className="spk-speaker-name">
                          {member?.name ?? line.speaker}
                        </span>
                        <span className="spk-speaker-role">
                          {member?.zhName}
                        </span>
                      </button>
                      {member?.accentGroup === "intl" && member.accent && (
                        <span className="spk-accent-pill is-intl">
                          {member.accent}
                        </span>
                      )}
                      {isMine && <span className="spk-you-badge">你的台词</span>}
                    </div>

                    {viewMode !== "zh" && (
                      <div
                        className={`spk-line-en${masked ? " is-masked" : ""}`}
                        onClick={
                          masked
                            ? () =>
                                setRevealedLines((prev) => {
                                  const next = new Set(prev);
                                  next.add(idx);
                                  return next;
                                })
                            : undefined
                        }
                        title={masked ? "点击显示台词" : undefined}
                      >
                        <InteractiveSentence
                          text={line.en}
                          word=""
                          entryId={`${episode.id}-${idx}`}
                        />
                      </div>
                    )}

                    {viewMode !== "en" && (
                      <div className="spk-line-zh">{line.zh}</div>
                    )}

                    {line.note && (
                      <div className="spk-line-note">
                        <b>口语提示</b>
                        {line.note}
                      </div>
                    )}

                    {isActive && waitingUser && isMine && (
                      <div className="spk-your-turn">
                        <span className="spk-your-turn-text">
                          <Mic size={14} /> 轮到你开口了！
                        </span>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={advanceFromUserTurn}
                        >
                          我说完了，继续 →
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() =>
                            playLineAt(idx, {
                              continuous: false,
                              forcePlayMine: true,
                            })
                          }
                        >
                          <Volume2 size={14} /> 听示范
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="spk-line-actions">
                    <button
                      type="button"
                      className={`spk-mini-btn${isActive && isPlaying && !lineLoopOn ? " is-on" : ""}`}
                      onClick={() => {
                        if (isActive && isPlaying) {
                          stopPlayback();
                        } else {
                          playLineAt(idx, {
                            continuous: false,
                            forcePlayMine: true,
                            loop: false,
                          });
                        }
                      }}
                      title="单句播放（不往后连播）"
                      aria-label={`播放第 ${idx + 1} 句`}
                    >
                      {isActive && isPlaying ? (
                        <Pause size={13} fill="currentColor" />
                      ) : (
                        <Play size={13} fill="currentColor" />
                      )}
                    </button>
                    <button
                      type="button"
                      className={`spk-mini-btn${lineLoopOn ? " is-on" : ""}`}
                      onClick={() => {
                        if (lineLoopOn && isPlaying) {
                          setLoopOne(false);
                          stopPlayback();
                        } else {
                          setLoopOne(true);
                          playLineAt(idx, {
                            continuous: false,
                            forcePlayMine: true,
                            loop: true,
                          });
                        }
                      }}
                      title="单句循环"
                      aria-label={`循环播放第 ${idx + 1} 句`}
                    >
                      <Repeat size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB: Roleplay */}
      {tab === "roleplay" && (
        <section>
          <p className="lede" style={{ marginBottom: 16 }}>
            选一个角色开始对戏：播放时系统会自动替其他角色配音，轮到你的台词自动停下来等你开口。推荐同时开启「隐藏我的台词」，先看着中文说，再点开对照原音。
          </p>
          <div className="spk-rp-grid">
            {episode.speakers.map((sid) => {
              const member = castMap.get(sid);
              const count = speakerCounts.get(sid) ?? 0;
              return (
                <article
                  key={sid}
                  className={`spk-rp-card tone-${member?.tone ?? "sage"}`}
                >
                  <div className="spk-cast-top">
                    <CastAvatar member={member} size="lg" />
                    <div className="spk-cast-name">
                      <strong>
                        {member?.name ?? sid} · {member?.zhName}
                      </strong>
                      <span>
                        本集 {count} 句台词 · {member?.role}
                      </span>
                    </div>
                  </div>
                  <p>{member?.bio}</p>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => startRolePlay(sid)}
                  >
                    <Mic size={14} /> 扮演 {member?.name ?? sid} 开始对戏
                  </button>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB: Drills */}
      {tab === "drills" && episode.drills && episode.drills.length > 0 && (
        <section>
          <p className="lede" style={{ marginBottom: 16 }}>
            光听不练很难形成肌肉记忆：先看中文情境与对方原话，自己开口说一遍，再点击「查看地道升级」对比母语者更自然、更有分寸的表达。
          </p>
          <div className="spk-drill-grid">
            {episode.drills.map((d, i) => {
              const revealed = revealedDrills.has(i);
              return (
                <article key={i} className="spk-drill-card">
                  <div className="spk-drill-num">操练 {i + 1}</div>
                  <p className="spk-drill-prompt">{d.promptZh}</p>
                  <div className="spk-drill-partner">
                    <span>对方说</span>
                    <InteractiveSentence
                      text={d.partnerEn}
                      word=""
                      entryId={`${episode.id}-dp-${i}`}
                    />
                  </div>
                  <div className="spk-drill-compare">
                    <div className="spk-drill-col is-basic">
                      <span className="spk-drill-tag">基础表达</span>
                      <p>{d.basicEn}</p>
                    </div>
                    <div
                      className={`spk-drill-col is-upgrade${revealed ? "" : " is-masked"}`}
                      role={revealed ? undefined : "button"}
                      tabIndex={revealed ? undefined : 0}
                      onClick={
                        revealed
                          ? undefined
                          : () =>
                              setRevealedDrills((prev) => {
                                const next = new Set(prev);
                                next.add(i);
                                return next;
                              })
                      }
                      onKeyDown={
                        revealed
                          ? undefined
                          : (e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setRevealedDrills((prev) => {
                                  const next = new Set(prev);
                                  next.add(i);
                                  return next;
                                });
                              }
                            }
                      }
                    >
                      <div className="spk-drill-tag-row">
                        <span className="spk-drill-tag">
                          {revealed ? "地道升级" : "点击查看地道升级"}
                        </span>
                        {revealed && (
                          <button
                            type="button"
                            className="spk-drill-hide-btn"
                            onClick={() =>
                              setRevealedDrills((prev) => {
                                const next = new Set(prev);
                                next.delete(i);
                                return next;
                              })
                            }
                          >
                            收起
                          </button>
                        )}
                      </div>
                      {revealed ? (
                        <>
                          <p className="spk-drill-en">
                            <InteractiveSentence
                              text={d.upgradeEn}
                              word=""
                              entryId={`${episode.id}-du-${i}`}
                            />
                          </p>
                          <p className="spk-drill-zh">{d.upgradeZh}</p>
                        </>
                      ) : (
                        <p className="spk-drill-placeholder">
                          先大声说出你的回答，再点击展开母语升级版 →
                        </p>
                      )}
                    </div>
                  </div>
                  {revealed && (
                    <div className="spk-line-note" style={{ marginTop: 10 }}>
                      <b>教练点评</b>
                      {d.tip}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB: Expressions */}
      {tab === "expressions" && (
        <section>
          {episode.phonetics && episode.phonetics.length > 0 && (
            <div className="spk-phon-block">
              <div className="spk-section-head" style={{ marginBottom: 12 }}>
                <h3>连读 · 弱读 · 节奏拆解</h3>
                <small>本集最容易听漏或读僵的 4 处语音现象</small>
              </div>
              <div className="spk-phon-grid">
                {episode.phonetics.map((ph, i) => (
                  <article key={i} className="spk-phon-card">
                    <div className="spk-phon-text">{ph.text}</div>
                    <div className="spk-phon-ipa">{ph.ipa}</div>
                    <p>{ph.tip}</p>
                  </article>
                ))}
              </div>
            </div>
          )}
          <div className="spk-expr-grid">
            {episode.expressions.map((expr, i) => (
              <article key={i} className="spk-expr-card">
                <div className="spk-expr-phrase">{expr.phrase}</div>
                <div className="spk-expr-zh">{expr.zh}</div>
                <p className="spk-expr-usage">{expr.usage}</p>
                <div className="spk-expr-ex">
                  <InteractiveSentence
                    text={expr.example}
                    word=""
                    entryId={`${episode.id}-ex-${i}`}
                  />
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* TAB: Culture */}
      {tab === "culture" && (
        <section className="spk-culture-card">
          {episode.accentTip && (
            <div className="spk-accent-tip" style={{ marginBottom: 18 }}>
              <b>
                <Globe2 size={13} style={{ verticalAlign: "-2px", marginRight: 5 }} />
                口音听辨与沟通特征
              </b>
              <span>{episode.accentTip}</span>
            </div>
          )}
          <h3>
            <BookOpen
              size={18}
              style={{ verticalAlign: "-3px", marginRight: 8 }}
            />
            文化语境与沟通潜规则
          </h3>
          <p>{episode.cultureNote}</p>
        </section>
      )}

      {/* Prev / Next episode */}
      <nav className="spk-ep-nav" aria-label="上下集导航">
        {prevEp ? (
          <a href={`#/spoken/${prevEp.id}`}>
            <ChevronLeft size={16} />
            <span>
              EP {String(prevEp.num).padStart(2, "0")} · {prevEp.titleZh}
            </span>
          </a>
        ) : (
          <span />
        )}
        {nextEp ? (
          <a href={`#/spoken/${nextEp.id}`}>
            <span>
              EP {String(nextEp.num).padStart(2, "0")} · {nextEp.titleZh}
            </span>
            <ChevronRight size={16} />
          </a>
        ) : (
          <a href="#/spoken">
            <span>返回剧集目录</span>
            <ArrowRight size={16} />
          </a>
        )}
      </nav>

      {/* Sticky audio dock — portaled to body to escape .page's page-in transform */}
      <CharacterDossierSheet
        member={dossierMember}
        course={course}
        onClose={() => setDossierMember(null)}
      />

      {createPortal(
        <div className="spk-dock" role="region" aria-label="口语播放器">
          <button
            type="button"
            className="spk-mini-btn"
            disabled={currentIdx <= 0}
            onClick={() => playLineAt(currentIdx - 1, { continuous: isPlaying })}
            aria-label="上一句"
          >
            <SkipBack size={15} />
          </button>
          <button
            type="button"
            className="spk-dock-play"
            onClick={togglePlayAll}
            aria-label={isPlaying ? "暂停播放" : "连播本集"}
          >
            {isPlaying ? (
              <Pause size={18} fill="currentColor" />
            ) : (
              <Play size={18} fill="currentColor" />
            )}
          </button>
          <button
            type="button"
            className="spk-mini-btn"
            disabled={currentIdx >= episode.lines.length - 1}
            onClick={() => playLineAt(currentIdx + 1, { continuous: isPlaying })}
            aria-label="下一句"
          >
            <SkipForward size={15} />
          </button>
          <div className="spk-dock-meta">
            <strong>
              {waitingUser
                ? `轮到你 · ${activeSpeaker?.name ?? ""}`
                : `${activeSpeaker?.name ?? ""} · ${activeLine?.en ?? ""}`}
            </strong>
            <span>
              {currentIdx + 1} / {episode.lines.length}
              {loopOne ? " · 单句循环" : ""}
              {roleSpeaker ? ` · 扮演 ${castMap.get(roleSpeaker)?.name ?? roleSpeaker}` : ""}
            </span>
          </div>
          <button
            type="button"
            className={`spk-mini-btn${loopOne ? " is-on" : ""}`}
            onClick={() => setLoopOne((l) => !l)}
            title="单句循环"
            aria-label="切换单句循环"
          >
            <Repeat size={14} />
          </button>
          <VolumeControl />
          <button
            type="button"
            className="spk-dock-rate"
            onClick={cycleRate}
            title="切换语速"
          >
            {rate.toFixed(2).replace(/\.00$/, "")}x
          </button>
        </div>,
        document.body,
      )}
    </div>
  );
}
