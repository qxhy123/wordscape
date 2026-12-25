/* 课文汉字：索引、读音规范化、音频来源与词条判定（移植自原 japanese/kanji/app.js）。 */
import { contentUrl } from "../config";
import type {
  AudioSource,
  KanjiAudioMap,
  KanjiCharacter,
  KanjiData,
  KanjiPlayableWord,
  KanjiReadingMap,
  KanjiReadingWord,
  KanjiWord,
} from "./types";

export const READING_KIND_TITLES: Record<string, string> = { on: "音读", kun: "训读", nanori: "名乘" };
const SAFE_ID = /^[A-Za-z0-9_-]+$/;

export function kindLabel(character: KanjiCharacter): string {
  if (character.kind === "chinese-quote") return "中文引用字";
  if (character.kind === "iteration") return "迭字符";
  return "日语汉字";
}

export function normalizeKana(value: string | undefined): string {
  return String(value || "")
    .normalize("NFKC")
    .replace(/\s/g, "")
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

export function readingKey(value: string | undefined): string {
  return normalizeKana(String(value || "").replace(/[.\-]/g, ""));
}

export function normalizeMeaning(value: string | undefined): string {
  return String(value || "").replace(/[\s，。；：、,.!！?？/／（）()]/g, "");
}

export function isCharacterReading(word: KanjiPlayableWord): word is KanjiReadingWord {
  return (word as KanjiReadingWord).referenceType === "character-reading";
}

export function wordReadings(word: KanjiWord): string[] {
  return [...new Set([word.reading, ...(word.acceptedReadings || [])])];
}

export function alternateReadings(word: KanjiWord): string[] {
  return wordReadings(word).filter((reading) => normalizeKana(reading) !== normalizeKana(word.reading));
}

export function isReadingReference(word: KanjiWord): boolean {
  return word.origin === "dictionary" && word.practiceEligible === false;
}

export function originLabel(word: KanjiWord): string {
  if (isReadingReference(word)) return "字音参照 · 字典";
  return word.origin === "dictionary" ? "补充例词 · 字典" : "课内表达";
}

export function wordMeaning(word: KanjiWord): string {
  return word.chinese || (word.meaningsEn?.length ? `词义（英）：${word.meaningsEn.join("；")}` : "请结合原课句意理解");
}

export function readingPlaybackLabel(item: KanjiReadingWord): string {
  return `${item.character} · ${READING_KIND_TITLES[item.kind]}：${item.rawReading}；播放 ${item.audioReading}${
    item.kind === "nanori" ? "（字典人名参考）" : ""
  }${item.audioMode === "linking" && item.audioNote ? `；${item.audioNote}` : ""}`;
}

export function readingSourceLabel(source: AudioSource | undefined): string {
  const type = source?.type === "recording" ? "真人录音" : source?.type === "synthesis" ? "合成朗读" : "读音示范";
  return `${type}：${source?.label || "字典读音音频"}`;
}

const listeningCache = new Map<string, string>();
const VOWELS: [string, string][] = [
  ["あかがさざただなはばぱまやらわぁゃ", "あ"],
  ["いきぎしじちにひびぴみりぃ", "い"],
  ["うくぐすずつぬふぶぷむゆるゔぅゅ", "う"],
  ["えけげせぜてでねへべぺめれぇ", "え"],
  ["おこごそぞとどのほぼぽもよろぉょ", "お"],
];

/** 只用于排除听辨题中读音难以区分的干扰项；写答案时不做读音折叠。 */
export function listeningKey(value: string): string {
  const cached = listeningCache.get(value);
  if (cached !== undefined) return cached;
  const normalized = normalizeKana(value)
    .replace(/ぢ/g, "じ")
    .replace(/づ/g, "ず")
    .replace(/を/g, "お")
    .replace(/ゐ/g, "い")
    .replace(/ゑ/g, "え");
  let expanded = "";
  for (const character of normalized) {
    if (character !== "ー") {
      expanded += character;
      continue;
    }
    const previous = expanded.at(-1) || "";
    expanded += VOWELS.find(([letters]) => letters.includes(previous))?.[1] || "ー";
  }
  const key = expanded
    .replace(/([おこごそぞとどのほぼぽもよろぉょ])う/g, "$1お")
    .replace(/([えけげせぜてでねへべぺめれぇ])い/g, "$1え");
  listeningCache.set(value, key);
  return key;
}

export interface KanjiIndex {
  data: KanjiData;
  byCharacter: Map<string, KanjiCharacter>;
  byWord: Map<string, KanjiWord>;
  bookIds: Set<string>;
  bookTitles: Map<string, string>;
  audioSources: KanjiAudioMap;
  readingAudio: KanjiReadingMap;
  usableWords: KanjiWord[];
  searchIndex: Map<string, string>;
  soundCache: Map<string, string[]>;
}

export function buildKanjiIndex(data: KanjiData, audioSources: KanjiAudioMap, readingAudio: KanjiReadingMap): KanjiIndex {
  const byCharacter = new Map(data.characters.map((c) => [c.character, c]));
  const byWord = new Map(data.words.map((w) => [w.id, w]));
  const index: KanjiIndex = {
    data,
    byCharacter,
    byWord,
    bookIds: new Set(data.books.map((b) => b.id)),
    bookTitles: new Map(data.books.map((b) => [b.id, b.title])),
    audioSources,
    readingAudio,
    usableWords: [],
    searchIndex: new Map(),
    soundCache: new Map(),
  };
  index.usableWords = data.words.filter((word) => usableWord(index, word));
  for (const character of data.characters) {
    const text = [
      character.character,
      ...(character.on || []),
      ...(character.kun || []),
      ...(character.nanori || []),
      ...charWords(index, character).flatMap((word) => [word.expression, word.reading, word.chinese || ""]),
    ].join(" ");
    index.searchIndex.set(character.character, normalizeKana(text).toLowerCase());
  }
  return index;
}

export function soundKeys(index: KanjiIndex, word: KanjiWord): string[] {
  let keys = index.soundCache.get(word.id);
  if (!keys) {
    keys = [...new Set(wordReadings(word).map(listeningKey))];
    index.soundCache.set(word.id, keys);
  }
  return keys;
}

export function usableWord(index: KanjiIndex, word: KanjiWord | undefined): word is KanjiWord {
  return Boolean(
    word &&
      word.practiceEligible !== false &&
      typeof word.expression === "string" &&
      word.expression.trim() &&
      typeof word.reading === "string" &&
      /^[\p{Script=Hiragana}\p{Script=Katakana}\p{Mark}ー\s]+$/u.test(word.reading) &&
      !(word.kanji || []).some((c) => index.byCharacter.get(c)?.kind === "chinese-quote"),
  );
}

export function primaryWord(index: KanjiIndex, character: KanjiCharacter): KanjiWord | undefined {
  return (
    (character.primaryWordId ? index.byWord.get(character.primaryWordId) : undefined) ||
    (character.wordIds || []).map((id) => index.byWord.get(id)).find(Boolean)
  );
}

export function charWords(index: KanjiIndex, character: KanjiCharacter): KanjiWord[] {
  const list = [primaryWord(index, character), ...(character.wordIds || []).map((id) => index.byWord.get(id))];
  const unique = new Map<string, KanjiWord>();
  for (const word of list) if (word && !unique.has(word.id)) unique.set(word.id, word);
  return [...unique.values()];
}

export function sourceFor(index: KanjiIndex, word: KanjiPlayableWord): AudioSource | undefined {
  return isCharacterReading(word) ? word.audioSource : index.audioSources[word.audioId || word.id];
}

export function hasAudio(index: KanjiIndex, word: KanjiPlayableWord): boolean {
  const id = word.audioId || word.id;
  return Boolean(
    sourceFor(index, word) &&
      SAFE_ID.test(id) &&
      (!isCharacterReading(word) || word.audioPath === `audio/readings/${id}.mp3`),
  );
}

export function kanjiAudioUrl(word: KanjiPlayableWord): string {
  return isCharacterReading(word)
    ? contentUrl(`japanese/kanji/${word.audioPath}`)
    : contentUrl(`japanese/kanji/audio/${encodeURIComponent(word.audioId || word.id)}.mp3`);
}

export function readingReference(
  index: KanjiIndex,
  key: string,
  kind: string,
  rawReading: string,
  character: string,
): KanjiReadingWord | null {
  const owner = index.byCharacter.get(character);
  const clip = index.readingAudio[key];
  const list = owner ? ((owner as unknown as Record<string, string[] | undefined>)[kind] || []) : [];
  if (
    !owner ||
    owner.kind !== "kanji" ||
    !READING_KIND_TITLES[kind] ||
    !list.includes(rawReading) ||
    readingKey(rawReading) !== key ||
    !clip ||
    clip.reading !== key
  ) {
    return null;
  }
  const id = clip.audioId || clip.id;
  if (!SAFE_ID.test(id || "") || clip.path !== `audio/readings/${id}.mp3`) return null;
  return {
    id,
    audioId: id,
    reading: key,
    audioReading: clip.audioReading || key,
    audioMode: clip.mode || "plain",
    audioNote: clip.note || "",
    expression: rawReading,
    rawReading,
    kind,
    character,
    referenceType: "character-reading",
    audioPath: clip.path,
    audioSource: clip,
  };
}

export function scopeMatches(
  courses: { bookId: string; lessonId: string }[] | undefined,
  bookId: string,
  lessonKey: string,
): boolean {
  return (courses || []).some(
    (course) =>
      (bookId === "all" || course.bookId === bookId) &&
      (lessonKey === "all" || `${course.bookId}/${course.lessonId}` === lessonKey),
  );
}
