/* 课文汉字练习：词义组、形近字组、选项生成与记录。 */
import {
  hasAudio,
  normalizeMeaning,
  scopeMatches,
  soundKeys,
  wordMeaning,
  type KanjiIndex,
} from "./kanjiModel";
import { shuffle } from "./kanaModel";
import type { KanjiWord } from "./types";

export type KanjiMode = "flash" | "write" | "listen" | "meaning" | "shape";

export const KANJI_MODES: { id: KanjiMode; label: string; title: string }[] = [
  { id: "flash", label: "01 · 回想卡片", title: "回想卡片" },
  { id: "write", label: "02 · 看词写假名", title: "看词写假名" },
  { id: "listen", label: "03 · 听音选词", title: "听音选词" },
  { id: "meaning", label: "04 · 词义辨认", title: "词义辨认" },
  { id: "shape", label: "05 · 形近字词专项", title: "形近字词专项" },
];

type MeaningRule = [string, RegExp, string?];

// 词义组只从已有词条中挑选；每组为一小组概念明确、互不混淆的常用词。
const MEANING_GROUPS: MeaningRule[][] = [
  [["学校", /学校/], ["病院", /医院/], ["銀行", /银行/], ["駅", /车站/], ["図書館", /图书馆/], ["郵便局", /邮局/], ["喫茶店", /咖啡馆|饮茶店/], ["旅館", /旅馆/], ["市役所", /市政府/], ["居酒屋", /居酒屋|酒馆/]],
  [["学生", /学生/], ["先生", /老师|教师/, "teacher"], ["教師", /教师/, "teacher"], ["医者", /医生/], ["店員", /店员/], ["友達", /朋友/], ["観光客", /游客/], ["上級者", /高水平/]],
  [["犬", /狗/], ["猫", /猫/], ["鳥", /鸟/], ["魚", /鱼/], ["馬", /马/], ["牛", /牛/], ["豚", /猪/], ["象", /象/]],
  [["ご飯", /米饭/], ["肉", /肉/], ["卵", /蛋/], ["水", /水/], ["塩", /盐/], ["パン", /面包/], ["焼き鳥", /鸡肉串/], ["昼ご飯", /午饭/], ["餃子", /饺子/], ["お汁粉", /红豆汤/], ["焼酎", /烧酒/]],
  [["雨", /雨/], ["雪", /雪/], ["風", /风/], ["雷", /雷/], ["晴れ", /晴天/], ["曇り", /阴天/]],
  [["本", /书/], ["靴", /鞋/], ["傘", /伞/], ["車", /汽车/], ["時計", /钟|表/], ["鍵", /钥匙/], ["椅子", /椅/], ["窓", /窗户/], ["天井", /天花板/], ["看板", /招牌/], ["眼鏡", /眼镜/], ["貯金箱", /储蓄罐|存钱罐/]],
  [["手", /手/], ["足", /脚|足/], ["耳", /耳/], ["目", /眼/], ["口", /嘴|口/], ["鼻", /鼻/]],
  [["赤い", /红/], ["青い", /蓝/], ["白い", /白/], ["黒い", /黑/], ["黄色い", /黄/], ["緑", /绿/]],
  [["秋", /秋天/], ["冬休み", /寒假/], ["昨日", /昨天/], ["午前", /上午|午前/], ["夕方", /傍晚/], ["毎晩", /每晚/], ["今年の夏", /今年夏天/]],
  [["地下鉄", /地铁/], ["新幹線", /新干线/], ["航空便", /空邮|航空邮件/], ["宅配便", /快递|宅配/]],
  [["歌舞伎", /歌舞伎/], ["京劇", /京剧/], ["獅子舞", /舞狮/], ["寄木細工", /拼花工艺/], ["写真展", /摄影展/]],
  [["習慣", /习惯|惯例/], ["恋愛", /恋爱|爱情/], ["運転", /驾驶|操作/], ["警備", /警卫|安保/], ["連絡", /联络|消息/], ["お辞儀", /鞠躬/]],
  [["辛い", /辣/], ["狭い", /狭小|狭窄/], ["忙しい", /忙/], ["厳重", /严密|严格/], ["派手", /花哨|醒目/], ["嫌い", /讨厌|不喜欢/]],
];

