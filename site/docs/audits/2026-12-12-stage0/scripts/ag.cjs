/* eslint-disable -- одноразовый скрипт аудита этапа 0, запускается вручную */
const fs=require("fs"),dir="site/content/",read=f=>fs.readFileSync(dir+f,"utf8"),J=JSON.stringify,cc=['A0','A1','A2','B1','B2'].flatMap(l=>JSON.parse(read("deep/"+l+".json"))),[m,...args]=process.argv.slice(2),short=c=>c.id.slice(2).replace(".",""),ex=c=>[...c.examples,...c.contrasts.flatMap(x=>[x.left,x.right])],xs=c=>c.exercises,trans=c=>[c.writing.prompt,c.writing.transferPrompt,c.speaking.prompt,c.speaking.transferPrompt,c.listening.transferQuestions],out=console.log;
const groups=c=>({t:[...c.sections.flatMap(s=>s.body),...c.forms.map(J)],e:ex(c).map(x=>x.ro),x:xs(c).map(x=>x.id.slice(8)+" "+(x.answers?.[0]||"")+" "+x.prompt+" "+x.context+" "+x.explanation),w:trans(c).map(J),v:[J([c.objectives,c.pitfalls,c.vocabulary,c.listening.script])]});
if(m=='find'){let re=new RegExp(args[0],'iu');for(let c of cc) for(let [k,ar] of Object.entries(groups(c)))if((args[1]||"texwv").includes(k))for(let v of ar.filter(Boolean)){let i=v.search(re);if(i>=0)out(short(c),k,(k=='x'?v.split(' ')[0]+' ':''),v.slice(Math.max(0,i-42),i+65))}}
if(m=='see')for(let c of cc)if(new RegExp('^('+args[0]+')$').test(short(c))){out(short(c));for(let l of (args[1]||"txew")){if(l=='x')for(let mo of ["practice","control","retention"])out(mo[0],xs(c).filter(x=>x.mode==mo).map(x=>x.id.slice(8+mo.length+1).replace(/^0/,'')+':'+(x.answers?.[0]||'?').slice(0,42)).join(' '));if(l=='e')out(c.examples.map(x=>x.ro).join('/'));if(l=='t')out(c.forms.map(x=>x.title).join('/'));if(l=='w')out(trans(c).slice(0,2).join(' '));if(l=='o')out(c.objectives.map(x=>x.label).join('/'));if(l=='a')out(xs(c).map(x=>x.id.slice(8)+' '+x.prompt+' '+(x.answers?.[0]||'')).join('\n'))}}
if(m=='short')for(let c of cc)if(new RegExp('^('+args[0]+')$').test(short(c))){out(short(c),c.forms.map(x=>x.title.slice(0,32)).join('/'),c.writing.prompt.slice(0,89));for(let mo of ["practice","control","retention"])out(xs(c).filter(x=>x.mode==mo&&x.kind!='explain').map(x=>x.id.slice(8+mo.length+1).replace(/^0/,'').replace(/o(\d)\./,'$1').replace('lectura-aplicata','L')+':'+(x.answers?.[0]||'?').slice(0,23)).join(' '))}
if(m=='mini')for(let c of cc)if(new RegExp('^('+args[0]+')$').test(short(c)))out(short(c),c.objectives.map(x=>x.label.slice(0,19)).join('/'),...['practice','control','retention'].map(mo=>xs(c).filter(x=>x.mode==mo&&x.kind!='explain'&&(mo!='practice'||x.id.endsWith('1')||x.id.endsWith('3'))).map(x=>x.id.slice(8+mo.length+1).replace(/^0/,'').replace(/o(\d)\./,'$1').replace('lectura-aplicata','L')+':'+(x.answers?.[0]||'?').slice(0,17)).join(' ')))
if(m=='ans')for(let c of cc){for(let x of xs(c)) if(new RegExp(args[0],'iu').test((x.answers||[]).join(' ')))out(x.id.slice(2),x.answers.join('/').slice(0,125))}
if(m=='d')for(let c of cc)if(new RegExp('^('+args[0]+')$').test(short(c)))for(let v of groups(c).t)if(new RegExp(args[1],'iu').test(v))out(short(c),v.slice(0,620))
if(m=='scan'||m=='make'){
const files=fs.readdirSync(dir,{recursive:true}).map(f=>f.replaceAll('\\','/')).filter(f=>f.endsWith(".json")&&/^(lexicon\/|academy\/|exams\/|[AB][12]\.|depth-|life-|coverage\/[AB]|deep\/[AB]|theory-|practice-|academic-|[AB][12]-)/.test(f)),sets={lemma:[],lex:[],extra:[],cov:[],deep:[]},cache=__dirname+'/a-index.json';
let rows=fs.readFileSync(__dirname+'/a-rows.txt','utf8').trim().split(/\r?\n/).filter(Boolean),section='',all=[],i=0;
if(m=='scan'){
 for(let f of files){let lines=read(f).split('\n'),key='';for(let j=0;j<lines.length;j++){
 let l=lines[j],mm=l.match(/^\s*"([^"]+)":/);if(mm)key=mm[1];
 if(/^(id|sourceIds|objectiveId|familyId|level|stress|alsoIds|mode|kind|legacyLessonIds|academyIds|pos|theme)$/.test(key)&&l.length<130)continue;
 let t=l.replace(/"[^"]+":\s*/g,' ').replace(/\\n/g,' ').trim();if(!/\p{L}/u.test(t))continue;
 let group=f.startsWith('deep/')?'deep':f.startsWith('coverage/')?'cov':f.startsWith('lexicon/')?key=='lemma'?'lemma':'lex':'extra';
 sets[group].push([f,j+1,t,key]);
 }}
 for(let a of Object.values(sets))a.sort((x,y)=>(x[0].includes('cards-')?1:0)-(y[0].includes('cards-')?1:0)||x[2].length-y[2].length);
 for(let [k,a] of Object.entries(sets)){let s='',ix=[];for(let v of a){ix.push(s.length);s+=v[2]+'\n'}sets[k]={s,ix,a}}
}
let index=m=='make'?JSON.parse(fs.readFileSync(cache)): {};
for(let line of rows){if(line[0]=='#'){section=line.slice(1);continue}
let [left,pattern,chs,flags,ids,issue,fix]=line.split(';'),level=left.slice(0,2),prio=left.split(' ')[0][2],topic=left.slice(left.indexOf(' ')+1),chap=chs.split(',').map(p=>cc.find(c=>short(c)==p)),id='A'+String(++i).padStart(3,'0'),re=new RegExp('(?<![\\p{L}])(?:'+pattern+')(?![\\p{L}])','iu');
if(m=='scan'){let hits={};for(let [k,{s,ix,a}] of Object.entries(sets)){
let g=new RegExp(re.source,'giu'),n=0,arr=[],seen=new Set();for(let x of s.matchAll(g)){let lo=0,hi=a.length;while(hi-lo>1){let mid=(lo+hi)>>1;if(ix[mid]>x.index)hi=mid;else lo=mid}let [f,j,t,key]=a[lo];if(seen.has(t))continue;seen.add(t);let off=x.index-ix[lo];if(arr.length<8)arr.push([f+':'+j,t.slice(Math.max(0,off-27),off+x[0].length+32),key]);n++;if(n>=30)break}hits[k]={n,arr}}index[pattern]=hits;continue}
let h=index[pattern];if(!h)throw Error(pattern);
let examples=[...new Set(chap.flatMap(c=>ex(c)).filter(x=>x.ru&&re.test(x.ro)).map(x=>x.ro))];
let exercises=ids.split(' ').map((code,j)=>{if(code=='-')return null;let [cid,s]=code.replace('~','').includes(':')?code.replace('~','').split(':'):[chs.split(',')[0],code.replace('~','')],mode=['practice','control','retention'][j],c=cc.find(c=>short(c)==cid),suffix=s==='L'?'lectura-aplicata':/^\d+$/.test(s)?/^(B1|A2)/.test(cid)?'o'+s[0]+'.'+s[1]:s.padStart(2,'0'):s;
let x=xs(c).find(z=>z.id==c.id+'.'+mode+'.'+suffix);if(!x)out('BAD',id,topic,cid,mode,suffix);return x})
all.push({id,section,level,topic,prio,issue,fix,flags,chap,examples,h,exercises,ids,pattern,re})}
if(m=='scan'){fs.writeFileSync(cache,J(index));out('rows',i,'files',files.length);return}
require(args.length ? './audit.cjs':'./ag-output.cjs')(all)
}
if(m=='prompt') for(let c of cc) for(let x of xs(c)) if(new RegExp(args[0],'iu').test(short(c)+'.'+x.id.slice(8))||x.caseSensitive||x.punctuationSensitive)out(short(c),x.id.slice(8),x.caseSensitive||'',x.punctuationSensitive||'',x.prompt.slice(-125),x.answers?.slice(0,3))
