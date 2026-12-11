/* eslint-disable -- одноразовый скрипт аудита этапа 0, запускается вручную */
const {D,A,L,E,O,B,fs,J,F,log,words,counts}=require('./comm.cjs')
const {completedChapterCount}=require(F+'../lib/course/next-action.ts'),{retentionSeries,objectiveProgress}=require(F+'../lib/course/deep-progress.ts'),{gradeDeepAnswer,DEEP_VERSION}=require(F+'../lib/course/deep-grading.ts')
const norm=s=>s.toLowerCase().replace(/[^\p{L}\d-]+/gu,' ').trim()
const len=a=>{let b=a.map(words).sort((a,b)=>a-b);return [b.length,b[0],(b[Math.floor((b.length-1)/2)]+b[Math.floor(b.length/2)])/2,b.at(-1)].join('/')}
for(let [l,cs] of Object.entries(Object.groupBy(D,c=>c.level))){
let ss=cs.flatMap(c=>[[c.id,c.listening.script,c.listening.questions],[c.id+'T',c.listening.transferScript,c.listening.transferQuestions]])
let stat=ss.map(([id,s,q])=>q.map(x=>x.answers.some(a=>(' '+norm(s.split(/\s+/).slice(0,40).join(' '))+' ').includes(' '+norm(a)+' '))))
log(l,len(A.filter(a=>a.level===l).flatMap(a=>a.readings.map(r=>r.text))),len(ss.map(x=>x[1])),stat.flat().filter(Boolean).length,stat.flat().length,counts(stat.map(x=>x.map(Number).join(''))),ss.filter(x=>x[2].some(q=>q.prompt.startsWith('Где была назначена'))).length,ss.filter(x=>/(\w+:\s|— )/.test(x[1])).map(x=>x[0]),counts(cs.map(x=>x.writing.targetWords.join('-'))))
if(l==='B1')ss.forEach(([id,s,q],i)=>{if(!stat[i].slice(0,3).every(Boolean)||stat[i][3])log(id,q.map(x=>x.answers[0]),s.split(/\s+/).slice(0,31).join(' '))})
if(l==='B2')log(Object.entries(counts(ss.flatMap(x=>x[2].map(q=>q.prompt)))).slice(0,10),ss.flatMap(x=>x[2].map(q=>x[0]+' '+q.prompt)).filter(t=>/почему|объясн|отношен|вывод|вывести|предпол|главн|цель|причин|позици/i.test(t)))
}
for(let m of ['control','retention']){
let a=B.flatMap(c=>c.exercises.filter(x=>x.mode===m))
log(m,a.length,...[a.filter(x=>words(x.answers[0])<=2),a.filter(x=>x.answers.some(t=>words(t)<=2)),a.filter(x=>x.answers.every(t=>words(t)<=2)),a.filter(x=>x.kind!=='choice'),a.filter(x=>x.kind!=='choice'&&words(x.answers[0])<=2)].map(a=>a.length))}
let ch=B[25],history=[],t=Date.parse('2026-01-02T10:00:00Z')
function add(e){let answer=e.answers[0];history.push({...e,id:e.id,action:'attempt',chapterVersion:DEEP_VERSION,chapterId:ch.id,targetId:e.id,at:new Date(t).toISOString(),novel:true,assisted:false,status:gradeDeepAnswer(answer,e).status,answer})}
ch.exercises.filter(e=>e.mode==='control').slice(0,3).forEach(add); t+=86400000
log('series',retentionSeries(ch,history,t).map(e=>e.id));for(let n of ['05','02','04'])add(ch.exercises.find(e=>e.id.endsWith('retention.'+n)))
log(history.map(e=>[e.answer,e.status]),completedChapterCount([ch],history,t))
log('lex',new Set(L.map(e=>e.lemma.toLowerCase())).size)
log('ex',E.map(p=>[p.id,...['listening','reading','language'].map(k=>p[k].map(b=>b.items.length).join('/')),p.listening.map(b=>b.script.slice(0,29)),p.writing.map(w=>w.targetWords.join('-'))]))
log('sources',D.filter(c=>c.writing.sources).map(c=>c.id))
