/* eslint-disable -- одноразовый скрипт аудита этапа 0, запускается вручную */
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
const imp = f=>import('file:///C:/Users/dimag/RomLang/site/lib/course/'+f+'.ts')
const {deepChapters:C,deepChapterMap:M}=await imp('deep')
const {gradeDeepAnswer:grade,DEEP_VERSION:V}=await imp('deep-grading')
const {validateStudyPayload:validate}=await imp('study-validation')
const {retentionReadyAt:ready,familiarCheckAt:familiar,objectiveProgress:goals,nextStudyReview:next}=await imp('deep-progress')
const {objectiveQueueSchedules:queue}=await imp('review-queue')
const {practiceItems:items}=await imp('practice-draft')
const {completedChapterCount:count,chapterDisplayStatus:display,courseContinuation}=await imp('next-action')
const {chapterPracticeProgress:practice}=await imp('practice-progress')
const {progressViewData:progress}=await imp('view-data/progress')
const {todayViewData:today}=await imp('view-data/today')
const {examPapers,examPaperRegistry,examProfile,examProfileRegistry,fullExamPapers}=await imp('exams')
const {validateExamPayload,applyExamEvent,examScores,examReadiness}=await imp('exam-engine')
const log=(...args)=>console.log(...args.map(a=>typeof a==='string'?a:JSON.stringify(a)))
const chap=id=>M.get('G.'+id)
let serial=0
const time=(day)=>new Date(Date.UTC(2026,0,day,10,0,0,serial++)).toISOString()
function study(h,c,p,day=1){
 const at=time(day),payload=validate({chapterId:c.id,...p},M,h,at,()=>{})
 const ev={...payload,at,id:'s'+serial};h.push(ev);return ev
}
function answer(h,c,e,d){
 const a=study(h,c,{action:'attempt',exerciseId:e.id,answer:e.answers[0]},d)
 assert.equal(a.status,'correct');return a
}
const snap=study=>({study,events:[],attempts:{},wordAttempts:{},wordReviews:{},endingReviews:{},completed:{},writing:{},reviews:{}})
const aud=chap('B2.01'), ah=[], key=aud.listening.questions.map(q=>q.answers[0])
const full='Registrul era în sala de ședințe.'
for(const a of [key[1],full,'Registrul nu era în sala de ședințe.']){
 log(a,grade(a,{kind:'gap',answers:[key[1]]}),study([],aud,{action:'listening',answers:key.with(1,a)}).score)
}
study(ah,aud,{action:'listening',answers:key.with(1,full)})
study(ah,aud,{action:'help',targetId:aud.id+'.listen.main'})
study(ah,aud,{action:'listening',answers:key,assisted:true})
log(ah.map(({score,assisted,novel,targetId})=>({score,assisted,novel,targetId})),progress({chapters:C},snap(ah),new Date(time(2))).skills.listening)
log('later',study(ah,aud,{action:'listening',answers:key,assisted:false},3).assisted)
const git=(...args)=>execFileSync('git',['-C','C:/Users/dimag/RomLang',...args],{encoding:'utf8',maxBuffer:20e6})
for(const f of ['deep-grading','engine','study-validation'])assert.equal(git('diff','HEAD','cc6b68c','--','site/lib/course/'+f+'.ts'),'')
for(const rev of ['HEAD','cc6b68c'])for(const level of ['B1','B2']){
 const src=git('show',rev+':site/content/deep/'+level+'.json')
 const cs=JSON.parse(src)
 for(const c of cs)for(const e of c.exercises){
 const a=e.answers.find(a=>/prin urmare/i.test(a));if(!a)continue
 const test=a.replace(/prin urmare/i,(v,idx)=>!idx||a[idx-2]==='.'?'Drept urmare':'drept urmare')
 log(rev,src.slice(0,src.indexOf('"'+e.id+'"')).split('\n').length,e.id,test,grade(test,e).status)
 }}
for(const l of ['A0','A2','B2']){
 const cs=JSON.parse(git('show','cc6b68c:site/content/deep/'+l+'.json'))
 for(const id of ['G.A0.04.retention.02','G.A2.04.retention.lectura-aplicata','G.B2.23.control.01','G.B2.23.control.11','G.B2.23.retention.02']){
 const c=cs.find(c=>id.startsWith(c.id+'.'));if(!c)continue
 const e=c.exercises.find(e=>e.id===id)
 log('cc6b68c',id,e.prompt,e.context,e.answers)
 }}
