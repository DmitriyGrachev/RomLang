/* eslint-disable -- одноразовый скрипт аудита этапа 0, запускается вручную */
import {writeFileSync} from 'node:fs'
const imp=f=>import('file:///C:/Users/dimag/RomLang/site/lib/course/'+f+'.ts')
const {deepChapters:C,studyLevels:levels}=await imp('deep')
const {normalizeDeep:n}=await imp('deep-grading')
const {publishedCoverage}=await imp('coverage-material')
const {buildLessonSteps}=await imp('lesson-steps')
const save=(name,data)=>writeFileSync(new URL('defects-'+name+'.json',import.meta.url),JSON.stringify(data,null,1))
const log=(...args)=>console.log(...args.map(a=>typeof a==='string'?a:JSON.stringify(a)))
const len=s=>s.trim().split(/\s+/).length
const sum=a=>a.reduce((x,y)=>x+y,0)
const uniq=a=>[...new Set(a)]
const num=(a,f)=>a.filter(f).length
const groups=(a,f)=>Object.fromEntries(Object.entries(Object.groupBy(a,f)).map(([k,v])=>[k,v.length]))
const where=(a,f)=>[num(a,f),uniq(a.filter(f).map(x=>x.ch)).length]
const norm=s=>s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}'-]+/gu,' ').trim()
const has=(s,a)=>a&&(' '+s+' ').includes(' '+a+' ')
function literal(s,a){
 const x=n(a)
 if(!x || !/[\p{L}\p{N}]/u.test(x))return false
 return new RegExp('(?<![\\p{L}\\p{N}-])'+x.replace(/[.*+?^{}$()|[\]\\]/g,'\\$&')+'(?![\\p{L}\\p{N}-])','u').test(n(s))
}
const complex=new Set('B1.20 B1.21 B1.22 B1.26 B1.27 B1.28 B2.19 B2.20 B2.23 B2.24 B2.25 B2.26'.split(' '))
const exercises=[],sections=[],hidden=[],audio=[],speech=[]
for(const c of C){
 const base={level:c.level,ch:c.id}
 const steps=buildLessonSteps(c,[],publishedCoverage)
 let seen='',missing=''
 for(const [i,t] of steps.entries()){
 if(t.kind==='theory'){
 const full=t.section.body.join(' '), brief=t.paragraphs.join(' ')
 sections.push({...base,key:t.section.key,step:i+1,words:len(full),shown:len(brief),cut:full!==brief,first:len(t.section.body[0])>120})
 seen+=' '+[t.section.title,brief,...t.examples.flatMap(ex=>Object.values(ex))].join(' ')
 if(full!==brief)missing+=' '+full.slice(brief.length)
 }else if(t.exercise.answers.some(a=>literal(missing,a)&&!literal(seen,a))){
 hidden.push({...base,step:i+1,id:t.id,answers:t.exercise.answers,p:t.exercise.prompt})
 }}
 const verbs=c.speaking.prompt.match(/напишите|перепишите|отредактируйте/giu)??[]
 speech.push({...base,verbs,follow:c.speaking.followUps,p:c.speaking.prompt})
 for(const k of ['questions','transferQuestions']){
 const script=c.listening[k==='questions'?'script':'transferScript']
 const words=norm(script).split(' ')
 for(const [i,q] of c.listening[k].entries()){
 const a=uniq(q.answers.map(n))
 const pos=a.map(ans=>{const ix=(' '+words.join(' ')+' ').indexOf(' '+norm(ans)+' ');return ix===-1?null:ix===0?1:len((' '+words.join(' ')).slice(0,ix))+1})
 const min=Math.min(...pos.filter(Boolean))
 const cited=q.explanation.match(/индивидуальном фрагменте записи: «([^»]+)»/u)?.[1]
 const ci=cited?(' '+words.join(' ')+' ').indexOf(' '+norm(cited).split(' ').slice(0,8).join(' ')+' '):-1
 const evidenceWord=ci===-1?null:len((' '+words.join(' ')).slice(0,ci))+1
 audio.push({...base,evidenceWord,k,i:i+1,p:q.prompt,raw:q.answers.length,a,w:len(a[0]),pos,min:Number.isFinite(min)?min:null,words:words.length})
 }}
 const examples=uniq(c.examples.map(x=>norm(x.ro))).filter(a=>a&&len(a)>=3)
 const theory=norm(c.sections.flatMap(s=>s.body).join(' '))
 for(const e of c.exercises){
 const {id,mode,kind,prompt:p,context:x='',answers:a}=e
 const raw=[p,x].map(norm)
 const eq=uniq(c.examples.map(x=>norm(x.ro))).filter(s=>s&&raw.includes(s))
 const answerEq=uniq(c.examples.map(x=>norm(x.ro))).filter(s=>s&&a.map(norm).includes(s))
 const hits=a.filter(v=>literal(p,v)||literal(x,v))
 const shortExample=c.examples.map(e=>norm(e.ro)).filter(z=>z&&len(z)<3&&raw.some(r=>has(r,z)))
 const direct=examples.filter(z=>raw.some(r=>has(r,z)))
 const solved=uniq(a.flatMap(v=>[norm(v),...[p,x].flatMap(s=>[norm(s.replace(/_{2,}/g,v)),norm(s.replace(/«[^»]+»/g,v))])]))
 const restored=examples.filter(z=>solved.some(s=>has(s,z))&&!direct.includes(z))
 const body=uniq([p,x,...a,...a.flatMap(v=>[p.replace(/_{2,}/g,v),p.replace(/«[^»]+»/g,v)])].flatMap(s=>s.split(/[^\p{Script=Latin}\p{N}'\s-]+/u).map(norm)).filter(s=>s&&len(s)>=4&&has(theory,s)))
 const skeleton=p.toLowerCase().replace(/«[^»]*»/g,' ').replace(/перевод:.*/gu,' ').match(/[а-яё]+/giu)??[]
 const template=skeleton.length>=3?skeleton.join(' '):id
 const lens=a.map(len)
 exercises.push({...base,id,mode,kind,reserve:!!e.recovery,complex:complex.has(c.id.slice(2)),p,x,a,eq,answerEq,shortExample,hits,direct,restored,body,template,shortest:Math.min(...lens),longest:Math.max(...lens),first:lens[0]})
 }}
const checks=exercises.filter(e=>e.mode!=='practice')
const leak=e=>e.hits.length,repeat=e=>e.direct.length||e.restored.length
function stats(list){
 const templates=Object.groupBy(list,e=>e.template)
 const cross=Object.values(templates).filter(g=>uniq(g.map(e=>e.ch)).length>=2)
 return {n:list.length,choice:num(list,e=>e.kind==='choice'),cross:sum(cross.map(g=>g.length)),crossGroups:cross.length,within:num(list,e=>templates[e.template].length>1),common:sum(cross.filter(g=>g.length>=10).map(g=>g.length)),leak:where(list,leak),open:where(list,e=>leak(e)&&e.kind!=='choice'),direct:where(list,e=>e.direct.length),solved:where(list,e=>e.restored.length),repeat:where(list,repeat),body:where(list,e=>e.body.length),theory:where(list,e=>e.body.length||repeat(e)),any:where(list,e=>leak(e)||repeat(e)||e.body.length),short:num(list,e=>e.shortest<=2),max2:num(list,e=>e.a.length&&e.longest<=2),first2:num(list,e=>e.first<=2),one:num(list,e=>e.shortest===1),oneOpen:num(list,e=>e.shortest===1&&e.kind!=='choice'),oneStrict:num(list,e=>e.longest===1&&e.kind!=='choice'),oneGap:num(list,e=>e.shortest===1&&e.kind!=='choice'&&e.p.includes('___'))}
}
const per=[]
const globalTemplates=Object.groupBy(exercises,e=>e.template)
for(const e of exercises)e.cross=uniq(globalTemplates[e.template].map(z=>z.ch)).length>=2
for(const level of [...levels,'all']){
 const filter=a=>a.filter(e=>level==='all'||e.level===level)
 const es=filter(exercises),ck=filter(checks),ss=filter(sections),sp=filter(speech)
 log(level,'chapters',filter(C).length,'full',stats(es),'checks',stats(ck))
 log(level,'theory',ss.length,where(ss,e=>e.cut),num(ss,e=>e.first),sum(ss.map(s=>s.words)),sum(ss.map(s=>s.shown)),'speaking',num(sp,e=>e.verbs.length),groups(sp.flatMap(e=>e.verbs),s=>s.toLowerCase()),uniq(sp.map(s=>JSON.stringify(s.follow))).length)
 for(const k of ['questions','transferQuestions']){
 const a=filter(audio).filter(e=>e.k===k)
 log(level,k,a.length,num(a,e=>e.raw===1),num(a,e=>e.a.length===1),...[2,4,5].map(w=>where(a,e=>e.a.length===1&&e.w<=w)))
 if(level==='B1'){
 for(const arr of [a,a.filter(e=>e.i<=3),a.filter(e=>e.i===4)])log('B1pos',arr.length,num(arr,e=>e.min&&e.min<=40),num(arr,e=>e.min>40),num(arr,e=>!e.min),num(arr,e=>e.pos[0]&&e.pos[0]<=40),uniq(arr.map(e=>e.p)).length)
 }}
 if(['all','B1','B2'].includes(level))for(const [k,ar] of Object.entries({core:ck.filter(e=>!e.reserve),control:ck.filter(e=>e.mode==='control'),ret:ck.filter(e=>e.mode==='retention'&&!e.reserve),reserve:ck.filter(e=>e.reserve),complex:ck.filter(e=>e.complex&&!e.reserve),complexR:ck.filter(e=>e.complex)}))log(level,k,stats(ar))
}
for(const c of C){
 const filter=a=>a.filter(e=>e.ch===c.id)
 per.push({ch:c.id,title:c.title,templateMatches:num(filter(exercises),e=>e.cross),all:stats(filter(exercises)),checks:stats(filter(checks)),core:stats(filter(checks).filter(e=>!e.reserve)),sections:filter(sections).length,cut:num(filter(sections),s=>s.cut)})
}
log('core all',stats(exercises.filter(e=>!e.reserve)))
log('practice',stats(exercises.filter(e=>e.mode==='practice')))
log('templates',Object.entries(groups(exercises,e=>e.template)).sort((a,b)=>b[1]-a[1]).slice(0,10))
log('followups',Object.values(groups(speech,e=>JSON.stringify(e.follow))).sort((a,b)=>b-a))
log('B1 no hits',audio.filter(e=>e.level==='B1'&&!e.min).map(e=>[e.ch,e.k,e.i,e.a]))
log('hidden',hidden.length,hidden.slice(0,6))
save('chapters',per);save('items',exercises);save('audio',audio);save('speaking',speech);save('sections',sections);save('hidden',hidden)

const b1=audio.filter(e=>e.level==='B1')
log('cited',where(b1,e=>e.evidenceWord>40),Math.min(...b1.filter(e=>e.evidenceWord).map(e=>e.evidenceWord)),uniq(b1.map(e=>e.p)).length)
log('exact',where(checks,e=>e.eq.length),where(checks,e=>e.answerEq.length),where(checks,e=>e.hits.length||repeat(e)),where(checks,e=>e.hits.length||e.direct.length))
log('single four',where(audio,e=>e.a.length===1&&e.w<=4),where(audio,e=>e.raw===1&&e.w<=4),where(audio,e=>e.a.length===1))
log('explicit',checks.filter(e=>e.hits.some(a=>n(e.p+' '+e.x).includes('используйте '+n(a)))).map(e=>e.id))
log('hidden chapters',uniq(hidden.map(e=>e.ch)).length)
log('strict literal',where(checks,e=>e.hits.some(a=>[e.p,e.x].some(s=>s.includes(a)))))
log('complex',...['B1','B2'].flatMap(level=>['control','retention'].map(mode=>{const a=checks.filter(e=>e.level===level&&e.complex&&!e.reserve&&e.mode===mode);return [level,mode,a.length,stats(a).oneOpen,stats(a).oneGap]})))

log('allLength',where(checks,e=>e.shortExample.length||e.direct.length),where(checks,e=>e.shortExample.length||e.direct.length||e.hits.length))
log('fourth',Math.max(...b1.filter(e=>e.evidenceWord).map(e=>e.evidenceWord)),sum(b1.map(e=>e.evidenceWord??0))/56)
log('B1 early',Math.max(...b1.filter(e=>e.i<=3&&e.min<=40).map(e=>e.min)),num(b1,e=>e.i<=3&&e.pos[0]<=40))
log('3 words',...[...levels,'all'].map(l=>['questions','transferQuestions'].map(k=>num(audio,e=>(l==='all'||e.level===l)&&e.k===k&&e.a.length===1&&e.w<=3))))
log('cohorts',Object.values(Object.groupBy(speech,e=>JSON.stringify(e.follow))).map(a=>[a.length,uniq(a.map(e=>e.level))]))
log('core within',where(checks,e=>!e.reserve&&(e.hits.length||repeat(e))),where(checks,e=>!e.reserve&&e.answerEq.length))
const csv=[['Глава','Все','Общий шаблон в ≥2 главах','Choice','Проверки с резервом','Ключ в условии','Из них без choice','Пример ≥3 слов до или после решения','Пример или фрагмент теории','Можно ≤2 словами','Можно одним без choice','Скрыты разделы из 7'],
...per.map(c=>[c.ch,c.all.n,c.templateMatches,c.all.choice,c.checks.n,c.checks.leak[0],c.checks.open[0],c.checks.repeat[0],c.checks.theory[0],c.checks.short,c.checks.oneOpen,c.cut])]
writeFileSync(new URL('defects-chapters.csv',import.meta.url),'\ufeff'+csv.map(a=>a.join(';')).join('\r\n')+'\r\n')
