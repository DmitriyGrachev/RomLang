import type {Level,ExerciseItem,Example,WritingTask} from './types.ts';

export type AcademyWord = {ro:string;ru:string;forms:string;example:Example;answers:string[]};
export type WorkshopSource = {
 title:string;
 byline:string;
 text?:string;
 table?:{columns:string[];rows:string[][]};
};
export type AcademyReading = {id:string;title:string;genre:string;text:string;materials?:WorkshopSource[];glossary:Example[];questions:ExerciseItem[]};
export type WritingBenchmark = {label:string;text:string;comment:string};
export type WorkshopTask = WritingTask & {
 revisionFocus?:string[];
 sources?:WorkshopSource[];
 transferSources?:WorkshopSource[];
 transferRubric?:WritingTask['rubric'];
 promptRu?:string;
 transferPromptRu?:string;
 benchmarks?:WritingBenchmark[];
 transferBenchmarks?:WritingBenchmark[];
 ratingBands?:[string,string,string][];
};
export type AcademyWriting = WorkshopTask & {revisionFocus:string[]};
export type AcademyUnit={id:string;level:Level;title:string;domain:string;goals:string[];prerequisites:string[];grammar:string;sections:{title:string;body:string[];examples:Example[]}[];pitfalls:{wrong:string;right:string;why:string}[];words:AcademyWord[];readings:AcademyReading[];exercises:ExerciseItem[];writing:AcademyWriting;checkpoint:ExerciseItem[];sourceIds:string[]};
