/* eslint-disable -- одноразовый скрипт аудита этапа 0, запускается вручную */
const {D,A,L,E,O,B,fs,J,F,log,words,counts}=require('./comm.cjs')
const paths=fs.readdirSync(F,{recursive:true}).map(t=>t.replaceAll('\\','/')).filter(p=>p.endsWith('.json')&&!/course-language-index|visuals/.test(p))
const aux=paths.filter(p=>!/^deep\/|^lexicon\//.test(p)).map(p=>[p,fs.readFileSync(F+p,'utf8').split('\n')])
const s=JSON.stringify
const scan=p=>{
let re=new RegExp(p,'iu'),test=a=>re.test(s(a)),sel=(a,f)=>a.filter(f).map(x=>x.id)
let d=D.filter(c=>test(c)),a=sel(A,test),o=sel(O,test),lex=L.filter(x=>re.test(x.lemma+' '+x.ru))
let hit=aux.flatMap(([p,ls])=>{let i=ls.findIndex(x=>re.test(x));return i<0?[]:[p+':'+(i+1)+' '+ls[i].trim().slice(0,100)]})
return {p,lex:lex.map(x=>[x.lemma,x.id,x.theme,x.file]),a,o,hit,deep:d.map(c=>({id:c.id,t:test([c.sections,c.forms]),ex:c.examples.filter(x=>test([x.ro,x.ru])).map(x=>x.ro),task:c.exercises.filter(x=>test([x.prompt,x.context,x.answers])).map(x=>[x.id,x.answers.join('/'),x.context]),transfer:test([c.writing.prompt,c.writing.transferPrompt,c.speaking.prompt]),other:test([c.listening,c.writing.sources,c.writing.transferSources])}))}}
let out=fs.readFileSync(__dirname+'/comm-markers.txt','utf8').trim().split(/\r?\n/).map(scan)
fs.writeFileSync(__dirname+'/comm-hits.json',JSON.stringify(out))
out.forEach(({p,lex,a,o,hit,deep},i)=>log(i,p.slice(0,12),lex.slice(0,6).map(x=>x[0]).join('/'),a.slice(0,2).map(t=>t.slice(4)).join(),o.slice(0,2).join(),deep.filter(c=>c.t||c.task.length||c.transfer||c.ex.length>0).sort((a,b)=>b.task.length-a.task.length).slice(0,4).map(c=>c.id.slice(2)+'='+[+c.t,c.ex.length,c.task.length,+c.transfer].join('/')).join(' ')))
