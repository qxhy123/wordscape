import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import {constants,copyFileSync,existsSync,mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import vm from 'node:vm';
import {hash,json,kit,style} from '../../videos/kit/contract.mjs';
import {assets,books,bookInputs,compile,jp,output,profile} from './plan.mjs';

const [command,...args] = process.argv.slice(2);
assert.ok(['render','publish','verify'].includes(command),'Use render, publish or verify [book/unit …] [--jobs=4]');
const selectors=args.filter(arg=>!arg.startsWith('--'));
const workers=Number(args.find(arg=>arg.startsWith('--jobs='))?.split('=')[1] ?? 4);
assert.ok(Number.isInteger(workers) && workers>=1 && workers<=10,'--jobs must be 1–10');
const selected=book=>!selectors.length || selectors.some(s=>s===book || s.startsWith(book+'/'));
const jobs=[];
for (const {id:book} of books.filter(b=>selected(b.id))) {
  const input=bookInputs(book);
  if (!selectors.length) assert.deepEqual(Object.keys(input.boards).sort(),input.sources.map(s=>s.id).sort(),book+' coverage');
  for(const {id} of input.sources) {
    const key=`${book}/${id}`;
    if (selectors.length && !selectors.includes(book) && !selectors.includes(key)) continue;
    const plan=compile(book,id,input);
    jobs.push({plan,id,book,key,name:`${book}-${id}`});
  }
}
assert.ok(jobs.length && selectors.every(s=>jobs.some(j=>s===j.key || s===j.book)),'Unknown unit or book');
const renderInputs=Object.fromEntries(['style.json','package-lock.json','render.mjs','master.mjs','contract.mjs','extras.mjs'].map(file=>[file,hash(readFileSync(kit+file))]));
renderInputs['jp-plan.mjs']=hash(readFileSync(new URL('./plan.mjs',import.meta.url)));
let env=process.env;
if (command==='render') {
  const font=env.JP_VIDEO_FONT || execFileSync('fc-match',['-f','%{file}','sans-serif:lang=ja'],{encoding:'utf8'});
  renderInputs.font=hash(readFileSync(font));
  env={...env,JP_VIDEO_FONT:font};
}
const folder = ({name})=>join(output,name);
function lookup(job) {
  const path=join(folder(job),'receipt.json');
  if (!existsSync(path)) return;
  const receipt=json(path);
  if (!receipt.video || receipt.plan!==hash(JSON.stringify(job.plan))) return;
  if (!Object.entries(renderInputs).every(([k,v])=>receipt.inputs[k]===v)) return;
  if (!receipt.assets.every(id=>receipt.inputs['asset:'+id]===assets[id]?.sha256)) return;
  return receipt;
}
const mediaFile=(name,suffix)=>name+suffix;
const fileHash=file=>hash(readFileSync(file));
function publish(job) {
  const {book,id,name,plan}=job;
  const receipt=lookup(job);
  assert.ok(receipt,job.key+' requires a current final render');
  const out=folder(job), dir=join(jp,book,'videos');
  const mediaPath=join(out,'media.json');
  assert.equal(fileHash(mediaPath),receipt.media,job.key+' media metadata');
  const {timeline,endMs,silent}=json(mediaPath);
  assert.deepEqual(timeline,Object.fromEntries(plan.lines.map(l=>[l.id,[[l.startMs,0,l.cues[0].zh]]])),job.key+' captions');
  assert.deepEqual(silent,plan.lines.filter(l=>!l.audioId).map(l=>l.id),job.key+' silent units');
  assert.equal(endMs,plan.lines.at(-1).endMs,job.key+' final cue');
  mkdirSync(dir,{recursive:true});
  for (const [suffix,digest] of [['-study.mp4',receipt.video],['.mp4',receipt.download],['.jpg',receipt.poster]]) {
    const file=join(out,mediaFile(name,suffix));
    assert.equal(fileHash(file),digest,file);
    const target=join(dir,id+suffix);
    copyFileSync(file,target+'.tmp',constants.COPYFILE_FICLONE);
    renameSync(target+'.tmp',target);
  }
  const entry=`window.JP_BOOK.lessonVideos[${JSON.stringify(id)}]`;
  const rows=Object.entries(timeline).map(([k,v])=>`  ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  writeFileSync(join(dir,id+'.js'),`// 由 japanese/video-kit/batch.mjs 生成。\n${entry}.timeline = {\n${rows.join(',\n')}\n};\n${entry}.endMs = ${endMs};\n${entry}.silent = ${JSON.stringify(silent)};\n`);
}
function updateIndex(book) {
  const dir=join(jp,book,'videos');
  const ids=bookInputs(book).sources.map(s=>s.id).filter(id=>['.js','.jpg','.mp4','-study.mp4'].every(suffix=>existsSync(join(dir,id+suffix))));
  const rows=ids.map(id=>`  ${JSON.stringify(id)}: ${JSON.stringify({src:`videos/${id}-study.mp4`,poster:`videos/${id}.jpg`,download:`videos/${id}.mp4`})}`);
  writeFileSync(join(dir,'index.js'),`// 由 japanese/video-kit/batch.mjs 生成。\nwindow.JP_BOOK.lessonVideos = {\n${rows.join(',\n')}\n};\n`);
  console.log(`Published ${book}: ${ids.length}`);
}

if (command==='render') {
  let next=0;
  const failures=[];
  await Promise.all(Array.from({length:Math.min(workers,jobs.length)},async()=>{
    while (next<jobs.length) {
      const job=jobs[next++];
      if (lookup(job)) continue;
      const child=spawn(process.execPath,[kit+'render.mjs',job.key],{env,stdio:'inherit'});
      const [code]=await once(child,'close');
      if (code!==0) {failures.push(job.key);console.error('Failed',job.key);}
    }
  }));
  assert.deepEqual(failures,[],'Failed renders');
} else if (command==='publish') {
  for(const job of jobs) publish(job);
  for(const book of new Set(jobs.map(j=>j.book))) updateIndex(book);
} else {
  let lines=0,silent=0,runtimeMs=0;
  const indexes=new Map();
  for(const job of jobs) {
    const {book,id,plan,key}=job;
    const receipt=lookup(job);
    assert.ok(receipt,key+' render receipt');
    assert.deepEqual(receipt.profile,profile,key+' profile');
    const dir=join(jp,book);
    let context=indexes.get(book);
    if (!context) {
      context=vm.createContext({window:{JP_BOOK:{}}});
      vm.runInContext(readFileSync(join(dir,'videos/index.js'),'utf8'),context);
      if (!selectors.length) assert.equal(Object.keys(context.window.JP_BOOK.lessonVideos).length,books.find(b=>b.id===book).totalUnits);
      indexes.set(book,context);
    }
    const media=context.window.JP_BOOK.lessonVideos[id];
    assert.ok(media,key+' reader index');
    vm.runInContext(readFileSync(join(dir,'videos',id+'.js'),'utf8'),context);
    const source=plan.lines.map(l=>[l.id,[[l.startMs,0,l.cues[0].zh]]]);
    assert.equal(JSON.stringify(Object.entries(media.timeline)),JSON.stringify(source),key+' reader captions, order and time');
    assert.equal(media.endMs,plan.lines.at(-1).endMs,key+' reader end');
    const unspoken=plan.lines.filter(l=>!l.audioId).map(l=>l.id);
    assert.equal(JSON.stringify(media.silent),JSON.stringify(unspoken),key+' reader silent units');
    const study=join(dir,media.src), download=join(dir,media.download);
    assert.equal(fileHash(study),receipt.video,key+' study bytes');
    assert.equal(fileHash(download),receipt.download,key+' download bytes');
    assert.equal(fileHash(join(dir,media.poster)),receipt.poster,key+' poster bytes');
    for (const [file,hasCaptions] of [[study,false],[download,true]]) {
      const {streams,format}=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',file]));
      const [v,a,s]=streams;
      assert.deepEqual([v.codec_name,v.width,v.height,v.avg_frame_rate],['h264',profile.width,profile.height,`${profile.fps}/1`],key+' picture');
      assert.deepEqual([a.codec_name,a.sample_rate,a.channels],['aac',String(style.sampleRate),1],key+' sound');
      assert.equal(streams.length,hasCaptions?3:2,key+' stream count');
      if (hasCaptions) {
        assert.equal(s.codec_name,'mov_text',key+' subtitles');
        assert.equal(s.disposition.default,1,key+' default subtitles');
        const vtt=execFileSync('ffmpeg',['-v','error','-i',file,'-map','0:s:0','-f','webvtt','pipe:1'],{encoding:'utf8'});
        const stamp=ms=>new Date(ms).toISOString().slice(14,23);
        // FFmpeg's WebVTT conversion strips horizontal padding from subtitle lines.
        const unpad = text => text.replace(/^[ \t]+|[ \t]+$/g,'');
        const expected=plan.lines.map(l=>`${stamp(l.startMs)} --> ${stamp(l.endMs)}\n${unpad(l.cues[0].text)}\n${unpad(l.cues[0].zh)}`);
        assert.equal(vtt.trim(),'WEBVTT\n\n'+expected.join('\n\n').trim(),key+' embedded captions');
      }
      assert.ok(Math.abs(Number(format.duration)*1000-plan.durationMs)<100,key+' duration');
    }
    lines+=plan.lines.length;
    silent+=unspoken.length;
    runtimeMs+=plan.durationMs;
  }
  console.log(JSON.stringify({videos:jobs.length,lines,silent,runtimeMs}));
}
