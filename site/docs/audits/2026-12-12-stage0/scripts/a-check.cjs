/* eslint-disable -- одноразовый скрипт аудита этапа 0, запускается вручную */
let fs=require('fs'),p=__dirname+'/matrix-grammar.md',raw=fs.readFileSync(p,'utf8'),ls=raw.split('\n').filter(l=>/^\| A\d{3} /.test(l)),m=new Map(),cnt=0,ct=0,loaded={},seen=new Set(),probs=[]
for(let l of ['A0','A1','A2','B1','B2']) for(let c of JSON.parse(fs.readFileSync('site/content/deep/'+l+'.json')))for(let x of c.exercises)m.set(x.id,x)
for(let line of ls){
let vals=line.split('|').slice(1,-1).map(t=>t.trim())
if(vals.length!==16||new Set(vals.slice(3,11)).size>3||!vals.slice(3,11).every(k=>['✅','🟡','❌'].includes(k)))probs.push(vals[0]+' width')
if(seen.has(vals[0]))probs.push('duplicate')
seen.add(vals[0])
if(vals[11]!='ПОЛНО'&&vals.slice(13).some(k=>!k||k=='—'))probs.push(vals[0]+' gap')
for(let z of line.matchAll(/([A-Za-z0-9._/-]+\.json):(\d+)/g)){let f=z[1];loaded[f]??=fs.readFileSync('site/content/'+f,'utf8').split('\n');if(!loaded[f][Number(z[2])-1]?.trim())probs.push(vals[0]+' '+z[0]);cnt++}
for(let z of line.matchAll(/G\.[AB][012]\.\d\d\.(?:practice|control|retention)\.[\w.-]+/g)){if(!m.has(z[0]))probs.push(z[0]);ct++}
for(let [i,k] of ['practice','control','retention'].entries())if(vals[7+i]!='❌'&&!vals[12].includes('.'+k+'.'))probs.push(vals[0]+' '+k)
if(vals[11]=='ПОЛНО'&&!vals.slice(5,11).every(t=>t=='✅'))probs.push(vals[0]+' state')
}
console.log('Rows',ls.length,'lines',cnt,'tasks',ct,'errors',probs)
if(probs.length||ls.length!==299)process.exitCode=1
