import type {DeepChapter} from '../../lib/course/deep-types';
import type {Navigate} from './CourseApp';
import {RomanianText} from './RomanianText';

function targetForm(id:string,text:string) {
 let match:RegExpMatchArray|null=null;
 if(id==='G.A0.01')match=text.match(/[.?]$/u);
 if(id==='G.A1.10'){
  match=text.match(/cit(?:esc|ești|ește|im|iți)(?=[\s.?!,]|$)/iu);
  if(match?.index!==undefined)return {start:match.index+3,end:match.index+match[0].length};
 }
 if(id==='G.B2.17')match=text.match(/au crescut|creșterea/iu);
 if(match?.index!==undefined)return {start:match.index,end:match.index+match[0].length};
}

export default function BookExcerpt({chapter,navigate}:{chapter:DeepChapter;navigate:Navigate}){
 const pair=chapter.contrasts[0];
 const parallel=chapter.id==='G.A0.01'||chapter.id==='G.A1.10'||chapter.id==='G.B2.17';
 const examples=parallel&&pair?[pair.left,pair.right]:chapter.examples.slice(0,1);
 return <div className="book-excerpt">
  {examples.map((example,index)=><div key={index} className="book-example">
   <p lang="ro"><RomanianText text={example.ro} emphasis={targetForm(chapter.id,example.ro)} chapterId={chapter.id} navigate={navigate}/></p>
   <p className="book-translation">{example.ru}</p>
  </div>)}
  <p className="book-example-note">{parallel&&pair?pair.why:examples[0]?.why}</p>
 </div>;
}
