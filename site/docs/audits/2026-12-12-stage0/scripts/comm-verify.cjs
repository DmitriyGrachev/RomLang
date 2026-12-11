/* eslint-disable -- одноразовый скрипт аудита этапа 0, запускается вручную */
const {D,A,L,E,O,B,fs,J,F,log,words,counts}=require('./comm.cjs')
const {completedChapterCount}=require(F+'../lib/course/next-action.ts'),{retentionSeries,objectiveProgress}=require(F+'../lib/course/deep-progress.ts'),{validateStudyPayload}=require(F+'../lib/course/study-validation.ts')
const norm=s=>s.toLowerCase().replace(/[^\p{L}\d-]+/gu,' ').trim()
const ss=D.filter(c=>c.level==='B1').flatMap(c=>[[c.id,c.listening.script,c.listening.questions],[c.id+'T',c.listening.transferScript,c.listening.transferQuestions]])
let tails=ss.map(([id,s,q])=>{let i=s.indexOf(q[3].explanation.split('«')[1].split('»')[0].slice(0,40));return i<0?0:words(s.slice(0,i))+1})
log('late',Math.min(...tails),Math.max(...tails),tails.filter(x=>x>40).length)
log('early',ss.flatMap(([id,s,q])=>q.slice(0,3).map((x,i)=>[id,i+1,x.answers[0],(' '+norm(s.split(/\s+/).slice(0,40).join(' '))+' ').includes(' '+norm(x.answers[0])+' ')])).filter(x=>!x[3]))
let arr=B.map(c=>[c.id,c.speaking.prompt.match(/Напишите|Перепишите|Отредактируйте/)?.[0]]).filter(x=>x[1])
log('instructions',arr)
function trial(ch,mode){
let h=[],t=Date.parse('2026-01-02T10:00:00Z')
function add(e,answer=e.answers[0]){
let at=new Date(t++).toISOString()
let p=validateStudyPayload({action:'attempt',chapterId:ch.id,exerciseId:e.id,answer},new Map([[ch.id,ch]]),h,at,()=>{})
h.push({...p,id:e.id,at})}
let ctrl=ch.exercises.filter(x=>x.mode=='control')
if(mode==='six')ctrl=ctrl.slice(0,3)
ctrl.forEach(e=>add(e)); t+=86400000
let series=retentionSeries(ch,h,t)
if(mode==='six')series[1]=ch.exercises.find(e=>e.id.endsWith('retention.02'))
for(let e of series)add(e,mode==='retry'&&e.id.endsWith('retention.01')?'nu':e.answers[0])
if(mode==='retry'){t+=86400000;let e=retentionSeries(ch,h,t).find(e=>e.objectiveId.endsWith('o2'));if(e)add(e)}
let done=completedChapterCount([ch],h,t)
if(ch.id.endsWith('.26'))log(mode,h.map(x=>x.exerciseId.slice(8)+' '+x.answer),done)
return done&&h.every(x=>words(x.answer)<=2)}
log('standard',B.filter(c=>trial(c,'default')).map(x=>x.id))
trial(B[25],'six');trial(B[25],'retry')
for(let l of ['A0','A1','A2','B1','B2']){
let t=D.filter(c=>c.level===l).flatMap(c=>[c.listening.script,c.listening.transferScript]);log(l,t.filter(x=>new Set(x.match(/(?:^|\s)[A-ZȘȚÎĂ][a-zăâțîș]+:/gu)?.map(t=>t.trim())).size>=2).length)
let a=A.filter(c=>c.level===l).flatMap(c=>c.readings);log(l,'questions',a.flatMap(r=>r.questions).length)
}
log('legacy',O.filter(x=>!x.id.startsWith('LIFE')).length)
log('multi',L.filter(e=>/\s/.test(e.lemma)).length)
