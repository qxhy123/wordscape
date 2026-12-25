import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { SynGroup } from "../atlas/types";
import { loadPublic } from "../course/data";

const EMPTY: never[] = [];

/** 256 个散列分片，体积均匀；算法须与生成数据的脚本一致。 */
function shardOf(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) & 255;
  return h.toString(16).padStart(2, "0");
}

interface ShardStore<T> {
  cache: Map<string, T[]>;
  pending: Map<string, Promise<T[]>>;
  subscribe: (fn: () => void) => () => void;
  load: (shard: string) => Promise<T[]>;
  snapshot: (shard: string) => T[];
}

const stores = new Map<string, unknown>();

/** 每个数据目录（英语 syn / 日语 jsyn）各一套缓存、去重与订阅。 */
function storeOf<T>(dir: string): ShardStore<T> {
  const found = stores.get(dir) as ShardStore<T> | undefined;
  if (found) return found;
  const cache = new Map<string, T[]>();
  const pending = new Map<string, Promise<T[]>>();
  const listeners = new Set<() => void>();
  const store: ShardStore<T> = {
    cache,
    pending,
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    load(shard) {
      const cached = cache.get(shard);
      if (cached) return Promise.resolve(cached);
      let p = pending.get(shard);
      if (!p) {
        p = loadPublic<T[]>(`${dir}/${shard}`)
          .then((rows) => {
            cache.set(shard, rows);
            pending.delete(shard);
            listeners.forEach((fn) => fn());
            return rows;
          })
          .catch((err) => {
            pending.delete(shard); // allow a later mount to retry
            throw err;
          });
        pending.set(shard, p);
      }
      return p;
    },
    snapshot(shard) {
      return cache.get(shard) ?? (EMPTY as unknown as T[]);
    },
  };
  stores.set(dir, store);
  return store;
}

/** 读取指定目录下某个词条所在的分片；数据未到或失败时为空数组。 */
export function useShardGroups<T>(dir: string, id: string | null | undefined): T[] {
  const shard = id ? shardOf(id) : "";
  const store = storeOf<T>(dir);
  useEffect(() => {
    if (shard) void store.load(shard).catch(() => {});
  }, [store, shard]);
  return useSyncExternalStore(store.subscribe, () => store.snapshot(shard));
}

/** 该词条所在的近义辨析组；数据未到或失败时为空数组。 */
export function useSynGroups(id: string | null | undefined): SynGroup[] {
  const groups = useShardGroups<SynGroup>("syn", id);
  return useMemo(() => {
    if (!id) return EMPTY;
    const rows = groups
      .filter((g) => (g.only ? g.only.includes(id) : g.items.some((it) => it.id === id)))
      .map((group, order) => ({
        group,
        order,
        s: group.items.find((it) => it.id === id)?.s ?? Number.MAX_SAFE_INTEGER,
      }));
    return rows
      .sort((a, b) => a.s - b.s || a.order - b.order)
      .map((row) => row.group);
  }, [groups, id]);
}

/** 速查卡只放一组：有上下文义项时取含该义项的组，无上下文时取第一组。 */
export function pickQuickGroup(
  groups: SynGroup[],
  id: string,
  sense?: number,
): SynGroup | null {
  if (!groups.length) return null;
  if (sense !== undefined) {
    return (
      groups.find((g) => g.items.some((it) => it.id === id && it.s === sense)) ??
      null
    );
  }
  return groups[0];
}
