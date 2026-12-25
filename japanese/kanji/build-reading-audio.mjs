import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const root = path.dirname(fileURLToPath(import.meta.url));
const context = {window:{}};
vm.runInNewContext(fs.readFileSync(path.join(root, 'data.js'), 'utf8'), context);
const data = context.window.KANJI_DATA;
const normalize = value => value.normalize('NFKC').replace(/[.\-\s]/g, '').replace(/[ァ-ヶ]/g, character => String.fromCharCode(character.charCodeAt(0) - 0x60));
const references = new Map();
const counts = {on:0, kun:0, nanori:0};
for (const character of data.characters) {
  for (const kind of Object.keys(counts)) {
    for (const raw of character[kind] || []) {
      counts[kind]++;
      const key = normalize(raw);
      if (!/^[\p{Script=Hiragana}ー]+$/u.test(key)) throw Error('Unexpected reference reading: ' + raw);
      if (!references.has(key)) {
        const leading = key.startsWith('っ');
        const trailing = key.endsWith('っ');
        const audioReading = (leading ? 'あ' : '') + key + (trailing ? 'か' : '');
        const id = 'S-' + createHash('sha256').update(audioReading).digest('hex').slice(0, 16);
        const additions = [leading ? '前面的「あ」' : '', trailing ? '后面的「か」' : ''].filter(Boolean).join('和');
        const note = leading || trailing ? `衔接示范音节：${audioReading}。补入${additions}来听清促音；这不是本字的完整词语或实际姓名。` : '';
        references.set(key, {key, id, reading:key, audioReading, mode:leading || trailing ? 'linking' : 'plain', note, uses:[]});
      }
      references.get(key).uses.push({character:character.character, kind, raw});
    }
  }
}
const entries = [...references.values()];
const planById = new Map();
for (const entry of entries) {
  const previous = planById.get(entry.id);
  if (previous && previous.reading !== entry.audioReading) throw Error('Reading ID collision');
  planById.set(entry.id, {id:entry.id,expression:entry.audioReading,reading:entry.audioReading});
}
const plan = [...planById.values()];
const index = {schemaVersion:1,policy:{normalization:'NFKC; remove ASCII . and - and whitespace; katakana to hiragana. Preserve prolonged-sound mark ー and small kana.',boundarySokuon:'Explicit linking syllable demonstration only: prepend あ for leading っ; append か for trailing っ. Never identify this artificial sound sequence as a lexical example or actual name.',nameReadings:'Dictionary reference only; not a verified reading of a particular person\'s name.'},counts:{...counts,displayed:counts.on + counts.kun + counts.nanori,uniqueReadings:entries.length,uniqueAudioFiles:plan.length,linkingReadings:entries.filter(entry => entry.mode === 'linking').length},entries};
fs.writeFileSync(path.join(root,'source/reading-audio-index.json'), JSON.stringify(index,null,2) + '\n');
fs.writeFileSync(path.join(root,'source/reading-audio-plan.json'), JSON.stringify(plan,null,2) + '\n');

const manifestFile = path.join(root,'audio/readings/manifest.json');
const items = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile,'utf8')).items : [];
const audio = new Map(items.map(item => [item.id,item]));
const bundle = {};
for (const entry of entries) {
  const item = audio.get(entry.id);
  if (!item) continue;
  if (item.reading !== entry.audioReading || item.expression !== entry.audioReading || item.file !== entry.id + '.mp3') throw Error('Reference audio metadata mismatch: ' + entry.id);
  const bytes = fs.readFileSync(path.join(root,'audio/readings',item.file));
  if (createHash('sha256').update(bytes).digest('hex') !== item.sha256) throw Error('Reference audio SHA mismatch: ' + entry.id);
  bundle[entry.key] = {id:entry.id,audioId:entry.id,reading:entry.reading,audioReading:entry.audioReading,mode:entry.mode,note:entry.note,path:'audio/readings/' + item.file,type:item.type,label:item.label,url:item.sourceUrl,duration:item.duration,sha256:item.sha256};
}
if (process.argv.includes('--require-complete') && Object.keys(bundle).length !== entries.length) throw Error(`Missing reference sounds: ${Object.keys(bundle).length}/${entries.length}`);
fs.writeFileSync(path.join(root,'reading-audio.js'), `window.KANJI_READING_AUDIO = ${JSON.stringify(bundle)};\n`);
console.log(JSON.stringify({...index.counts,availableReadings:Object.keys(bundle).length,availableFiles:audio.size}));
