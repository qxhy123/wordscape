// 语法主类归并映射的公共骨架：把细粒度原始标签聚合到「6 大支柱 · N 个标准专题」。
// 英语（taxonomyEn）与日语（taxonomyJa）各自提供支柱表与兜底专题。

export interface TopicDef {
  id: string;
  label: string;
  match: RegExp;
}
export interface Pillar {
  id: string;
  title: string;
  topics: TopicDef[];
}
export interface Topic extends TopicDef {
  pillarId: string;
  pillarTitle: string;
}
export interface Taxonomy {
  PILLARS: Pillar[];
  TOPICS: Topic[];
  byId(id: string): Topic | null;
  /** 单个原始标签 → 1~2 个标准专题 id（复合标签如「现在完成时被动」可同时命中两个专题）。 */
  classifyTag(rawTag: string): string[];
  topicsForTags(rawTags: string[]): string[];
}

export function createTaxonomy(pillars: Pillar[], fallback: string, matchFirst?: (t: Topic) => boolean): Taxonomy {
  const TOPICS: Topic[] = pillars.flatMap((p) => p.topics.map((t) => ({ ...t, pillarId: p.id, pillarTitle: p.title })));
  const byIdMap = new Map(TOPICS.map((t) => [t.id, t]));
  // 日语：先匹配非助词专题，助词专题（单字假名正则极易泛匹配）放最后。
  const order = matchFirst ? [...TOPICS.filter(matchFirst), ...TOPICS.filter((t) => !matchFirst(t))] : TOPICS;
  const cache = new Map<string, string[]>();
  function classifyTag(rawTag: string) {
    const key = String(rawTag || "").trim();
    if (!key) return [];
    const hit = cache.get(key);
    if (hit) return hit;
    const hits: string[] = [];
    for (const t of order) if (t.match.test(key)) hits.push(t.id);
    const result = hits.length ? hits.slice(0, 2) : [fallback];
    cache.set(key, result);
    return result;
  }
  return {
    PILLARS: pillars,
    TOPICS,
    byId: (id) => byIdMap.get(id) ?? null,
    classifyTag,
    topicsForTags(rawTags) {
      const set = new Set<string>();
      for (const tag of rawTags || []) for (const id of classifyTag(tag)) set.add(id);
      return [...set];
    },
  };
}
