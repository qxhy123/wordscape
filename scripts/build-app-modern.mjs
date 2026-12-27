// 编译 modern/b{1..4}/L*.json →
//   公开索引：app/public/data/modern-index.json（不含教材原文，仅元信息）
//   私有全文：app/public/data/private/modern/b{1..4}/L*.json（含原表达对照，经 sync-r2.sh 上传 R2）
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const srcRoot = path.join(root, "modern");
const pubIndexPath = path.join(root, "app/public/data/modern-index.json");
const privRoot = path.join(root, "app/public/data/private/modern");

if (!existsSync(srcRoot)) {
  console.log("modern/ directory not found; writing empty index.");
  mkdirSync(path.dirname(pubIndexPath), { recursive: true });
  writeFileSync(pubIndexPath, "{}\n");
  process.exit(0);
}

rmSync(privRoot, { recursive: true, force: true });
mkdirSync(privRoot, { recursive: true });

const index = {};
let count = 0;
const errors = [];

const booksMeta = JSON.parse(readFileSync(path.join(root, "app/public/data/books.json"), "utf8"));
const unitKeyByBookLesson = new Map();
for (const u of booksMeta.units || []) {
  if (u.book >= 1 && u.book <= 4 && u.lessonId) {
    unitKeyByBookLesson.set(`${u.book}:${u.lessonId}`, u.id);
  }
}

for (const book of [1, 2, 3, 4]) {
  const bdir = path.join(srcRoot, `b${book}`);
  if (!existsSync(bdir)) continue;
  const files = readdirSync(bdir)
    .filter((f) => /^L\d+\.json$/.test(f))
    .sort();
  for (const file of files) {
    const full = path.join(bdir, file);
    let data;
    try {
      data = JSON.parse(readFileSync(full, "utf8"));
    } catch (err) {
      errors.push(`${path.relative(root, full)}: invalid JSON (${err.message})`);
      continue;
    }
    const id = data.id;
    if (data.book !== book || !/^L\d{2,3}$/.test(id)) {
      errors.push(`${path.relative(root, full)}: invalid book/id`);
      continue;
    }
    if (!["T1", "T2"].includes(data.tier)) {
      errors.push(`${path.relative(root, full)}: tier must be T1 or T2`);
      continue;
    }
    if (!data.summary || !Array.isArray(data.paragraphs) || !data.paragraphs.length) {
      errors.push(`${path.relative(root, full)}: missing summary or paragraphs`);
      continue;
    }
    if (!Array.isArray(data.changes) || !data.changes.length) {
      errors.push(`${path.relative(root, full)}: missing changes`);
      continue;
    }
    const lessonKey = unitKeyByBookLesson.get(`${book}:${id}`);
    if (!lessonKey) {
      errors.push(`${path.relative(root, full)}: no matching unit in app/public/data/books.json for book ${book} ${id}`);
      continue;
    }
    const outDir = path.join(privRoot, `b${book}`);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(path.join(outDir, file), JSON.stringify(data, null, 2) + "\n");

    index[lessonKey] = {
      book,
      lessonId: id,
      tier: data.tier,
      modernTitle: data.modernTitle || data.title || "",
      changeCount: data.changes.length,
      focus: Array.isArray(data.focus) ? data.focus : [],
    };
    count += 1;
  }
}

if (errors.length) {
  console.error("Errors found in modern/:\n" + errors.join("\n"));
  process.exit(1);
}

mkdirSync(path.dirname(pubIndexPath), { recursive: true });
writeFileSync(pubIndexPath, JSON.stringify(index, null, 2) + "\n");
console.log(JSON.stringify({ built: count, index: path.relative(root, pubIndexPath) }));
