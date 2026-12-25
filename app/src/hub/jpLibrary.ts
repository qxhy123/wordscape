// 标准日本语六册学习库元数据；jpLibrary.json 由 japanese/update-catalog.mjs 生成。
import data from "./jpLibrary.json";
export interface JpLibraryBook {
  id: string;
  title: string;
  level: string;
  description: string;
  totalUnits: number;
  lessonCount: number;
  authoredUnits: number;
  sentenceCount: number;
}

export const JP_LIBRARY: JpLibraryBook[] = data;


export const JP_LIBRARY_SUMMARY = `${JP_LIBRARY.length} 册 · ${JP_LIBRARY.reduce((n, b) => n + b.authoredUnits, 0)}/${JP_LIBRARY.reduce((n, b) => n + b.totalUnits, 0)} 个学习单元完成 · ${JP_LIBRARY.reduce((n, b) => n + b.sentenceCount, 0)} 处逐句讲解`;
