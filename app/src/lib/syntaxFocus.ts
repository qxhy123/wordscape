// 句法图例的多选：选中的成分保留着色、其余淡化；空选择表示全部着色。
export const ALL_ROLES: readonly never[] = [];

/** 切换一个成分；选满全部成分等同于不筛选，回到空选择。 */
export function toggleRole<T>(selected: readonly T[], role: T, total: number): readonly T[] {
  const next = selected.includes(role) ? selected.filter((r) => r !== role) : [...selected, role];
  return next.length === total ? ALL_ROLES : next;
}
