import {execFileSync} from 'node:child_process';
import {existsSync, readdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Unified platform health check: course data syntax + validators + 言洲 app typecheck.
// Usage: node scripts/check-all.mjs [--rebuild]

const root = fileURLToPath(new URL('../', import.meta.url));
const rebuild = process.argv.includes('--rebuild');
const failures = [];

function run(label, args) {
  process.stdout.write(`• ${label} ... `);
  const started = Date.now();
  try {
    execFileSync(process.execPath, args, {cwd: root, stdio: 'pipe', encoding: 'utf8'});
    console.log(`OK (${((Date.now() - started) / 1000).toFixed(2)}s)`);
  } catch (error) {
    console.log('FAIL');
    const detail = (error.stderr || error.stdout || error.message || '').trim().slice(0, 800);
    failures.push({label, detail});
  }
}

function checkFile(label, relPath) {
  process.stdout.write(`• ${label} ... `);
  if (existsSync(path.join(root, relPath))) {
    console.log('OK');
  } else {
    console.log('MISSING');
    failures.push({label, detail: `Missing file: ${relPath}`});
  }
}

function checkDirCount(label, relDir, pattern, expected) {
  process.stdout.write(`• ${label} ... `);
  const dir = path.join(root, relDir);
  const actual = existsSync(dir) ? readdirSync(dir).filter(name => pattern.test(name)).length : 0;
  if (actual === expected) {
    console.log(`OK (${actual})`);
  } else {
    console.log(`FAIL (${actual} != ${expected})`);
    failures.push({label, detail: `Expected ${expected} files in ${relDir}, found ${actual}`});
  }
}

if (rebuild) {
  run('Rebuild NCE vocab & sentences', ['scripts/build-vocab.mjs']);
  run('Rebuild NCE search index', ['scripts/build-search-index.mjs']);
  run('Rebuild Japanese lesson vocab', ['scripts/build-jp-lesson-vocab.mjs']);
  run('Rebuild Japanese search index', ['scripts/build-jp-search-index.mjs']);
  run('Rebuild app lesson & workshop packs', ['scripts/build-app-data.mjs']);
  run('Rebuild app course data', ['scripts/build-app-course.mjs']);
  run('Rebuild app reading room', ['scripts/build-app-readings.mjs']);
  run('Rebuild app Japanese vocab', ['scripts/build-app-jvocab.mjs']);
}

const syntaxTargets = [
  'assets/lesson-briefs.js',
  'assets/pronunciation-coaching.js',
  'app/public/workshop/workshop-3d.js',
  'app/public/workshop/workshop.js',
  'japanese/assets/lesson-briefs.js',
  'japanese/vocab/data/images.js',
  'scripts/build-jp-vocab-images.mjs',
  'scripts/build-vocab.mjs',
  'scripts/build-search-index.mjs',
  'scripts/build-jp-lesson-vocab.mjs',
  'scripts/build-jp-search-index.mjs',
  'scripts/build-jp-workshop.mjs',
  'scripts/validate-jp-workshop.mjs',
  'scripts/serve.mjs',
  'scripts/public-site.mjs',
  'scripts/build-app-data.mjs',
  'scripts/build-app-course.mjs',
  'scripts/build-app-readings.mjs',
  'scripts/build-app-jvocab.mjs'
];

for (const file of syntaxTargets) {
  run(`Syntax ${file}`, ['--check', file]);
}

checkFile('NCE search index', 'assets/nce-search-index.js');
checkFile('JP search index', 'japanese/assets/jp-search-index.js');
checkFile('Word Atlas NCE sentences', 'vocab/data/sentences.js');
checkDirCount('NCE per-lesson vocab files', 'vocab/data/lessons', /^[1-4]-L\d+\.js$/, 276);
checkDirCount('JP per-lesson vocab files', 'japanese/vocab/data/lessons', /^(beginner|intermediate|advanced)-[12]-[LR]\d+\.js$/, 130);

run('Validate NCE Books 1-4 data & schema', ['scripts/validate.mjs']);
run('Validate NCE Books 1-4 workshops', ['scripts/validate-workshop.mjs']);
run('Validate Standard Japanese Books 1-6', ['japanese/validate.mjs']);
run('Validate Standard Japanese workshops', ['scripts/validate-jp-workshop.mjs']);

process.stdout.write('• 言洲 app typecheck ... ');
try {
  execFileSync('npx', ['tsc', '-b'], {cwd: path.join(root, 'app'), stdio: 'pipe', encoding: 'utf8'});
  console.log('OK');
} catch (error) {
  console.log('FAIL');
  failures.push({label: '言洲 app typecheck', detail: (error.stdout || error.message || '').trim().slice(0, 800)});
}

console.log('');
if (failures.length) {
  console.error(`检查失败（${failures.length} 项）：`);
  for (const item of failures) {
    console.error(`  - ${item.label}: ${item.detail}`);
  }
  process.exit(1);
}
console.log('全部检查通过（课程数据、英语四册与工坊、日语六册、言洲前端类型检查均正常）。');
