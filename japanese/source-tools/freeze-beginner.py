from pathlib import Path
import json,re
root=Path(__file__).resolve().parents[2]
over={}
for bi in [1,2]:
 over.update(json.loads((root/f'japanese/beginner-{bi}/source/transcription.json').read_text()))
def split_text(t):
 parts=[];chunk='';depth=0;i=0
 while i<len(t):
  ch=t[i];chunk+=ch
  if ch in '「『“':depth+=1
  elif ch in '」』”':depth=max(0,depth-1)
  boundary=ch=='。' or (ch in '！？?' and depth==0)
  if boundary:
   while i+1<len(t) and t[i+1] in '。！？?':i+=1;chunk+=t[i]
   while i+1<len(t) and t[i+1] in '」』”':
    i+=1;chunk+=t[i];depth=max(0,depth-1)
   parts.append(chunk);chunk=''
  i+=1
 if chunk:
  if parts and not any(c.isalnum() for c in chunk):parts[-1]+=chunk
  else:parts.append(chunk)
 assert ''.join(parts)==t
 return parts
for ix in [1,2]:
 src=root/f'japanese/beginner-{ix}/source';mp=json.loads((src/'page-map.json').read_text());lessons=[]
 units=[]
 for lm in mp['lessons']:
  sections=[dict(s,pdfPages=[s['pdfPage']],printedPages=[s['printedPage']]) for s in lm['sections']]
  units.append(dict(lm,sections=sections,id=lm['lesson'],number=lm['lessonNumber'],label=f'第{lm["lessonNumber"]}课'))
 for n,sp in enumerate(mp['supplements'],1):
  sections=[]
  for s in sp['sections']:
   sections.append(dict(s,pdfPages=s.get('pdfPages',[s.get('pdfPage')]),printedPages=s.get('printedPages',[s.get('printedPage')])))
  units.append(dict(sp,sections=sections,id=sp['lesson'],number=n,label=f'单元补充{n}',isSupplement=True))
 units.sort(key=lambda u:min(p for s in u['sections'] for p in s['pdfPages']))
 for lm in units:
  if any(f'{ix}:{p}' not in over for s in lm['sections'] for p in s['pdfPages']):continue
  lid=lm['id'];sec=[];paras=[];sent=[]
  for sm in lm['sections']:
   sid=f'{lid}-{sm["kind"]}';ids=[]
   for pg,bpg in zip(sm['pdfPages'],sm['printedPages']):
    for k,t in enumerate(over[f'{ix}:{pg}']):
     speaker=None
     if re.match(r'^[^：。]{1,6}：',t) and not t.startswith(('材料：','日時：','件名：')):speaker,t=t.split('：',1)
     pid=f'{lid}-P{len(paras)+1:03d}';ids.append(pid);sids=[]
     for text in split_text(t):
      ssid=f'{lid}-S{len(sent)+1:03d}';sids.append(ssid)
      s={'id':ssid,'paragraph_id':pid,'text':text}
      if speaker:s['speaker']=speaker
      sent.append(s)
     if sm['kind']=='basic' and k<4:kind='model'
     elif sm['kind']=='reading' or (sm['kind']=='application' and not speaker):kind='reading'
     else:kind='dialogue'
     p={'id':pid,'sectionId':sid,'kind':kind,'text':t,'sentence_ids':sids,'pdf_page':pg,'book_page':bpg}
     if speaker:p['speaker']=speaker
     paras.append(p)
   title='基本课文' if sm['kind']=='basic' else ('应用课文 · '+sm['title'] if sm['kind']=='application' else ('阅读文 · '+sm['title'] if sm['kind']=='reading' else sm['title']))
   sec.append({'id':sid,'title':title,'paragraph_ids':ids})
  l={'id':lid,'number':lm['number'],'label':lm['label'],'title':lm['title'],'pdf_pages':[p for s in lm['sections'] for p in s['pdfPages']],'book_pages':[p for s in lm['sections'] for p in s['printedPages']],'sections':sec,'paragraphs':paras,'sentences':sent}
  if lm.get('isSupplement'):l.update(isSupplement=True,afterLesson=lm['afterLesson'])
  lessons.append(l)
 meta={'schema_version':'1.0','bookId':f'beginner-{ix}','title':'新版中日交流标准日本语 初级'+('上册' if ix==1 else '下册')+'（第二版）','sourcePdf':mp['sourcePdf'],'sha256':mp['sha256'],'scope':'24课基本课文（4句＋A–D短对话）和应用课文，以及6个单元末独立阅读文与实用场景对话；不含练习、词表、中文解释与译文。','normalization':'删除独立振假名与为初学者分词的排版空格，合并同一话轮的软换行；保留正文汉字、假名、原书标点和实际说话人；无原书标签的漫画气泡不添加虚构说话人。竖排原文转为横排阅读顺序。','transcriptionStatus':'stable; all selected source pages visually checked','lessons':lessons}
 (src/'lessons.json').write_text(json.dumps(meta,ensure_ascii=False,indent=2)+'\n')
 for l in lessons:
  for p in l['paragraphs']:
   assert ''.join(s['text'] for s in l['sentences'] if s['id'] in p['sentence_ids'])==p['text']
 print(ix,len(lessons),sum(len(l['sentences']) for l in lessons),[(l['id'],len(l['sentences'])) for l in lessons])
