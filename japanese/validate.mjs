import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('./',import.meta.url));
const books=process.argv.find(a=>a.startsWith('--books='))?.slice(8).split(',');
const selected=process.argv.find(a=>a.startsWith('--lessons='))?.slice(10).split(',');
const output=process.argv.find(a=>a.startsWith('--output='))?.slice(9);
const expected={'beginner-1':30,'beginner-2':30,'intermediate-1':20,'intermediate-2':20,'advanced-1':15,'advanced-2':15};
const errors=[];const r={checkedAt:new Date().toISOString(),partial:Boolean(selected),scope:'Japanese frozen source, manual deep analysis and personal production tasks',books:[],errors};
const check=(ok,message)=>{if(!ok)errors.push(message);};
function eq(a,b,message){try{assert.deepEqual(a,b);}catch{errors.push(message);}}
function load(file,name){const c={window:{}};vm.runInNewContext(fs.readFileSync(file,'utf8'),c,{filename:file,timeout:1000});return JSON.parse(JSON.stringify(c.window[name]));}
function language(v,location){if(typeof v==='string')check(!/受事|施事|配价|论元|统摄|矩阵|零形|空位/.test(v),`${location}: use concrete readable Chinese`);else if(v&&typeof v==='object')for(const[k,c]of Object.entries(v))language(c,location+'.'+k);}
for(const[bid,total]of Object.entries(expected)){
  if(books&&!books.includes(bid))continue;
  const dir=path.join(root,bid),sf=path.join(dir,'source/lessons.json');
  if(!fs.existsSync(sf)){errors.push(`${bid}: missing frozen source`);continue;}
  const source=JSON.parse(fs.readFileSync(sf,'utf8'));if(!Array.isArray(source.lessons)){errors.push(`${bid}: source.lessons must be an array`);continue;}
  const config=load(path.join(dir,'book-config.js'),'JP_BOOK'),catalog=load(path.join(dir,'lessons/catalog.js'),'JP_CATALOG');
  if(!selected){check(source.lessons.length===total,`${bid}: expected ${total} source units, got ${source.lessons.length}`);check(catalog.length===total,`${bid}: incomplete catalog`);}
  const lessons=selected?source.lessons.filter(l=>selected.includes(l.id)):source.lessons;
  if(selected)for(const id of selected)check(lessons.some(l=>l.id===id),`${bid}: requested ${id} missing`);
  const br={bookId:bid,sourceUnits:source.lessons.length,lessons:[],sentenceCount:0,grammarPoints:0,wordNotes:0,usageNotes:0,productionTasks:0,sourceSHA256:createHash('sha256').update(fs.readFileSync(sf)).digest('hex')};
  check(config.bookId===bid,`${bid}: config scope`);check(config.totalUnits===total,`${bid}: config total`);
  for(const key of ['sourceHref','sourceReportHref'])check(typeof config[key]==='string'&&fs.existsSync(path.resolve(dir,config[key])),`${bid}: broken local ${key}`);
  for(const l of lessons){
    const loc=`${bid}/${l.id}`,sentences=new Map(l.sentences.map(s=>[s.id,s]));
    check(/^[LR]\d{2}$/.test(l.id),`${loc}: invalid source id`);check(new Set(l.sentences.map(s=>s.id)).size===l.sentences.length,`${loc}: duplicate source sentence`);
    eq(l.paragraphs.flatMap(p=>p.sentence_ids),l.sentences.map(s=>s.id),`${loc}: source paragraph order`);
    for(const p of l.paragraphs){
      check(p.sentence_ids.map(id=>sentences.get(id)?.text).join('')===p.text,`${loc}/${p.id}: source reconstruction`);
      check(l.sections.some(s=>s.id===p.sectionId&&s.paragraph_ids.includes(p.id)),`${loc}/${p.id}: section mapping`);
      const pdf=p.pdf_pages||(p.pdf_page!=null?[p.pdf_page]:[]),printed=p.book_pages||(p.book_page!=null?[p.book_page]:[]);
      check(pdf.every(page=>Number.isInteger(page)&&l.pdf_pages.includes(page)),`${loc}/${p.id}: paragraph PDF page outside lesson`);
      check(printed.every(page=>Number.isInteger(page)&&l.book_pages.includes(page)),`${loc}/${p.id}: paragraph printed page outside lesson`);
      if(pdf.length&&printed.length){
        check(pdf.length===printed.length,`${loc}/${p.id}: paragraph page mapping length`);
        pdf.forEach((page,index)=>check(l.book_pages[l.pdf_pages.indexOf(page)]===printed[index],`${loc}/${p.id}: paragraph PDF/printed mapping`));
      }
    }
    eq(l.sections.flatMap(s=>s.paragraph_ids),l.paragraphs.map(p=>p.id),`${loc}: source section order`);
    const lf=path.join(dir,'lessons',l.id+'.js'),ef=path.join(dir,'exercises',l.id+'.js');if(!fs.existsSync(lf)||!fs.existsSync(ef)){errors.push(`${loc}: missing authored lesson or production tasks`);continue;}
    const live=load(lf,'JP_LESSONS')[l.id],practice=load(ef,'JP_EXERCISES')[l.id];
    for(const k of ['id','number','label','title','pdf_pages','book_pages','sections'])eq(live[k],l[k],`${loc}: ${k} changed`);
    eq(live.paragraphs.map(p=>p.id),l.paragraphs.map(p=>p.id),`${loc}: paragraph order changed`);
    const actual=[];let usage=0;const examples=new Set();
    for(const[pindex,p]of live.paragraphs.entries()){
      const original=l.paragraphs[pindex];eq(Object.fromEntries(Object.entries(p).filter(([k])=>k!=='sentences')),Object.fromEntries(Object.entries(original).filter(([k])=>k!=='sentence_ids')),`${loc}/${p.id}: paragraph metadata/text changed`);
      eq(p.sentences.map(s=>s.id),original.sentence_ids,`${loc}/${p.id}: sentence order`);
      for(const s of p.sentences){const sloc=`${loc}/${s.id}`,orig=sentences.get(s.id);actual.push(s);check(s.japanese===orig?.text,`${sloc}: Japanese differs from frozen source`);check((s.speaker||null)===(orig?.speaker||null),`${sloc}: speaker changed`);check(s.meaning?.trim().length>=1,`${sloc}: missing meaning`);check(s.contextNote?.trim().length>=10,`${sloc}: explain actual context`);check(s.deepDive?.structure?.length>=10,`${sloc}: missing structure`);check(s.deepDive?.grammar?.length>=1,`${sloc}: missing grammar`);check(s.deepDive?.wording?.length>=1,`${sloc}: missing wording`);check(Array.isArray(s.grammarTags)&&s.grammarTags.length>0,`${sloc}: missing grammar tags`);check(Array.isArray(s.notes),`${sloc}: notes must be array`);language(s,sloc);
        const long=s.japanese.length>=50;if(long){check(s.deepDive.grammar.length>=2,`${sloc}: long unit needs useful layered grammar`);check(s.deepDive.wording.length>=2,`${sloc}: long unit needs two useful wording notes`);}
        for(const g of s.deepDive.grammar){check(s.japanese.includes(g.segment),`${sloc}: grammar segment not literal source: ${g.segment}`);check((g.explanation.match(/[\p{Script=Han}]/gu)||[]).length>=18,`${sloc}: explain grammar concretely`);}
        for(const w of s.deepDive.wording){check(s.japanese.includes(w.expression),`${sloc}: wording not literal source ${w.expression}`);for(const k of ['reading','sense','usage','contrast'])check(w[k]?.trim().length>0,`${sloc}: missing word ${k}`);check(w.example?.japanese?.length>0&&w.example?.chinese?.length>0,`${sloc}: missing bilingual example`);check(w.example?.japanese!==s.japanese,`${sloc}: write new examples`);check(!examples.has(w.example?.japanese),`${sloc}: duplicate wording example in unit`);examples.add(w.example?.japanese);}
        for(const f of s.forms||[]){check(s.japanese.includes(f.surface),`${sloc}: form not in source`);for(const k of ['dictionary','form','meaning'])check(f[k]?.length>0,`${sloc}: missing form ${k}`);}
        for(const u of s.usageNotes||[]){usage++;for(const k of ['expression','meaning','stance','register','caution'])check(u[k]?.length>0,`${sloc}: missing usage ${k}`);check(s.japanese.includes(u.expression),`${sloc}: usage expression not literal source`);check(u.contexts?.length>=2&&u.alternatives?.length>=2&&u.examples?.length>=2,`${sloc}: complete real usage alternatives/examples`);for(const a of u.alternatives||[])check(a.japanese?.length>0&&a.difference?.length>0,`${sloc}: usage alternative`);for(const e of u.examples||[])check(e.japanese?.length>0&&e.chinese?.length>0&&e.context?.length>0,`${sloc}: usage bilingual example/context`);}
      }
    }
    check(usage>=2,`${loc}: at least two context-specific usage notes`);check(practice.lessonId===l.id,`${loc}: exercise lesson mismatch`);check(practice.items.length===3,`${loc}: exactly three production tasks`);check(practice.items.some(i=>i.focus==='syntax')&&practice.items.some(i=>i.focus==='collocation'),`${loc}: include syntax and collocation`);
    for(const[i,p]of practice.items.entries()){const ploc=`${loc}/${p.id}`;check(p.type==='production'&&p.id===`${l.id}-W${String(i+1).padStart(2,'0')}`,`${ploc}: production ID/type`);check(sentences.has(p.sentenceId),`${ploc}: source sentence missing`);for(const k of ['title','pattern','usage','prompt','transfer'])check(p[k]?.length>0,`${ploc}: missing ${k}`);check(/两句/.test(p.prompt),`${ploc}: ask for two personal sentences`);check(p.situations.length>=2&&p.checklist.length===3&&p.models.length===2,`${ploc}: situations/checks/models`);for(const m of p.models)check(m.japanese?.length>0&&m.chinese?.length>0,`${ploc}: bilingual production model`);language(p,ploc);}
    const cat=catalog.find(c=>c.id===l.id);check(Boolean(cat),`${loc}: missing catalog entry`);if(cat){check(cat.sentenceCount===actual.length,`${loc}: catalog sentence count`);eq(cat.grammarTags,[...new Set(actual.flatMap(s=>s.grammarTags))],`${loc}: catalog grammar tags`);for(const k of ['number','label','title','pdf_pages','book_pages'])eq(cat[k],l[k],`${loc}: catalog ${k}`);}
    const stats={id:l.id,sentences:actual.length,grammarPoints:actual.reduce((n,s)=>n+s.deepDive.grammar.length,0),wordNotes:actual.reduce((n,s)=>n+s.deepDive.wording.length,0),usageNotes:usage,productionTasks:practice.items.length};br.lessons.push(stats);br.sentenceCount+=stats.sentences;br.grammarPoints+=stats.grammarPoints;br.wordNotes+=stats.wordNotes;br.usageNotes+=usage;br.productionTasks+=stats.productionTasks;
  }
  r.books.push(br);
}
r.ok=!errors.length;if(output){fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(r,null,2)+'\n');}console.log(JSON.stringify({ok:r.ok,partial:r.partial,books:r.books.map(({lessons,...b})=>({...b,lessons:lessons.length})),errors},null,2));if(errors.length)process.exitCode=1;
