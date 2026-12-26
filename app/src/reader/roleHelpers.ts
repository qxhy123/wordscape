// 英文句法着色：在原句中定位主干成分/修饰层的短语区间（由原 assets/app.js 移植）。
export interface Range {
  start: number;
  end: number;
}
export interface MatchOpts {
  minCursor?: number;
  maxEnd?: number;
  preferNear?: number;
  preferSide?: "left" | "right" | "any";
  forbidFarAfter?: number;
  strictBounded?: boolean;
  preferNearSpan?: Range | null;
}

export const normMatchStr = (s: unknown) =>
  String(s || "")
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .toLowerCase();

const isWordChar = (ch: string | undefined) => Boolean(ch && /[a-z0-9]/i.test(ch));

const NEG_CONTRACTIONS: [RegExp, string][] = [
  [/\bcannot\b|\bcan not\b/g, "can't"],
  [/\bwill not\b/g, "won't"],
  [/\bshall not\b/g, "shan't"],
  [/\bdo not\b/g, "don't"],
  [/\bdoes not\b/g, "doesn't"],
  [/\bdid not\b/g, "didn't"],
  [/\bis not\b/g, "isn't"],
  [/\bare not\b/g, "aren't"],
  [/\bwas not\b/g, "wasn't"],
  [/\bwere not\b/g, "weren't"],
  [/\bhave not\b/g, "haven't"],
  [/\bhas not\b/g, "hasn't"],
  [/\bhad not\b/g, "hadn't"],
  [/\bwould not\b/g, "wouldn't"],
  [/\bcould not\b/g, "couldn't"],
  [/\bshould not\b/g, "shouldn't"],
  [/\bmust not\b/g, "mustn't"],
  [/\bneed not\b/g, "needn't"],
  [/\bmight not\b/g, "mightn't"],
  [/\bought not\b/g, "oughtn't"],
];

export const CLITIC_MAP: Record<string, string[]> = {
  am: ["'m"],
  is: ["'s"],
  are: ["'re"],
  has: ["'s"],
  have: ["'ve"],
  will: ["'ll"],
  shall: ["'ll"],
  would: ["'d"],
  had: ["'d"],
  not: ["n't"],
  us: ["'s"],
};

const SHARED_AUX_RE =
  /^(?:(?:may|might|must|can|could|will|would|shall|should|do|does|did|have|has|had|is|are|was|were|be|been)\s+)+/;

export function stripNestedChineseParens(str: unknown): string {
  let out = String(str || "");
  let prev = "";
  while (out !== prev) {
    prev = out;
    out = out.replace(/（[^（）]*）/g, "");
    out = out.replace(/\([^()]*[\u4e00-\u9fff][^()]*\)/g, "");
  }
  return out;
}

export function findWordMatch(hay: string, needle: string, from = 0, allowLeadingAttach = false): number {
  if (!needle) return -1;
  const needLeft = !allowLeadingAttach && isWordChar(needle[0]);
  const needRight = isWordChar(needle[needle.length - 1]);
  let pos = from;
  while (pos <= hay.length - needle.length) {
    const idx = hay.indexOf(needle, pos);
    if (idx < 0) return -1;
    const leftOk = !needLeft || !isWordChar(hay[idx - 1]);
    const rightOk = !needRight || !isWordChar(hay[idx + needle.length]);
    if (leftOk && rightOk) return idx;
    pos = idx + 1;
  }
  return -1;
}

export function findAllWordMatches(hay: string, needle: string, allowLeadingAttach = false): number[] {
  if (!needle) return [];
  const needLeft = !allowLeadingAttach && isWordChar(needle[0]);
  const needRight = isWordChar(needle[needle.length - 1]);
  const hits: number[] = [];
  let pos = 0;
  while (pos <= hay.length - needle.length) {
    const idx = hay.indexOf(needle, pos);
    if (idx < 0) break;
    const leftOk = !needLeft || !isWordChar(hay[idx - 1]);
    const rightOk = !needRight || !isWordChar(hay[idx + needle.length]);
    if (leftOk && rightOk) hits.push(idx);
    pos = idx + 1;
  }
  return hits;
}