const b=chap('B2.26')
const trace=(h,c,day)=>{const now=Date.parse(time(day));return {n:h.length,retained:count([c],h,now),display:display(c,h),practice:practice(c,h,V),goals:goals(c,h).map(g=>[g.independent,g.retained]),answers:h.map(e=>e.answer)}}
function run(c,controls){
 const h=[]
 for(const e of controls)answer(h,c,e,1)
 for(const e of items(c,'retention',h,undefined,Date.parse(time(2))))answer(h,c,e,2)
 return h
}
log('first six control + retention',trace(run(b,items(b,'control',[]).slice(0,6)),b,2))
const nine=run(b,items(b,'control',[]).filter(e=>/\.(01|02|03|09|10|11)$/.test(e.id)))
assert(nine.every(e=>e.novel))
const shortNine=[]
for(const e of [...items(b,'control',[]),...b.exercises.filter(e=>e.mode==='retention')].filter(e=>/control\.(01|02|03|09|10|11)$|retention\.(04|05|06)$/.test(e.id)))answer(shortNine,b,e,e.mode==='control'?1:2)
log('direct 9',trace(shortNine,b,2),shortNine.map(e=>e.exerciseId))
assert(shortNine.every(e=>e.novel&&!e.assisted&&e.answer.split(' ').length<=2))
log('9',trace(nine,b,2),nine.map(e=>e.exerciseId))
const minimal=c=>run(c,c.objectives.map(o=>items(c,'control',[],o.id)[0]))
log('6',trace(minimal(b),b,2))
const all=C.flatMap(minimal),now=new Date(time(2))
log('minimal:',all.length,count(C,all,now))
function plan(h){
 const chapters=C.map((c,order)=>({...c,order})), projection={chapters,chapterVersion:V,sections:[],academy:[]}
 const content={projection,index:{deep:chapters,lessons:[],life:[],academy:[]},continuation:courseContinuation({study:h},projection),review:{dueItems:[],minutes:0}}
 const {done,completed,minutesDone,minutesRemaining,plan}=today({content,snapshot:snap(h),now})
 log({done,completed,minutesDone,minutesRemaining,plan:plan.slice(0,2)})
}
plan(nine);plan(all.slice(0,-6));plan(all)
let pools={}
for(const c of C)for(const o of c.objectives){
 const n=new Set(c.exercises.filter(e=>e.mode==='retention'&&e.objectiveId===o.id).map(e=>e.familyId)).size
 pools[n]=(pools[n]||0)+1
}
log('pools',pools)
const advance=[]
for(const c of C)for(const o of c.objectives){
 const h=[];answer(h,c,items(c,'control',[],o.id)[0],1)
 let n=0
 for(const day of [2,3,4]){
 const now=Date.parse(time(day))
 const e=items(c,'retention',h,o.id,now)[0]
 if(!e||e.mode!=='retention'||Math.max(ready(c.id,o.id,h)??Infinity,familiar(e,h)??0)>now)break
 const ev=answer(h,c,e,day)
 if(!goals(c,h).find(g=>g.id===o.id).evidence.includes(ev))break
 n++
 }
 advance.push([c.id,n])
}
log('early',...[2,3].map(n=>[advance.filter(a=>a[1]>=n).length,new Set(advance.filter(a=>a[1]>=n).map(a=>a[0])).size]))
serial=10000
const oid=b.objectives[1].id,h=[]
for(const day of [1,2,3,4]){
 const now=Date.parse(time(day))
 const es=items(b,day===1?'control':'retention',h,oid,now)
 for(const e of day===1?es.slice(0,1):es){
 const unlock=day===1?0:Math.max(ready(b.id,oid,h)??0,familiar(e,h)??0)
 assert(unlock<=now)
 const ev=answer(h,b,e,day)
 log(day,e.id,ev.novel,unlock?new Date(unlock).toISOString():'-',next(b.id,h,b),queue(M,h,Date.parse(ev.at))[0].goals[0].checks)
 }}
const reserve=examPapers.filter(p=>p.kind==='reserve'),fullReserve=fullExamPapers.filter(p=>p.kind==='reserve')
function lab(){
 const sessions={}
 function send(sessionId,day,p){
 const at=time(day),payload=validateExamPayload({...p,sessionId},examPaperRegistry,examProfile,sessions,at,examProfileRegistry)
 applyExamEvent(sessions,{at,id:'x'+serial,payload})
 return sessions[sessionId]
 }
 const start=(id,paper,day,mode='timed')=>send(id,day,{action:'start',paperId:paper.id,paperVersion:paper.version,profileVersion:paper.profileVersion,mode})
 function review(s,day,source){
 const scores=Object.fromEntries(s.paper.writing.flatMap(t=>['communication','complexity','organization','accuracy'].map(k=>[t.id+'.'+k,2.5])))
 send(s.id,day,{action:'review',part:'writing',scores,source})
 }
 function pass(id,p,day){
 const s=start(id,p,day)
 for(const {id:part} of s.profile.parts){
 const qs=part==='writing'?s.paper.writing:s.paper[part].flatMap(b=>b.items)
 for(const q of qs)send(id,day,{action:'answer',itemId:q.id,answer:part==='writing'?'Exemplu de răspuns.':q.answers[0]})
 send(id,day,{action:'submit-part',part})
 }
 review(s,day,'teacher-reported')
 return s
 }
 function result(){
 const a=Object.values(sessions), {met,eligible}=examReadiness(a,examProfile)
 log({met,eligible:eligible.length,sessions:a.map(s=>[s.id,s.novel,examScores(s).total,examScores(s).sources.writing,s.reviews.length])})
 }
 return {start,review,pass,result}
}
const x=lab(),s=x.pass('r1',reserve[0],1);x.pass('r2',reserve[1],2);x.result();x.review(s,3,'self');x.result();x.review(s,4,'teacher-reported');x.result()
for(const full of [false,true]){
 const y=lab();y.start('preview',full?fullReserve[0]:reserve[0],1,full?'timed':'learning')
 y.pass('r1',reserve[0],2);y.pass('r2',reserve[1],3);y.pass('retry',reserve[0],4);y.result()
}

const z=lab()
for(const [i,p] of reserve.entries())z.start('learning'+i,p,i+1,'learning')
for(const [i,p] of reserve.entries())z.pass('timed'+i,p,i+3)
z.result()
