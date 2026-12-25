import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Serializes manually written notes; it never infers grammar or vocabulary from text.
const root = fileURLToPath(new URL('../', import.meta.url));
export function writeLesson({prefix, source, notes, practice}) {
  const byId = new Map(source.sentences.map(sentence => [sentence.id, sentence]));
  const used = new Set();
  const lesson = Object.fromEntries(['id','number','title','lessonNumbers','pairedLessonTitle','pdf_pages','book_pages'].filter(key => source[key] !== undefined).map(key => [key,source[key]]));
  lesson.paragraphs = source.paragraphs.map(paragraph => ({
    ...Object.fromEntries(['id','kind','speaker','text'].filter(key => paragraph[key] !== undefined).map(key => [key,paragraph[key]])),
    sentences: paragraph.sentence_ids.map(id => {
      const original = byId.get(id);
      const n = notes[id] || notes[id.split('-S')[1]];
      if (!n) throw new Error(`Missing manually authored notes: ${source.id}/${id}`);
      used.add(id);
      const sentence = {
        id, ...(original.speaker ? {speaker:original.speaker} : {}), english:original.text,
        meaning:n.meaning,
        main:n.main.map(([label,subject,predicate,object,complement,adverbial]) => ({label,subject,predicate,object,complement,adverbial})),
        layers:(n.layers || []).map(([text,kind,depth,attachesTo,explanation]) => ({text,kind,depth,attachesTo,explanation})),
        verbForms:(n.forms || []).map(([text,form,explanation]) => ({text,form,explanation})),
        notes:n.notes.map(([title,explanation]) => ({title,explanation})), grammarTags:n.tags,
        contextNote:n.context,
        deepDive:{structure:n.structure, grammar:n.grammar.map(([segment,explanation]) => ({segment,explanation})), wording:n.words.map(([expression,sense,usage,contrast,english,chinese]) => ({expression,sense,usage,contrast,example:{english,chinese}}))}
      };
      if (n.usage?.length) sentence.usageNotes = n.usage;
      return sentence;
    })
  }));
  if (used.size !== source.sentences.length) throw new Error(`Unmapped source sentences: ${source.id}`);
  const directory = path.join(root,prefix);
  mkdirSync(path.join(directory,'lessons'),{recursive:true});
  writeFileSync(path.join(directory,`lessons/${source.id}.js`),`window.NCE_LESSONS = window.NCE_LESSONS || {};\nwindow.NCE_LESSONS[${JSON.stringify(source.id)}] = ${JSON.stringify(lesson,null,2)};\n`);
  if (practice) {
    mkdirSync(path.join(directory,'exercises'),{recursive:true});
    const exercises = {lessonId:source.id,items:practice.map((item,index) => ({id:`${source.id}-W${String(index+1).padStart(2,'0')}`,type:'production',...item}))};
    writeFileSync(path.join(directory,`exercises/${source.id}.js`),`window.NCE_EXERCISES = window.NCE_EXERCISES || {};\nwindow.NCE_EXERCISES[${JSON.stringify(source.id)}] = ${JSON.stringify(exercises,null,2)};\n`);
  }
  return lesson;
}
export function readSource(relative) { return JSON.parse(readFileSync(path.join(root,relative),'utf8')).lessons; }
