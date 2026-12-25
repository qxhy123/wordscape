import type { Atlas, WordRef } from "../atlas/types";
import { BASE_FORM } from "./text";

function stripDoubleFinal(stem: string): string | null {
  if (stem.length < 3) return null;
  const last = stem[stem.length - 1];
  const prev = stem[stem.length - 2];
  if (last === prev && /[bcdfghjklmnpqrstvwxyz]/.test(last)) {
    return stem.slice(0, -1);
  }
  return null;
}

/**
 * Look up an English surface token in `atlas.byWord`, trying exact lowercase,
 * irregular base forms, and common English inflection stems.
 */
export function lookupWordInAtlas(
  atlas: Pick<Atlas, "byWord">,
  token: string,
  excludeId?: string,
): WordRef | null {
  const lower = token.trim().toLowerCase();
  if (!lower) return null;

  const tryHit = (candidate: string | undefined | null): WordRef | null => {
    if (!candidate) return null;
    const hit = atlas.byWord.get(candidate);
    if (!hit || hit.id === excludeId) return null;
    return hit;
  };

  // 1. Exact lowercase
  const exact = tryHit(lower);
  if (exact) return exact;

  // 2. Irregular base form ("taught" -> "teach", "children" -> "child")
  const irregular = tryHit(BASE_FORM.get(lower));
  if (irregular) return irregular;

  if (lower.length < 3) return null;

  // 3. Inflection stem fallbacks: -ies->y, -ied->y, -ing, -ed/-d, -es, -s
  const candidates: string[] = [];
  if (lower.length >= 4 && lower.endsWith("ies")) {
    candidates.push(`${lower.slice(0, -3)}y`);
  }
  if (lower.length >= 4 && lower.endsWith("ied")) {
    candidates.push(`${lower.slice(0, -3)}y`);
  }
  if (lower.length >= 5 && lower.endsWith("ing")) {
    const stem = lower.slice(0, -3);
    candidates.push(stem, `${stem}e`);
    const undoubled = stripDoubleFinal(stem);
    if (undoubled) candidates.push(undoubled);
  }
  if (lower.length >= 4 && lower.endsWith("ed")) {
    const stemD = lower.slice(0, -1); // e.g. lived -> live
    const stemEd = lower.slice(0, -2); // e.g. played -> play
    candidates.push(stemD, stemEd);
    const undoubled = stripDoubleFinal(stemEd);
    if (undoubled) candidates.push(undoubled);
  } else if (lower.length >= 4 && lower.endsWith("d")) {
    candidates.push(lower.slice(0, -1));
  }
  if (lower.length >= 4 && lower.endsWith("es")) {
    candidates.push(lower.slice(0, -1), lower.slice(0, -2));
  } else if (lower.endsWith("s") && !lower.endsWith("ss")) {
    candidates.push(lower.slice(0, -1));
  }

  for (const c of candidates) {
    const hit = tryHit(c);
    if (hit) return hit;
  }
  return null;
}

export interface WordToken {
  /** Character offset of the token inside the text passed to `wordTokens`. */
  start: number;
  text: string;
  ref: WordRef;
}

/**
 * Every clickable word in an English text, in order. A hyphenated compound is one
 * token when the atlas has it, otherwise each part that the atlas knows.
 * The lesson sense tags (data/senses/b<n>.json) are keyed by these offsets.
 */
export function wordTokens(text: string, atlas: Pick<Atlas, "byWord">, excludeId?: string): WordToken[] {
  const out: WordToken[] = [];
  for (const m of text.matchAll(/[A-Za-z]+(?:-[A-Za-z]+)*/g)) {
    const part = m[0];
    const at = m.index;
    const whole = lookupWordInAtlas(atlas, part, excludeId);
    if (whole) {
      out.push({ start: at, text: part, ref: whole });
      continue;
    }
    if (!part.includes("-")) continue;
    let offset = at;
    for (const sub of part.split("-")) {
      const hit = sub && lookupWordInAtlas(atlas, sub, excludeId);
      if (hit) out.push({ start: offset, text: sub, ref: hit });
      offset += sub.length + 1;
    }
  }
  return out;
}
