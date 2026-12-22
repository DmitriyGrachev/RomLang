import type {StudyEvidence} from './deep-types.ts';
import type {ExamSession} from './exam-types.ts';
import type {LexLevel, LexTheme} from './lexicon.ts';
import type {DailyMinutes} from './daily-event.ts';
import type {WorkbookRecord} from './workbook-record.ts';
export type Level = 'A1'|'A2'|'B1'|'B2';
export type Example = {ro:string;ru:string};
export type ExerciseItem = {id:string;type:'choice'|'gap'|'order'|'read';prompt:string;answers:string[];strictSpelling?:boolean;choices?:string[];tokens?:string[];text?:string;explanation:string;hint:string;tag:string;skill:'grammar'|'reading'|'listening'};
export type Production = {prompt:string;checklist:string[];model:string};
export type Lesson = {id:string;shortTitle:string;goal:string;core:string;detail:string[];comparison:string;examples:Example[];sheet:{title:string;formula:string;rows:string[][];notes:string[]};exercises:ExerciseItem[];production:Production};
export type WordEntry = {id:string;word:string;stress:string;ru:string;en:string;pos:string;forms:string;examples:Example[];productive:string;lessonId:string;moduleId:string;level?:LexLevel;theme?:LexTheme;lexGrammar?:string;lexLemma?:string;lexiconId?:string;lexNote?:string;lexTranslation?:string;lexExample?:Example};
export type Checkpoint = {id:string;moduleId:string;exercises:ExerciseItem[];production:Production};
export type MissionOption = {text:string;next:string;feedback:string;good:boolean};
export type MissionVariant = {setting:string;goal:string;nodes:{id:string;speaker:string;ro:string;ru:string;options:MissionOption[]}[]};
export type Mission = {id:string;moduleId:string;title:string;variants:MissionVariant[]};
export type LevelContent = {level:Level;lessons:Lesson[];dictionary:WordEntry[];checkpoints:Checkpoint[];missions:Mission[]};
export type Module = {id:string;level:string;title:string;lessons:{id:string;title:string;prerequisites:string[];cheat_sheet_id:string}[];outcome:string;sheet:string;vocab:string;mission:string;checkpoint_id:string;lexical_coverage:{domains:string;seed:string;patterns:string[]}};
export type Grade = {correct:boolean;spelling:boolean;canonical:string};
export type WordReviewMode = 'recognition'|'recall';
export type WordRecallItem = {wordId:string;prompt:string;answers:string[];note:string;hint?:string};
export type PracticeTopic = {id:string;title:string;explanation:string;examples:Example[];words:{ro:string;ru:string}[];exercises:ExerciseItem[]};
export type WordAttempt = {wordId:string;mode:WordReviewMode;answer:string;correct:boolean;spelling:boolean;canonical:string;assisted:boolean;source:'self'|'checked';at:string};
export type WordReviewState = {
  due: string;
  streak: number;
  lastAt: string;
  attempts: number;
  lastIndependentCheck?: {at: string; correct: boolean};
};
export type CustomCard = {id:string;ro:string;ru:string;example:string;deleted:boolean};
export type WritingScenario = 'main'|'transfer';
export type WritingDraft = {text:string;criteria:number[]};
export type WritingRecord = WritingDraft&{scenario:WritingScenario;drafts:Partial<Record<WritingScenario,WritingDraft>>;modelViewed:boolean;revisions:{id:string;at:string;scenario:WritingScenario;text:string;criteria:number[];modelViewed:boolean}[]};
export type DialoguePayload = {
  dialogueId: string;
  chapterId: string;
  step: 1 | 2 | 3 | 4;
  ok: boolean;
};

export type LearningEvent = {id:string;type:'workbook'|'dialogue'|'study'|'exam'|'attempt'|'assist'|'draft'|'cursor'|'finish'|'word'|'wordReview'|'endingReview'|'note'|'preference'|'production'|'mission'|'realLife'|'report'|'customCard'|'writing'|'checkpointExposure'|'wordExposure';at:string;payload:Record<string,unknown>};
export type Attempt = {exerciseId:string;answer:string;correct:boolean;spelling:boolean;assisted:boolean;at:string;tag:string;skill:string};
export type Snapshot = {
  dialogues?: Record<string, DialoguePayload & {at: string; completedAt?: string}>;
  // Compact history: Bucharest day -> dialogue|step -> answer times in milliseconds.
  dialogueActivity?: Record<string, Record<string, number[]>>;
  // Answer times by Bucharest day. Older days retain only their date.
  endingActivity?: Record<string, number[]>;
  /** Workbook lessons by ID. They never count towards mastery. */
  workbook?: Record<string, WorkbookRecord>;
  // The same compact form as endingActivity.
  workbookActivity?: Record<string, number[]>;
  exams:Record<string,ExamSession>;study:StudyEvidence[];checkpointExposures:Record<string,string>;wordExposures:Record<string,number>;customCards:Record<string,CustomCard>;writing:Record<string,WritingRecord>;events:LearningEvent[];attempts:Record<string,Attempt[]>;wordAttempts:Record<string,WordAttempt[]>;wordReviews:Record<string,WordReviewState>;endingReviews:Record<string,WordReviewState & {lastHelpAt?:number}>;drafts:Record<string,string>;cursors:Record<string,number>;productions:Record<string,{text:string;criteria:number[];modelViewed:boolean;spoken?:boolean}>;completed:Record<string,string>;savedWords:string[];wordContexts:Record<string,{ro:string;ru:string}>;notes:Record<string,string>;preferences:{minutes:60|75|90;level:Level;dailyTarget?:5|10|15;route?:'fast'|'full';dailyMinutes?:DailyMinutes};missions:Record<string,{at:string;good:number;total:number;variant:number;mode?:string;assisted?:boolean}>;realLife:Record<string,string>;xp:number;assistance:Record<string,boolean>;reviews:Record<string,{due:string;streak:number}>};
export type TheorySupplement={lessonId:string;title:string;sections:{title:string;body:string[];examples:Example[]}[];pitfalls:{wrong:string;right:string;why:string}[];decisionGuide:string[];sheetRows:string[][];sources:{title:string;url:string}[]};
export type LessonAudit={lessonId:string;status:'reviewed'|'expanded';findings:string;coverage:string[]};
export type LifeUnit={id:string;level:Level;domain:string;title:string;anchorLessonId:string;prerequisites:string[];goal:string;fictionNote:string;theory:{brief?:{core:string;examples:Example[]};core:string;detail:string[];comparison:string;examples:Example[];mistakes:{wrong:string;right:string;why:string}[];sheet:Lesson['sheet']};words:Example[];phrases:Example[];dialogues?:{title:string;turns:(Example&{speaker:string})[]}[];exercises:ExerciseItem[];transfer:Production};
export type WritingTask={id:string;title:string;prompt:string;targetWords:[number,number];plan:string[];model:string;annotations:string[];rubric:{criterion:string;description:string}[];transferPrompt:string};
export type ExamB2={title:string;scopeNote:string;sources:{title:string;url:string}[];reading:{id:string;title:string;text:string;questions:ExerciseItem[]}[];grammar:ExerciseItem[];writing:WritingTask[];speaking:{id:string;title:string;prompt:string;followUps:string[];rubric:string[]}[];readiness:{skill:string;canDo:string;lessonIds:string[];practiceIds:string[];externalRequired:boolean;note:string}[]};
export type LifeContent={level:Level;units:LifeUnit[];theory?:TheorySupplement[];audit?:LessonAudit[]};