export function pickBestRange(ranges: Range[], opts: MatchOpts = {}): Range | null {
  if (!ranges.length) return null;
  const {
    minCursor = 0,
    maxEnd = Infinity,
    preferNear = -1,
    preferSide = "any",
    forbidFarAfter = -1,
    strictBounded = false,
    preferNearSpan = null,
  } = opts;
  let pool = ranges.filter((r) => r.start >= minCursor && r.end <= maxEnd);
  if (forbidFarAfter >= 0) {
    const safeBounded = pool.filter((r) => r.start <= forbidFarAfter);
    if (safeBounded.length) pool = safeBounded;
    else if (!strictBounded) {
      const safeAll = ranges.filter((r) => r.start <= forbidFarAfter);
      if (safeAll.length) pool = safeAll;
      else return null;
    } else return null;
  }
  if (!pool.length) {
    if (strictBounded) return null;
    pool = ranges;
  }
  if (preferNearSpan) {
    let best = pool[0];
    let bestScore = Infinity;
    for (const r of pool) {
      const distLeft = r.end <= preferNearSpan.start + 2 ? preferNearSpan.start - r.end : Infinity;
      const distRight = r.start >= preferNearSpan.end - 2 ? r.start - preferNearSpan.end : Infinity;
      const dist = Math.min(distLeft, distRight, Math.abs(r.start - preferNearSpan.start));
      if (dist < bestScore) {
        bestScore = dist;
        best = r;
      }
    }
    return best;
  }
  if (preferNear >= 0) {
    let best = pool[0];
    let bestScore = Infinity;
    for (const r of pool) {
      let dist: number;
      if (preferSide === "left") {
        dist = r.end <= preferNear + 2 ? preferNear - r.end : (r.start - preferNear) * 3 + 40;
      } else if (preferSide === "right") {
        dist = r.start >= preferNear - 2 ? r.start - preferNear : (preferNear - r.end) * 3 + 40;
      } else {
        dist = Math.abs(r.start - preferNear);
      }
      if (dist < bestScore) {
        bestScore = dist;
        best = r;
      }
    }
    return best;
  }
  return pool[0];
}

