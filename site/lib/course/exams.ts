import v1 from '../../content/exams/v1.json' with {type:'json'};
import reserveV1 from '../../content/exams/reserve-v1.json' with {type:'json'};
import writtenMaterial from '../../content/exams/written-v2.json' with {type:'json'};
import type {ExamPaper,ExamProfile} from './exam-types.ts';
const legacyPapers=[...v1,...reserveV1] as unknown as ExamPaper[];
const fullProfile:ExamProfile={
 id:'roexam-b2',version:'2026-10-29',checkedAt:'2026-10-29',provider:'UBB–ICR / RoExam B2 — рабочий ориентир',
 parts:[{id:'listening',title:'Аудирование',minutes:30,points:20},{id:'reading',title:'Чтение',minutes:55,points:20},{id:'language',title:'Грамматика и лексика',minutes:45,points:20},{id:'writing',title:'Письмо',minutes:60,points:20},{id:'speaking',title:'Речь',minutes:20,points:20}],
 sources:[{title:'Структура, задания и рекомендованное время',url:'https://roexam.com/prezentare-examen-b2/'},{title:'Официальный образец, аудио и ключ',url:'https://roexam.com/model-de-examen-b2/'},{title:'Примеры оценки письма',url:'https://roexam.com/exemple-evaluare-scriere-b2/'},{title:'Примеры оценки устной речи',url:'https://roexam.com/exemple-evaluare-vorbire-b2/'}],
 officialPass:null,internalTarget:{total:80,component:14,papers:2},
 audioNote:'В авторских вариантах используется синтетическая озвучка. Два воспроизведения в режиме с таймером — правило этой тренировки. Условия реального экзамена, включая правила аудио и порог прохождения, нужно уточнить у выбранного центра.'
};

export const examProfile:ExamProfile={
 id:'roexam-b2-written',version:'2026-11-23-written',checkedAt:'2026-11-23',provider:'RoExam B2 · письменные компоненты',
 parts:fullProfile.parts.filter(p=>p.id==='reading'||p.id==='language'||p.id==='writing'),
 sources:fullProfile.sources.slice(0,3),officialPass:null,
 internalTarget:{total:48,component:14,papers:2},audioNote:''
};

function writtenEdition(original:ExamPaper):ExamPaper{
 const paper=structuredClone(original);
 const edition=writtenMaterial[paper.id as keyof typeof writtenMaterial];
 paper.version='2.0.0';
 paper.profileVersion=examProfile.version;
 paper.balancedChoices=true;
 paper.listening=[];
 paper.speaking=[];
 paper.writing=paper.writing.map((task,i)=>({...task,...edition.writing[i]}));

 const reconstruction=paper.reading[2];
 const [instruction,...oldBank]=reconstruction.instructions.split('\n');
 const labels='ABCDEFGH';
 const fragments=oldBank.map(line=>line.slice(3));
 fragments.splice(6,2,...edition.distractors);
 reconstruction.instructions=[instruction,...edition.fragments.map((oldLabel,i)=>labels[i]+'. '+fragments[labels.indexOf(oldLabel)])].join('\n');
 for(const item of reconstruction.items){
  item.answers=item.answers.map(old=>labels[edition.fragments.indexOf(old)]);
  item.explanation=item.explanation.replace('aceste observations','aceste observații');
 }

 const purpose=paper.language[2].items[0];
 if(purpose.answers.includes('pentru'))purpose.answers.push('cu scopul de','în scopul de','cu intenția de');
 // The bank is displayed separately from its source paragraph, in alphabetical order.
 const vocabulary=paper.language[4];
 const bank=vocabulary.items.map(item=>item.answers[0]).sort((a,b)=>a.localeCompare(b,'ro'));
 vocabulary.instructions='Folosiți fiecare cuvânt o singură dată: '+bank.join(', ')+'.';
 return paper;
}
export const examPapers=legacyPapers.map(writtenEdition);
// A standalone vocabulary block from the guided paper, never from a reserve.
export const examSample = examPapers.find(paper => paper.kind === 'guided')!.language[3];
export const fullExamProfile:ExamProfile={...fullProfile,version:'2026-11-23-full',checkedAt:'2026-11-23'};
export const fullExamPapers=examPapers.map((paper,i)=>({...paper,
 version:'2.0.0-full',profileVersion:fullExamProfile.version,
 listening:legacyPapers[i].listening,speaking:legacyPapers[i].speaking
}));
// Both the paper and its profile are versioned. Revalidating old events uses their original edition.
export const examPaperRegistry=new Map(
 [...legacyPapers.map(paper=>({...paper,profileVersion:fullProfile.version})),...examPapers,...fullExamPapers]
 .map(p=>[p.id+'@'+p.version,p])
);
export const examPaperMap=new Map(examPapers.map(p=>[p.id,p]));
export const examProfileRegistry=new Map([fullProfile,examProfile,fullExamProfile].map(p=>[p.version,p]));
