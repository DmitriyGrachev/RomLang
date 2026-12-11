/* eslint-disable -- одноразовый скрипт аудита этапа 0, запускается вручную */
const {D,A,L,E,O,B,fs,J,F,log,words,counts}=require('./comm.cjs')
const file=n=>__dirname+'/comm-'+n,read=n=>fs.readFileSync(file(n),'utf8')
let data=read('rows.txt').trim().split(/\r?\n/),cache={},err=0,sections=[],tot=[],priority=[]
function ref(path,id){let p=path+'.json',s=cache[p]??=fs.readFileSync(F+p,'utf8').split('\n'),i=s.findIndex(l=>l.includes('"id": "'+id+'"'));if(i<0){log('missing',path,id);err++;return id}return p+':'+(i+1)}
let current,labels=['ПОЛНО','ЧАСТИЧНО','УПОМИНАНИЕ','НЕТ']
for(let line of data){
if(!line.trim())continue
if(line.startsWith('[')){current={k:line[1],name:line.slice(3),rows:[],stats:[0,0,0,0]};sections.push(current);continue}
let [lev,name,lemma,flags,type,evid,gap,fix]=line.split('|')
let id=current.k+String(current.rows.length+1).padStart(2,'0')
if(flags?.length!==7||!evid||!type||!name||!lev){log('bad',id,line);err++;continue}
let st=Number(type[0]),pri=type[1]?'P'+type[1]:'—'
if(!st){gap='—';fix='Сохранить действующий цикл'}
let l=L.find(x=>x.lemma===lemma.replace(/^~/,'')),ll=lemma==='-'?'0':lemma.startsWith('~')?'1':'2'
if(!l&&ll!=='0'){log('lex',id,lemma);err++}
let links=[]
if(l)links.push(l.lemma+' · '+l.theme+' ('+ref('lexicon/'+l.file.slice(0,-5),l.id)+')')
let e=evid.replace(/@([AB]\d\.\d\d)(?:\.(r[12]|write))?/g,(_,n,w)=>{let item='ACA.'+n+(w?'.'+w:'');return item+' ('+ref('academy/'+n.slice(0,2),item)+')'}).replace(/#([AB]\d\.\d\d|LIFE\.[AB]\d\.[A-Z]+)/g,(_,n)=>{let path=n.startsWith('LIFE')?'life-'+n.slice(5,7):(Number(n.slice(-2))>24?'depth-':'')+n.slice(0,2);return n+' ('+ref(path,n)+')'}).replace(/\{([AB]\d\.\d\d)([^}]*)\}/g,(_,n,rest)=>{let c=D.find(x=>x.id==='G.'+n);let ids=rest.trim().split(' ').filter(Boolean).map(t=>{if(/^[pcr]\d+$/.test(t)){let ex=c.exercises.filter(x=>x.mode.startsWith(t[0]))[Number(t.slice(1))-1];if(!ex){log('ex',id,t);err++;return t}return ex.id.slice(8)}return t});return c.id+' ('+ref('deep/'+c.level,c.id)+') '+ids.join(', ')})
links.push(e)
let cells=[id,lev,name,...(ll+flags).split('').map(v=>['❌','🟡','✅'][v]),labels[st],links.join(' · '),gap,fix,pri]
if(cells.some(x=>!x)){log('bad cells',line);err++}
current.rows.push('| '+cells.join(' | ')+' |');current.stats[st]++;tot.push(cells);if(pri==='P1')priority.push(id+' '+name)
}
let header='| ID | Уровень | Тема | Словарь | Доп. | Объясн. | Примеры | Практика | Контроль | Отлож. | Перенос | Статус | Доказательства | Недостаток | Способ устранения | Приоритет |\n|'+'---|'.repeat(16)
let sums=['| Раздел | Всего | '+labels.join(' | ')+' |','|---|---:|---:|---:|---:|---:|',...sections.map(s=>'| '+[s.name,s.rows.length,...s.stats].join(' | ')+' |'),'| Всего | '+[tot.length,...labels.map((_,i)=>sections.reduce((n,s)=>n+s.stats[i],0))].join(' | ')+' |'].join('\n')
log(sums,priority)
if(!err&&fs.existsSync(file('intro.md')))fs.writeFileSync(__dirname+'/matrix-communication.md',read('intro.md').replace('%%',sums)+'\n\n'+sections.map(s=>'## '+s.name+'\n\n'+header+'\n'+s.rows.join('\n')).join('\n\n')+'\n\n'+read('end.md')+'\n')
