import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('./',import.meta.url));
const books=['beginner-1','beginner-2','intermediate-1','intermediate-2','advanced-1','advanced-2'];
const selected=process.argv.slice(2);const library=[];
for(const id of books){
  const dir=path.join(root,id);if(!fs.existsSync(path.join(dir,'book-config.js')))continue;
  const config={window:{}};vm.runInNewContext(fs.readFileSync(path.join(dir,'book-config.js'),'utf8'),config);const book=config.window.JP_BOOK;
  if(!selected.length||selected.includes(id)){
    const sourceFile=path.join(dir,'source/lessons.json');const source=fs.existsSync(sourceFile)?JSON.parse(fs.readFileSync(sourceFile,'utf8')).lessons:[];const catalog=[];
    for(const l of source){
      if(!fs.existsSync(path.join(dir,'lessons',l.id+'.js'))||!fs.existsSync(path.join(dir,'exercises',l.id+'.js')))continue;
      const c={window:{}};vm.runInNewContext(fs.readFileSync(path.join(dir,'lessons',l.id+'.js'),'utf8'),c);const live=c.window.JP_LESSONS[l.id];
      if(!live)throw Error(`Missing authored registration ${id}/${l.id}`);const sentences=live.paragraphs.flatMap(p=>p.sentences);
      catalog.push({id:l.id,number:l.number,label:l.label,title:l.title,pdf_pages:l.pdf_pages,book_pages:l.book_pages,paragraphCount:l.paragraphs.length,sentenceCount:sentences.length,grammarTags:[...new Set(sentences.flatMap(s=>s.grammarTags))]});
    }
    fs.mkdirSync(path.join(dir,'lessons'),{recursive:true});fs.writeFileSync(path.join(dir,'lessons/catalog.js'),`window.JP_CATALOG=${JSON.stringify(catalog,null,2)};\n`);console.log(`${id}: ${catalog.length}/${book.totalUnits} authored units`);
  }
  const c={window:{}};vm.runInNewContext(fs.readFileSync(path.join(dir,'lessons/catalog.js'),'utf8'),c);const cat=c.window.JP_CATALOG;
  library.push({id,title:book.title,level:book.level,description:book.scope,totalUnits:book.totalUnits,lessonCount:book.lessonCount,status:book.status,authoredUnits:cat.length,sentenceCount:cat.reduce((n,l)=>n+l.sentenceCount,0)});
}
// 言洲「课程 → 标准日本语」书架读取的六册统计。
fs.writeFileSync(path.join(root,'../app/src/hub/jpLibrary.json'),`${JSON.stringify(library,null,2)}\n`);