export interface ShapeGroup {
  chars: string[];
  note: string;
}

export const SHAPE_GROUPS: ShapeGroup[] = [
  { chars: ["日", "目", "白", "自"], note: "看清内部横画和顶部形状。" },
  { chars: ["人", "入", "八"], note: "比较两笔的交会位置和张开方向。" },
  { chars: ["土", "士"], note: "比较上下横画的长短。" },
  { chars: ["未", "末"], note: "比较上面两横的长短和位置。" },
  { chars: ["木", "本", "休", "体"], note: "看清是否带单人旁，以及横画的位置。" },
  { chars: ["大", "太", "犬"], note: "留意点画及其位置。" },
  { chars: ["石", "右"], note: "比较上方横撇的形状。" },
  { chars: ["晴", "清", "情", "精"], note: "先看左边偏旁，再看右侧。" },
  { chars: ["持", "待", "時", "寺"], note: "比较扌、彳、日等左侧部件。" },
  { chars: ["買", "売"], note: "看清上部结构与下部笔画。" },
  { chars: ["問", "間", "聞"], note: "外侧都是門，重点看里面的口、日、耳。" },
  { chars: ["緑", "縁"], note: "同为糸旁，比较右半部分。" },
  { chars: ["紙", "氏"], note: "看清左侧有没有糸旁。" },
  { chars: ["鳥", "島"], note: "比较下部的点画与山。" },
  { chars: ["牛", "午"], note: "看清短撇和竖画的位置。" },
  { chars: ["千", "干"], note: "看第一笔是撇还是横。" },
  { chars: ["己", "已", "巳"], note: "看开口位置和封口程度。" },
];

const matchesRule = (word: KanjiWord, [expression, test]: MeaningRule) =>
  word.expression === expression && test.test(word.chinese || "");

function meaningGroupFor(word: KanjiWord): number {
  return MEANING_GROUPS.findIndex((group) => group.some((rule) => matchesRule(word, rule)));
}

function meaningConcept(word: KanjiWord): string {
  return MEANING_GROUPS.flat().find((rule) => matchesRule(word, rule))?.[2] || word.expression;
}

const shapeSignature = (word: KanjiWord, group: ShapeGroup) =>
  group.chars.filter((c) => word.expression.includes(c)).join("");

const sameMeaning = (a: KanjiWord, b: KanjiWord) => normalizeMeaning(wordMeaning(a)) === normalizeMeaning(wordMeaning(b));

/** shapeSet：'all' 或形近字组序号。 */
export function shapeForWord(word: KanjiWord, pool: KanjiWord[], shapeSet: string): ShapeGroup | undefined {
  return SHAPE_GROUPS.filter((_, i) => shapeSet === "all" || String(i) === shapeSet).find((group) => {
    const signature = shapeSignature(word, group);
    return (
      signature &&
      pool.some((other) => {
        const otherSig = shapeSignature(other, group);
        return other.expression !== word.expression && otherSig && otherSig !== signature && !sameMeaning(other, word);
      })
    );
  });
}

function differentSound(index: KanjiIndex, a: KanjiWord, b: KanjiWord): boolean {
  const keys = soundKeys(index, b);
  return !soundKeys(index, a).some((key) => keys.includes(key));
}