function matchTokenSequence(
  hay: string,
  tokens: string[],
  rawOpts: MatchOpts = {},
  maxGap = 28,
): Range[] | null {
  const tokenVariants = (tok: string) => {
    const list = [{ text: tok, attach: false }];
    const clitics = CLITIC_MAP[tok];
    if (clitics && tok !== "us") for (const cl of clitics) list.push({ text: cl, attach: true });
    return list;
  };
  const candidates: Range[][] = [];
  for (const fv of tokenVariants(tokens[0])) {
    let pos = 0;
    while (pos < hay.length) {
      const i0 = findWordMatch(hay, fv.text, pos, fv.attach);
      if (i0 < 0) break;
      const matched: Range[] = [{ start: i0, end: i0 + fv.text.length }];
      let cur = i0 + fv.text.length;
      let ok = true;
      for (let t = 1; t < tokens.length; t++) {
        let best: Range | null = null;
        for (const v of tokenVariants(tokens[t])) {
          const it = findWordMatch(hay, v.text, cur, v.attach);
          if (it >= 0 && it - cur <= maxGap) {
            const gap = hay.slice(cur, it);
            if (!/[.!?]/.test(gap) && (!best || it < best.start)) best = { start: it, end: it + v.text.length };
          }
        }
        if (!best) {
          ok = false;
          break;
        }
        matched.push(best);
        cur = best.end;
      }
      if (ok) {
        const merged: Range[] = [];
        for (const r of matched) {
          const prev = merged[merged.length - 1];
          if (prev && r.start <= prev.end + 1 && /^\s*$/.test(hay.slice(prev.end, r.start))) prev.end = r.end;
          else merged.push({ ...r });
        }
        candidates.push(merged);
      }
      pos = i0 + 1;
    }
  }
  if (!candidates.length) return null;
  const { minCursor = 0, maxEnd = Infinity, preferNear = -1, preferSide = "any", forbidFarAfter = -1, strictBounded = false } = rawOpts;
  let pool = candidates.filter((c) => c[0].start >= minCursor && c[c.length - 1].end <= maxEnd);
  if (forbidFarAfter >= 0) {
    const safeBounded = pool.filter((c) => c[0].start <= forbidFarAfter);
    if (safeBounded.length) pool = safeBounded;
    else if (!strictBounded) {
      const safeAll = candidates.filter((c) => c[0].start <= forbidFarAfter);
      if (safeAll.length) pool = safeAll;
      else return null;
    } else return null;
  }
  if (!pool.length) {
    if (strictBounded) return null;
    pool = candidates;
  }
  if (preferNear >= 0) {
    let best = pool[0];
    let bestScore = Infinity;
    for (const c of pool) {
      const s = c[0].start;
      const e = c[c.length - 1].end;
      const spanPenalty = (e - s) * 0.15;
      let dist: number;
      if (preferSide === "left") dist = e <= preferNear + 2 ? preferNear - e : (s - preferNear) * 3 + 40;
      else if (preferSide === "right") dist = s >= preferNear - 2 ? s - preferNear : (preferNear - e) * 3 + 40;
      else dist = Math.abs(s - preferNear);
      const score = dist + spanPenalty;
      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return best;
  }
  return pool.sort((a, b) => {
    const da = a[a.length - 1].end - a[0].start - (b[b.length - 1].end - b[0].start);
    return Math.abs(da) > 8 ? da : a[0].start - b[0].start;
  })[0];
}

function matchSinglePart(hay: string, rawPart: string, opts: MatchOpts, role = ""): Range[] {
  const part = normMatchStr(rawPart).trim();
  if (!part) return [];
  const unquoted = part.replace(/^["',;:]+|["',;:]+$/g, "").trim();
  const base = unquoted || part;
  let contracted = base;
  for (const [re, rep] of NEG_CONTRACTIONS) contracted = contracted.replace(re, rep);
  const baseTokens = base.split(/\s+/).filter(Boolean);
  const contractedTokens = contracted.split(/\s+/).filter(Boolean);
  const directCandidates: Range[] = [];
  for (const i of findAllWordMatches(hay, part)) directCandidates.push({ start: i, end: i + part.length });
  if (unquoted && unquoted !== part) {
    for (const i of findAllWordMatches(hay, unquoted)) directCandidates.push({ start: i, end: i + unquoted.length });
  }
  if (contracted !== base) {
    for (const i of findAllWordMatches(hay, contracted)) directCandidates.push({ start: i, end: i + contracted.length });
  }
  if (baseTokens.length === 1 && CLITIC_MAP[baseTokens[0]]) {
    for (const cl of CLITIC_MAP[baseTokens[0]]) {
      if (baseTokens[0] === "us") {
        for (const li of findAllWordMatches(hay, "let's")) directCandidates.push({ start: li + 3, end: li + 5 });
      } else {
        for (const ci of findAllWordMatches(hay, cl, true)) directCandidates.push({ start: ci, end: ci + cl.length });
      }
    }
  }
  if (directCandidates.length) {
    const best = pickBestRange(directCandidates, opts);
    if (best) return [best];
    if (opts.strictBounded) return [];
  }
  if (baseTokens.length === 1) return [];
  const maxGap = role === "predicate" ? 42 : 24;
  if (role === "predicate" || contractedTokens.length <= 5) {
    const r1 = contractedTokens.length >= 2 ? matchTokenSequence(hay, contractedTokens, opts, maxGap) : null;
    if (r1) return r1;
    if (contracted !== base && baseTokens.length >= 2) {
      const r2 = matchTokenSequence(hay, baseTokens, opts, maxGap);
      if (r2) return r2;
    }
  }
  if (baseTokens.length >= 3) {
    const rLong = matchTokenSequence(hay, baseTokens, opts, 24);
    if (rLong) return rLong;
    if (contracted !== base) {
      const rLongC = matchTokenSequence(hay, contractedTokens, opts, 24);
      if (rLongC) return rLongC;
    }
  }
  if (role === "predicate") {
    const mainVerb = base.replace(SHARED_AUX_RE, "").trim();
    if (mainVerb && mainVerb !== base) {
      const mv = matchSinglePart(hay, mainVerb, opts, "");
      if (mv.length) return mv;
    }
  }
  if (baseTokens.length >= 2 && /^(what|who|whom|whose|which|where|when|why|how)$/.test(baseTokens[baseTokens.length - 1])) {
    const wh = baseTokens[baseTokens.length - 1];
    const rest = baseTokens.slice(0, -1).join(" ");
    const rRest = matchSinglePart(hay, rest, opts, role);
    const rWh = matchSinglePart(hay, wh, { ...opts, minCursor: 0 }, role);
    if (rRest.length || rWh.length) return [...rWh, ...rRest];
  }
  // busy … in killing insects：表语中间插入了较长的状语
  if (role === "complement") return matchTokenSequence(hay, baseTokens, opts, 42) ?? [];
  return [];
}

export function isSharedOrCarryoverHint(raw: string): boolean {
  const s = String(raw || "").trim();
  const parens = s.match(/（[^）]*）/g) || [];
  return parens.some((p) => {
    const inner = p.slice(1, -1);
    return /(?:承前|共享|共用)/.test(inner) && !/[A-Za-z]{2,}/.test(inner);
  });
}

function isOmittedAnnotation(raw: string): boolean {
  const s = String(raw || "").trim();
  if (!s) return true;
  if (/^\[[^\]]+\]$/.test(s)) return true;
  const outside = stripNestedChineseParens(s).replace(/\[[^\]]*\]/g, "").trim();
  if (!outside) return true;
  if (/^(?:隐含|省略|未写出|无主语|前文|后面的?|前面的?|后续|周围|直接引语|引语)/.test(s)) {
    const stripped = outside.replace(/[\u4e00-\u9fff，。；：、（）()]/g, "").trim();
    if (!stripped || /^[A-Za-z0-9'’\-\s]{1,12}$/.test(stripped)) return true;
  }
  const parens = s.match(/（[^）]*）/g) || [];
  if (parens.length) {
    const pureOmit = parens.some((p) =>
      /^(?:省略|未写出|隐含|祈使句省略|隐含主语|省略主语|省略宾语|原话另列|承前省略)$/.test(p.slice(1, -1).trim()),
    );
    if (pureOmit && /^[A-Za-z0-9'’\-\s]+$/.test(outside)) return true;
  }
  return /省略后半/.test(s);
}

export function findPhraseRanges(fullText: string, phrase: unknown, rawOpts: MatchOpts = {}, role = ""): Range[] {
  const raw = String(phrase || "").trim();
  if (!raw || isOmittedAnnotation(raw)) return [];
  const effectiveOpts = isSharedOrCarryoverHint(raw) ? { ...rawOpts, strictBounded: true } : rawOpts;
  const clean = stripNestedChineseParens(raw)
    .replace(/\[[^\]]*\]/g, "")
    .trim();
  if (!clean) return [];
  const hay = normMatchStr(fullText);
  const splitItems = (str: string) =>
    str
      .split(/\s*(?:；|;|\s+\/\s+|／|\s*\+\s*|\s*＋\s*)\s*/)
      .map((p) => p.trim())
      .filter(Boolean);
  const matchOneItem = (item: string, itemOpts: MatchOpts): Range[] => {
    if (/(?:…|\.{3})/.test(item)) {
      const pieces = item
        .split(/\s*(?:…|\.{3})\s*/)
        .map((p) => p.trim())
        .filter(Boolean);
      if (pieces.length >= 2) {
        let cur = itemOpts.minCursor || 0;
        const matchedPieces: Range[][] = [];
        for (const piece of pieces) {
          const m = matchSinglePart(hay, piece, { ...itemOpts, minCursor: cur }, role);
          if (m.length) {
            matchedPieces.push(m);
            cur = m[m.length - 1].end;
          }
        }
        if (matchedPieces.length >= 2) {
          if (role === "predicate") return matchedPieces.flat();
          const firstStart = matchedPieces[0][0].start;
          const lastGroup = matchedPieces[matchedPieces.length - 1];
          const lastEnd = lastGroup[lastGroup.length - 1].end;
          if (lastEnd > firstStart) return [{ start: firstStart, end: lastEnd }];
        }
        if (matchedPieces.length === 1) return matchedPieces[0];
      }
      const only = pieces[0] || "";
      return only ? matchSinglePart(hay, only, itemOpts, role) : [];
    }
    if (/[\u4e00-\u9fff]/.test(item)) {
      const engSegments = item.match(/[A-Za-z0-9][A-Za-z0-9'’\-,.\s]*[A-Za-z0-9'’]|[A-Za-z]/g) || [];
      const res: Range[] = [];
      let cur = itemOpts.minCursor || 0;
      for (const seg of engSegments) {
        const s = seg.trim();
        if (!s) continue;
        const m = matchSinglePart(hay, s, { ...itemOpts, minCursor: cur }, role);
        if (m.length) {
          res.push(...m);
          cur = m[m.length - 1].end;
        }
      }
      return res;
    }
    const m = matchSinglePart(hay, item, itemOpts, role);
    if (m.length) return m;
    if (item.includes("/")) {
      const res: Range[] = [];
      let cur = itemOpts.minCursor || 0;
      for (const sub of item.split(/\s*\/\s*/).filter(Boolean)) {
        const sm = matchSinglePart(hay, sub, { ...itemOpts, minCursor: cur }, role);
        if (sm.length) {
          res.push(...sm);
          cur = sm[sm.length - 1].end;
        }
      }
      return res;
    }
    // “(can) play”：括号里是恢复出来的共享成分，原文没有
    const written = item.replace(/\([^)]*\)/g, " ").replace(/\s{2,}/g, " ").trim();
    return written && written !== item ? matchSinglePart(hay, written, itemOpts, role) : [];
  };
  const runItems = (items: string[]): Range[] => {
    const ranges: Range[] = [];
    let cur = effectiveOpts.minCursor || 0;
    for (const item of items) {
      const m = matchOneItem(item, { ...effectiveOpts, minCursor: cur });
      if (m.length) {
        ranges.push(...m);
        cur = m[m.length - 1].end;
      }
    }
    return ranges;
  };
  let ranges = runItems(splitItems(clean));
  if (!ranges.length && /\([^)]*\)/.test(clean)) {
    const noAsciiParen = clean.replace(/\([^)]*\)/g, "").replace(/\s{2,}/g, " ").trim();
    if (noAsciiParen) ranges = runItems(splitItems(noAsciiParen));
  }
  // 并列项之间夹有括号说明时，整串找不到，逐项定位
  if (!ranges.length && role === "object") {
    const items = clean.split(/,\s*(?:and\s+)?/).filter(Boolean);
    if (items.length >= 3) ranges = runItems(items);
  }
  return ranges;
}
