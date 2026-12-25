import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import vm from 'node:vm';
import {json,kit,style,validateShot} from '../../videos/kit/contract.mjs';

export const root = join(kit, '../..');
export const jp = join(root, 'japanese');
export const output = join(kit, 'output/japanese');
export const assets = json(kit+'library/catalog.json').assets;
export const profile = {width:960,height:540,fps:12};

export function load(file, name) {
  const window = {};
  vm.runInNewContext(readFileSync(file,'utf8'), {window}, {filename:file});
  return window[name];
}
export const books = load(join(jp,'library.js'),'JP_LIBRARY');
const recordings = new Map(json(join(jp,'sentence-audio/audio/manifest.json')).items.map(item=>[item.id,item]));
const seq = id => Number(id.match(/-S(\d+)$/)[1]);

export function bookInputs(book) {
  const path = join(jp,book);
  return {
    sources:json(join(path,'source/lessons.json')).lessons,
    audio:load(join(path,'audio-index.js'),'JP_SENTENCE_AUDIO').entries,
    boards:json(join(jp,'video-kit/storyboards',book+'.json'))
  };
}

function stage(beat, paragraph, sentence, speakerOrder, first) {
  const {background,cast=[],props=[],motion,direction} = beat;
  let focus;
  const layers = [];
  function add(asset, x, bottom, preferred, maxWidth, flip=false) {
    const {width,height} = assets[asset];
    layers.push({asset,x,y:bottom,height:Math.max(32,Math.floor(Math.min(bottom,preferred,maxWidth*height/width))),flip,focus:false});
  }
  cast.forEach((id,i)=>{
    const animal=assets[id].kind==='animal';
    const bird=id==='bird';
    add(id,cast.length===2 ? 340+600*i : props.length ? 400 : 640,bird ? 320 : 466,bird ? 94 : animal ? 145 : 280,animal ? 220 : 345,i===1);
  });
  props.forEach((id,i)=>{
    const x = cast.length===2 ? (props.length===2 ? 540+205*i : 640) : cast.length ? 795+230*i : props.length===2 ? 400+480*i : 640;
    add(id,x,props.length>0 && cast.length===2 ? 453 : 473,cast.length ? 160 : 280,cast.length===2 ? 190 : cast.length ? 230 : 400);
  });
  const speaker=sentence.speaker ?? paragraph.speaker;
  speakerOrder=beat.speakers ?? speakerOrder;
  if (speaker && cast.length) {
    const index=speakerOrder.indexOf(speaker);
    focus=index>=0 ? index%cast.length : 0;
  } else focus=props.length ? cast.length : 0;
  const action = motion==='travel' || motion==='reveal' ? (first ? motion : 'hold') : motion || (speaker && cast.length ? 'speak' : props.length ? (first ? 'inspect' : 'hold') : 'hold');
  if (action==='inspect' && props.length) focus=cast.length;
  layers[focus].focus=true;
  return {background,layers,motion:action,camera:action==='inspect' && cast.length===0?'medium':'wide',direction};
}