export function candidatesFor(
  index: KanjiIndex,
  word: KanjiWord,
  pool: KanjiWord[],
  mode: KanjiMode,
  shapeSet: string,
): KanjiWord[] {
  if (mode === "listen") {
    return pool.filter((o) => hasAudio(index, o) && o.expression !== word.expression && differentSound(index, o, word));
  }
  if (mode === "meaning") {
    const group = meaningGroupFor(word);
    if (group < 0) return [];
    return pool.filter(
      (o) =>
        o.expression !== word.expression &&
        meaningGroupFor(o) === group &&
        meaningConcept(o) !== meaningConcept(word) &&
        !sameMeaning(o, word),
    );
  }
  if (mode === "shape") {
    const group = shapeForWord(word, pool, shapeSet);
    if (!group) return [];
    const signature = shapeSignature(word, group);
    return pool.filter((o) => {
      const sig = shapeSignature(o, group);
      return o.expression !== word.expression && sig && sig !== signature && !sameMeaning(o, word);
    });
  }
  return [];
}

export function optionsFor(
  index: KanjiIndex,
  word: KanjiWord,
  pool: KanjiWord[],
  mode: KanjiMode,
  shapeSet: string,
): KanjiWord[] {
  const result = [word];
  const readings = new Set(soundKeys(index, word));
  const expressions = new Set([word.expression]);
  const meanings = new Set([normalizeMeaning(wordMeaning(word))]);
  const concepts = new Set([meaningConcept(word)]);
  const group = mode === "shape" ? shapeForWord(word, pool, shapeSet) : undefined;
  const shapes = new Set(group ? [shapeSignature(word, group)] : []);
  for (const other of shuffle(candidatesFor(index, word, pool, mode, shapeSet))) {
    const meaning = normalizeMeaning(wordMeaning(other));
    if (
      expressions.has(other.expression) ||
      (mode === "listen" && soundKeys(index, other).some((key) => readings.has(key))) ||
      (mode === "meaning" && (meanings.has(meaning) || concepts.has(meaningConcept(other)))) ||
      (group && shapes.has(shapeSignature(other, group)))
    ) {
      continue;
    }
    result.push(other);
    soundKeys(index, other).forEach((key) => readings.add(key));
    expressions.add(other.expression);
    meanings.add(meaning);
    concepts.add(meaningConcept(other));
    if (group) shapes.add(shapeSignature(other, group));
    if (result.length === 4) break;
  }
  return shuffle(result);
}

export interface KanjiScope {
  book: string;
  lesson: string;
  character: string | null;
}

export function wordsInScope(index: KanjiIndex, scope: KanjiScope): KanjiWord[] {
  const all = scope.book === "all" && scope.lesson === "all";
  const allowed = index.data.characters.filter(
    (c) =>
      c.kind !== "chinese-quote" &&
      (!scope.character || c.character === scope.character) &&
      (all || scopeMatches(c.courses, scope.book, scope.lesson)),
  );
  const related = new Set(allowed.flatMap((c) => [c.primaryWordId, ...(c.wordIds || [])].filter(Boolean) as string[]));
  return index.usableWords.filter(
    (word) => related.has(word.id) && (word.origin === "dictionary" || all || scopeMatches(word.courses, scope.book, scope.lesson)),
  );
}

/** 按练习方式筛出可出题的词（听辨需要至少一个读音不同且有音频的干扰项）。 */
export function questionPool(
  index: KanjiIndex,
  optionPool: KanjiWord[],
  mode: KanjiMode,
  shapeSet: string,
  isDue: (id: string) => boolean,
  reviewOnly: boolean,
): KanjiWord[] {
  let pool = optionPool.filter((word) => !reviewOnly || isDue(word.id));
  if (mode === "listen") {
    pool = pool.filter(
      (word) =>
        hasAudio(index, word) &&
        optionPool.some((o) => hasAudio(index, o) && o.expression !== word.expression && differentSound(index, o, word)),
    );
  }
  if (mode === "meaning") pool = pool.filter((word) => candidatesFor(index, word, optionPool, mode, shapeSet).length);
  if (mode === "shape") pool = pool.filter((word) => Boolean(shapeForWord(word, optionPool, shapeSet)));
  return pool;
}
