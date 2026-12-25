/* Modern Family Album, U.S.A. ("Brooklyn Days") — types & lazy loader */

import { getSpokenAudioRoot } from "../config";

export type SpokenTone = "terra" | "sky" | "ochre" | "sage" | "plum";

export interface CastCatchphrase {
  en: string;
  zh: string;
}

export interface CastMember {
  id: string;
  name: string;
  zhName: string;
  role: string;
  age?: string;
  origin?: string;
  relationships?: string;
  tone: SpokenTone;
  voice: string;
  rate: string;
  accent?: string;
  accentGroup?: "us" | "intl";
  traits?: string[];
  bio: string;
  backstory?: string;
  habits?: string[];
  speechStyle?: string;
  catchphrases?: CastCatchphrase[];
  sampleEn: string;
}

export interface SpokenAct {
  id: number;
  title: string;
  enTitle: string;
  desc: string;
}

export interface SpokenLine {
  idx: number;
  speaker: string;
  en: string;
  zh: string;
  note?: string;
  audio: string;
  dur: number;
}

export interface SpokenExpression {
  phrase: string;
  zh: string;
  usage: string;
  example: string;
}

export interface SpokenPhonetic {
  text: string;
  ipa: string;
  tip: string;
}

export interface SpokenDrill {
  promptZh: string;
  partnerEn: string;
  basicEn: string;
  upgradeEn: string;
  upgradeZh: string;
  tip: string;
}

export interface SpokenEpisode {
  id: string;
  act: number;
  num: number;
  titleEn: string;
  titleZh: string;
  scene: string;
  level: string;
  accents?: string[];
  accentTip?: string;
  summaryZh: string;
  goalZh: string;
  duration: number;
  lineCount: number;
  exprCount: number;
  drillCount?: number;
  phoneticCount?: number;
  speakers: string[];
  lines: SpokenLine[];
  expressions: SpokenExpression[];
  phonetics?: SpokenPhonetic[];
  drills?: SpokenDrill[];
  cultureNote: string;
}

export interface SpokenCourse {
  id: string;
  title: string;
  enTitle: string;
  subtitle: string;
  season: number;
  generatedAt: string;
  cast: CastMember[];
  acts: SpokenAct[];
  accents?: string[];
  episodeCount: number;
  lineCount: number;
  exprCount: number;
  drillCount?: number;
  phoneticCount?: number;
  episodes: SpokenEpisode[];
}

const DATA_BASE = `${import.meta.env.BASE_URL}data`;

let cachedPromise: Promise<SpokenCourse> | null = null;

export function loadSpoken(): Promise<SpokenCourse> {
  if (!cachedPromise) {
    cachedPromise = fetch(`${DATA_BASE}/spoken.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`现代版走遍美国数据加载失败（${res.status}）`);
        return res.json() as Promise<SpokenCourse>;
      })
      .catch((err) => {
        cachedPromise = null;
        throw err;
      });
  }
  return cachedPromise;
}

export function spokenAudioUrl(relPath: string): string {
  const clean = relPath.replace(/^\/+/, "");
  const root = getSpokenAudioRoot();
  return root ? `${root}/${clean}` : `/${clean}`;
}

export function formatSpokenDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "—";
  const total = Math.round(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
