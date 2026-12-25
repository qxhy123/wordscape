// 书房分词：把日文段落切成词，能匹配词库（词形/读音/其他写法，≥2 字）的词链接到词卡。
import type { VocabWord } from "./types";

export interface Token {
  text: string;
  word?: VocabWord;
}

export function buildSurfaceIndex(words: VocabWord[]): Map<string, VocabWord> {
  const surfaces = new Map<string, VocabWord>();
  for (const word of words) {
    for (const form of [word.word, word.reading, ...(word.forms || [])]) {
      if (form && Array.from(form).length >= 2 && !surfaces.has(form)) surfaces.set(form, word);
    }
  }
  return surfaces;
}

const segmenter =
  typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter("ja", { granularity: "word" }) : null;

export function tokenize(text: string, surfaces: Map<string, VocabWord>): Token[] {
  if (!text) return [];
  if (segmenter) {
    return Array.from(segmenter.segment(text), (item) => ({ text: item.segment, word: surfaces.get(item.segment) }));
  }
  const characters = Array.from(text);
  const tokens: Token[] = [];
  for (let index = 0; index < characters.length; ) {
    let matched = "";
    for (let length = Math.min(8, characters.length - index); length >= 2; length -= 1) {
      const candidate = characters.slice(index, index + length).join("");
      if (surfaces.has(candidate)) {
        matched = candidate;
        break;
      }
    }
    if (matched) {
      tokens.push({ text: matched, word: surfaces.get(matched) });
      index += Array.from(matched).length;
    } else {
      tokens.push({ text: characters[index] });
      index += 1;
    }
  }
  return tokens;
}
