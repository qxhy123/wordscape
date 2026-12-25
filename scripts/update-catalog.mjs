import {readFileSync,readdirSync,writeFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import vm from 'node:vm';
const root = fileURLToPath(new URL('../',import.meta.url));
const requested = process.argv.slice(2).map(Number);
for (const volume of requested.length ? requested : [1,2,3,4]) {
  if (![1,2,3,4].includes(volume)) throw new Error(`Unknown volume ${volume}`);
  const directory = path.join(root,volume === 3 ? '' : `book${volume}`);
  const sourceFile = path.join(directory,'source/lessons.json');
  const ids = existsSync(sourceFile) ? JSON.parse(readFileSync(sourceFile,'utf8')).lessons.map(lesson => lesson.id) : readdirSync(path.join(directory,'lessons')).filter(name => /^L\d{2,3}\.js$/.test(name)).sort((a,b) => Number(a.slice(1,-3))-Number(b.slice(1,-3))).map(name => name.slice(0,-3));
  const catalog = ids.filter(id => existsSync(path.join(directory,`lessons/${id}.js`))).map(id => {
    const context = vm.createContext({window:{}});
    vm.runInContext(readFileSync(path.join(directory,`lessons/${id}.js`),'utf8'),context);
    const lesson = context.window.NCE_LESSONS[id];
    return {...Object.fromEntries(['id','number','title','lessonNumbers','pairedLessonTitle'].filter(key => lesson[key] !== undefined).map(key => [key,lesson[key]])),sentenceCount:lesson.paragraphs.reduce((sum,p) => sum+p.sentences.length,0),grammarTags:[...new Set(lesson.paragraphs.flatMap(p => p.sentences.flatMap(s => s.grammarTags)))]};
  });
  writeFileSync(path.join(directory,'lessons/catalog.js'),`window.NCE_CATALOG = ${JSON.stringify(catalog,null,2)};\n`);
  console.log(`Book ${volume}: ${catalog.length} readable units`);
}
