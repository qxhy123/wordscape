// 公开站点（qxhy123/wordscape · GitHub Pages）与私有资源源（Cloudflare R2）的分界。
//
//   node scripts/public-site.mjs scan               检查公开文件里是否混入教材原文
//   node scripts/public-site.mjs export <dir>       把公开文件同步到 <dir>（公开仓库的工作区），删除多余文件
//   node scripts/public-site.mjs r2-list [--videos] 列出应上传到资源源的文件（相对仓库根，一行一个）
//
// 公开：代码、课程目录（仅课题与统计）、语法分类、词光（CC BY 4.0）、口语剧（CC BY-NC-SA 4.0）、日语词汇插画。
// 私有：新概念 / 标日课文正文、原始转写、引用原文的练习 / 工坊 / 派生索引 / 录音索引、视频时间轴，以及 .gitignore 里的录音与视频。
import {execFileSync} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync} from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

const PRIVATE = [
  /^(?!(japanese\/)?vocab\/)(.*\/)?lessons\/(?!catalog\.js$)/,
  /(^|\/)(workshops|exercises)\//,
  /^modern\//,
  /(^|\/)videos\/(?!index\.js$)/,
  /(^|\/)(natural-)?audio-index\.js$/,
  /^(?!vocab\/|spoken\/)(.*\/)?source\//,
  /^assets\/(nce-search-index|lesson-briefs|pronunciation-coaching|irregular-verbs-index)\.js$/,
  /^japanese\/assets\/(jp-search-index|lesson-briefs)\.js$/,
  /^japanese\/kanji\/data\.js$/,
  /^japanese\/expressions\/data\.js$/,
  /^japanese\/vocab\/data\/(examples|reading)\.js$/,
  /^vocab\/data\/sentences\.js$/
];
const EXCLUDED = [/(^|\/)verification\//, /^tmp\//, /^videos\/kit\//, /\.command$/, /(^|\/)\.DS_Store$/];
// 课程目录要公开才能渲染书架与侧栏；标日初级的课题本身就是课文例句，作为目录保留，不计入原文扫描。
// app/public/data/books.json 是 React 前端的同一份目录（课题、句数、时长、词表）。
const SCAN_EXEMPT = /(^|\/)lessons\/catalog\.js$|^app\/public\/data\/books\.json$/;
const MEDIA_ROOTS = [
  'app/public/data/lessons/', 'app/public/data/private/',
  'sentence-audio/audio/', 'sentence-audio/natural/audio/', 'japanese/sentence-audio/audio/',
  'japanese/kanji/audio/', 'japanese/vocab/audio/', 'japanese/expressions/audio/', 'japanese/kana/audio/',
  // 词光插画（CC BY 4.0，体积大不进仓库）：日语词汇复用其原图、缩略图与主题图。
  'vocab/media/img/', 'vocab/media/thumb/', 'vocab/media/brand/', 'vocab/media/ex/'
];

export const isPrivate = file => PRIVATE.some(rule => rule.test(file));
const isExcluded = file => EXCLUDED.some(rule => rule.test(file));

const git = (...args) => execFileSync('git', args, {cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024}).split('\0').filter(Boolean);
const worktreeFiles = () => git('ls-files', '-z', '--cached', '--others', '--exclude-standard').filter(file => existsSync(path.join(root, file)));
export const publicFiles = () => worktreeFiles().filter(file => !isPrivate(file) && !isExcluded(file));

function r2Files(withVideos) {
  const files = worktreeFiles().filter(file => isPrivate(file) && !isExcluded(file));
  const ignored = git('ls-files', '-z', '--others', '--ignored', '--exclude-standard');
  for (const file of ignored) {
    if (MEDIA_ROOTS.some(prefix => file.startsWith(prefix)) || withVideos && /(^|\/)videos\/[^/]+\.mp4$/.test(file)) files.push(file);
  }
  return files;
}

// 教材句子指纹：英语取 ≥28 字符的原句与译文，日语取 ≥14 字符的原句；按固定长度前缀建表，逐位置查表。
function lessonFingerprints() {
  const load = (file, key) => {
    const context = vm.createContext({window: {}});
    vm.runInContext(readFileSync(path.join(root, file), 'utf8'), context);
    return Object.values(context.window[key] || {});
  };
  const en = new Set();
  const ja = new Set();
  for (const file of worktreeFiles().filter(f => /(^|\/)lessons\/[LR]\d+\.js$/.test(f))) {
    const japanese = file.startsWith('japanese/');
    for (const lesson of load(file, japanese ? 'JP_LESSONS' : 'NCE_LESSONS')) {
      for (const sentence of lesson.paragraphs.flatMap(p => p.sentences)) {
        if (japanese) { if (sentence.japanese?.length >= 14) ja.add(sentence.japanese.slice(0, 14)); continue; }
        for (const text of [sentence.english, sentence.chinese, sentence.meaning]) {
          if (text?.length >= 28) en.add(text.slice(0, 28));
        }
      }
    }
  }
  return {en, ja};
}

export function scan(files = publicFiles()) {
  const {en, ja} = lessonFingerprints();
  const leaks = [];
  for (const file of files) {
    if (!/\.(js|mjs|json|html|md|txt|csv|tsv)$/.test(file) || SCAN_EXEMPT.test(file)) continue;
    const text = readFileSync(path.join(root, file), 'utf8');
    let hits = 0;
    for (let i = 0; i < text.length && hits < 3; i++) {
      if (en.has(text.substr(i, 28)) || ja.has(text.substr(i, 14))) { hits += 1; i += 13; }
    }
    if (hits >= 3) leaks.push(file);
  }
  return leaks;
}

function exportTo(outDir) {
  const out = path.resolve(outDir);
  if (!existsSync(path.join(out, '.git'))) throw new Error(`${out} 不是 git 工作区：先 clone 公开仓库。`);
  const files = publicFiles();
  const leaks = scan(files);
  if (leaks.length) throw new Error(`公开文件中混入教材原文，已中止：\n${leaks.join('\n')}`);
  const keep = new Set(files);
  for (const file of files) {
    const target = path.join(out, file);
    mkdirSync(path.dirname(target), {recursive: true});
    copyFileSync(path.join(root, file), target);
  }
  let removed = 0;
  const prune = dir => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      const rel = path.relative(out, full).split(path.sep).join('/');
      if (rel === '.git') continue;
      if (statSync(full).isDirectory()) {
        prune(full);
        if (!readdirSync(full).length) rmSync(full, {recursive: true});
      } else if (!keep.has(rel)) {
        rmSync(full);
        removed += 1;
      }
    }
  };
  prune(out);
  console.log(JSON.stringify({exported: files.length, removed, out}, null, 2));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, arg] = process.argv.slice(2);
  if (command === 'scan') {
    const leaks = scan();
    console.log(JSON.stringify({publicFiles: publicFiles().length, leaks}, null, 2));
    if (leaks.length) process.exitCode = 1;
  } else if (command === 'export' && arg) {
    exportTo(arg);
  } else if (command === 'r2-list') {
    process.stdout.write(`${r2Files(process.argv.includes('--videos')).join('\n')}\n`);
  } else {
    console.error('用法：node scripts/public-site.mjs scan | export <dir> | r2-list [--videos]');
    process.exitCode = 2;
  }
}
