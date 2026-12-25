import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('./',import.meta.url));
// This helper only serializes manually authored Japanese explanations.
export const N=(meaning,context,structure,grammar,words,tags,notes=[])=>({meaning,contextNote:context,deepDive:{structure,grammar:grammar.map(([segment,explanation])=>({segment,explanation})),wording:words.map(([expression,reading,sense,usage,contrast,japanese,chinese])=>({expression,reading,sense,usage,contrast,example:{japanese,chinese}}))},grammarTags:tags,notes:notes.map(([title,explanation])=>({title,explanation}))});
export const U=(expression,meaning,stance,register,contexts,caution,alternatives,examples)=>({expression,meaning,stance,register,contexts,caution,alternatives:alternatives.map(([japanese,difference])=>({japanese,difference})),examples:examples.map(([japanese,chinese,context])=>({japanese,chinese,context})),evidence:[]});
export const P=(sentenceId,focus,title,pattern,usage,situations,checklist,models,transfer)=>({sentenceId,focus,title,pattern,usage,prompt:`围绕「${pattern}」自己写两句日语，分别用于两个不同情境，至少一句联系自己的经历、计划或观点。`,situations,checklist,models:models.map(([japanese,chinese])=>({japanese,chinese})),transfer});
export function sourceFor(bookId,id){return JSON.parse(readFileSync(path.join(root,bookId,'source/lessons.json'),'utf8')).lessons.find(l=>l.id===id);}
export function write(bookId,id,notes,practice){
  const source=sourceFor(bookId,id);if(!source)throw Error(`No frozen source ${bookId}/${id}`);
  const sentenceMap=new Map(source.sentences.map(s=>[s.id,s]));
  const lesson=Object.fromEntries(['id','number','label','title','pdf_pages','book_pages','sections'].map(k=>[k,source[k]]));
  lesson.paragraphs=source.paragraphs.map(p=>({...Object.fromEntries(Object.entries(p).filter(([k])=>k!=='sentence_ids')),sentences:p.sentence_ids.map(sid=>{
    const original=sentenceMap.get(sid),note=notes[sid]||notes[sid.split('-S')[1]];
    if(!note)throw Error(`Missing manual analysis: ${bookId}/${sid}`);
    if(!note.deepDive?.grammar?.length||!note.deepDive?.wording?.length)throw Error(`Missing deep analysis ${sid}`);
    return {id:sid,...(original.speaker?{speaker:original.speaker}:{}),japanese:original.text,...note};
  })}));
  const count=lesson.paragraphs.reduce((n,p)=>n+p.sentences.length,0);if(count!==source.sentences.length)throw Error(`Sentence mapping mismatch ${id}`);
  const dir=path.join(root,bookId);for(const folder of ['lessons','exercises'])mkdirSync(path.join(dir,folder),{recursive:true});
  writeFileSync(path.join(dir,'lessons',`${id}.js`),`window.JP_LESSONS=window.JP_LESSONS||{};\nwindow.JP_LESSONS[${JSON.stringify(id)}]=${JSON.stringify(lesson,null,2)};\n`);
  if(practice){if(practice.length!==3)throw Error(`Expected three production targets ${id}`);const exercises={lessonId:id,items:practice.map((p,i)=>({id:`${id}-W${String(i+1).padStart(2,'0')}`,type:'production',...p}))};writeFileSync(path.join(dir,'exercises',`${id}.js`),`window.JP_EXERCISES=window.JP_EXERCISES||{};\nwindow.JP_EXERCISES[${JSON.stringify(id)}]=${JSON.stringify(exercises,null,2)};\n`);}
  return lesson;
}