export function compile(book,id,inputs=bookInputs(book)) {
  const info=books.find(b=>b.id===book);
  const source=inputs.sources.find(s=>s.id===id), board=inputs.boards[id];
  assert.ok(info && source && board,`${book}/${id}: missing unit or storyboard`);
  const lesson=load(join(jp,book,'lessons',id+'.js'),'JP_LESSONS')[id];
  const sourceUnits=lesson.paragraphs.flatMap(p=>p.sentences.map(s=>[s.id,s.japanese]));
  assert.equal(JSON.stringify(sourceUnits),JSON.stringify(source.sentences.map(s=>[s.id,s.text])),`${book}/${id} frozen text/order`);
  assert.deepEqual(Object.keys(board).sort(),Array.from(lesson.sections,s=>s.id).sort(),`${book}/${id} sections`);
  const sections = new Map(lesson.sections.map(section=>{
    const paras=lesson.paragraphs.filter(p=>p.sectionId===section.id);
    const lines=paras.flatMap(p=>p.sentences);
    const numbers=lines.map(s=>seq(s.id)), beats=board[section.id];
    assert.ok(beats?.length>0 && beats[0].from===numbers[0],section.id+' missing first beat');
    for (const [i,beat] of beats.entries()) {
      const {from,background,cast=[],props=[],direction,motion}=beat;
      const key=`${book}/${section.id}/${from}`;
      assert.ok(numbers.includes(from) && (!i || beats[i-1].from<from),key+' beat order');
      assert.equal(assets[background]?.kind,'background',key);
      assert.ok(cast.length<=2 && props.length<=2 && cast.length+props.length>0,key+' layer count');
      if (beat.speakers) assert.ok(beat.speakers.length===cast.length && beat.speakers.every(name=>lines.some(s=>s.speaker===name)||paras.some(p=>p.speaker===name)),key+' speaker mapping');
      for(const name of cast) assert.ok(['person','animal'].includes(assets[name]?.kind),key+' unknown cast '+name);
      for(const name of props) assert.equal(assets[name]?.kind,'prop',key+' unknown prop '+name);
      assert.ok(direction?.trim() && (!motion || Object.hasOwn(style.motions,motion)),key+' missing direction or invalid motion');
    }
    const speakers=[...new Set(paras.flatMap(p=>p.sentences.map(s=>s.speaker ?? p.speaker).filter(Boolean)))];
    const badge=section.id.endsWith('-basic') ? '基本文' : section.id.endsWith('-application') || section.id.endsWith('-dialogue') ? '会話' : id.startsWith('R') ? '補足' : paras.every(p=>p.kind==='dialogue') ? '会話' : '読解';
    return [section.id,{title:section.title,badge,speakers,beats}];
  }));
  const lines=[],shots=[],audio={};
  let cursor=style.introMs;
  for (const p of lesson.paragraphs) {
    const section=sections.get(p.sectionId);
    for(const s of p.sentences) {
      const entry=inputs.audio[s.id];
      assert.equal(entry?.sourceText,s.japanese,s.id+' audio source');
      assert.ok(typeof s.meaning==='string' && s.meaning.trim(),s.id+' meaning');
      const silent=entry.kind==='pause' || entry.kind==='gesture';
      let durationMs=1100;
      if (!silent) {
        const track=recordings.get(entry.audioId);
        assert.ok(entry.kind==='speech' && track && track.fullyDecodedAndNonSilent===true && track.sampleRate===style.sampleRate && track.channels===1,s.id);
        assert.equal(track.duration,entry.duration,s.id+' audio duration');
        assert.equal(track.spokenText,entry.spokenText,s.id+' audio text');
        durationMs=Math.round(track.duration*1000);
        audio[entry.audioId]={file:`japanese/sentence-audio/audio/${track.file}`,sha256:track.sha256,durationMs};
      }
      const startMs=cursor, endMs=cursor+=durationMs;
      const beat=section.beats.findLast(b=>b.from<=seq(s.id));
      const line={id:s.id,startMs,endMs,kind:p.kind,section:section.title,badge:p.kind==='dialogue'?'会話':section.badge,speaker:s.speaker ?? p.speaker ?? '',audioId:entry.audioId ?? null,
        cues:[{startMs,endMs,text:s.japanese,zh:s.meaning}]};
      const shot={id:s.id+'-1',line:s.id,startMs,endMs,lineIndex:lines.length,...stage(beat,p,s,section.speakers,beat.from===seq(s.id))};
      validateShot(shot,assets);
      lines.push(line);shots.push(shot);
    }
  }
  return {key:`${book}/${id}`,language:'ja',style:style.version,title:lesson.title,volumeLabel:info.title.split(' · ').at(-1),unitLabel:lesson.label,lines,shots,audio,durationMs:cursor+style.tailMs};
}
