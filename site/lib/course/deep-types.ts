export type StudyLevel = 'A0' | 'A1' | 'A2' | 'B1' | 'B2';
export type StudySkill = 'grammar' | 'reading' | 'listening' | 'writing' | 'speaking';
export type DeepExample = {ro:string;ru:string;why:string};
export type DeepObjective = {id:string;label:string;skill:StudySkill};
export type PhraseTemplate = 'T1' | 'T2' | 'T3' | 'T4' | 'T5' | 'T6' | 'T7';
export type DeepExercise = {
 id:string; objectiveId:string; familyId:string;
 mode:'practice'|'control'|'retention';
 kind:'choice'|'gap'|'transform'|'edit'|'explain';
 prompt:string; context?:string; answers:string[]; choices?:string[];
 template?:PhraseTemplate;
 audio?:string;
 tokens?:string[];
 choicesInRomanian?:boolean;
 acceptMissingMarks?:boolean;
 /** Translation of visible task text only; gaps and hidden answers stay hidden. */
 translation?:string;
 recovery?:boolean;
 /** First practice series containing this exercise. Original items belong to series 1. */
 practiceRevision?:number;
 /** First schedule for this exercise, including delayed-pool membership. */
 sinceSchedulePolicy?:number;
 caseSensitive?:boolean;punctuationSensitive?:boolean;
 explanation:string; hint:string;
};
export type StudyRubric = {key:string;label:string;description:string};
export type WritingSource = {
 title:string; author:string; text?:string; headers?:string[]; rows?:string[][]; url?:string;
};
type SpeakingReply = {button: string; text: string; prompt: string};
type ScriptPace = 'slow' | 'normal' | 'brisk';
export type ListeningQuestion = {
 focus?: 'gist' | 'detail' | 'reason' | 'stance' | 'inference' | 'speaker' | 'condition' | 'result' | 'place' | 'time' | 'object';
 evidence?: string[];
 prompt: string;
 answers: string[];
 explanation: string;
 frames?: string[];
 format?: 'short' | 'full';
};

/** Экран короткой теории. Полный текст темы остаётся в sections. */
export type BriefScreen = {
  /** Раздел, вместо которого в уроке показан экран. ID и порядок шагов урока не меняются. */
  section: DeepChapter['sections'][number]['key'];
  /** Где искать полное объяснение, если его раздел отличается от позиции в уроке. */
  readingSection?: DeepChapter['sections'][number]['key'];
  /** Задания, которые нельзя решить без этого экрана, без ID главы: practice.01, control.04. */
  tasks: string[];
  title: string;
  text?: string[];
  lines?: {ro: string; ru: string; note?: string}[];
  table?: {headers: string[]; rows: string[][]};
  mistakes?: {wrong: string; right: string; why: string}[];
};
export type DeepChapter = {
 /** Короткая теория для урока. Если поля нет, урок показывает sections. */
 brief?: BriefScreen[];
 editionIndex?: import('./editions.ts').EditionIndex;
 profile?:'phrase';
 soundChapterId?:string;
 grammarChapterId?:string;
 /** Minimum schedule for all tasks in a new chapter, including recovery. */
 sinceSchedulePolicy?:number;
 id:string;level:StudyLevel;strand:string;title:string;summary:string;
 prerequisites:string[];legacyLessonIds:string[];academyIds:string[];
 vocabulary?:{ro:string;ru:string;note?:string}[];
 objectives:DeepObjective[];
 sections:{key:'meaning'|'formation'|'usage'|'contrasts'|'limits'|'interference'|'depth';title:string;body:string[]}[];
 forms:{title:string;headers:string[];rows:string[][];note:string}[];
 examples:DeepExample[];
 contrasts:{left:DeepExample;right:DeepExample;why:string}[];
 pitfalls:{wrong:string;right:string;why:string}[];
 selfExplanation:string[];
 articleCheck?: {
   title: string;
   author: string;
   paragraphs: string[];
   questions: string[];
   model: string;
   explanation: string;
 };
 exercises:DeepExercise[];
 writing:{prompt:string;transferPrompt:string;targetWords:[number,number];plan:string[];rubric:StudyRubric[];
   transferLabel?:string;
   sources?:WritingSource[];transferSources?:WritingSource[];transferPlan?:string[];transferRubric?:StudyRubric[];transferTargetWords?:[number,number]};
 ruleReferences?:{title:string;url:string;note:string}[];
 speaking:{prompt:string;followUps:string[];rubric:StudyRubric[];
   reply?:SpeakingReply; secondReply?:SpeakingReply; model?:string; partnerCard?:string};
 listening:{title:string;script:string;transferScript:string;questions:ListeningQuestion[];transferQuestions:ListeningQuestion[];
   pace?:ScriptPace; transferPace?:ScriptPace;
   lecture?:{prompt: string; keywords: string[]; outline: string[]}};
 sourceIds:string[];
};
export type StudyIssue={category:'spelling'|'form'|'syntax'|'vocabulary'|'cohesion'|'register';fragment:string;correction:string;why:string};
export type StudyEvaluation = {source:'self'|'teacher-reported';scores:Record<string,number>;comment:string;issues?:StudyIssue[]};
export type StudyEvidence = {
 rules?: number;
 edition?: number;
 id:string;at:string;chapterId:string;chapterVersion:string;
 action:'view'|'read'|'help'|'attempt'|'draft'|'writing'|'speaking'|'listening'|'review'|'feedback';
 viewIntent?:'reference'|'study';studyIntent?:'review';reassessment?:boolean;
 /** Exposure follows the recording even when only its questions change. */
 scriptEdition?:number;
 /** Practice series in use when this answer was recorded. Older receipts omit it. */
 practiceRevision?:number;
 /** Missing on attempts accepted before due dates were enforced. */
 schedulePolicy?:number;
 /** Assistance explicitly requested for this submission, before merging hint history. */
 explicitHelp?:boolean;
 /** The exercise was presented as training. Sync may never promote it. */
 intent?:'training';
 exerciseId?:string;objectiveId?:string;familyId?:string;mode?:string;
 answer?:string;prompt?:string;assisted:boolean;status?:'correct'|'spelling'|'incorrect'|'pending'|'submitted';
 skill:StudySkill;score?:number;total?:number;scenario?:'main'|'transfer';canonical?:string;
 evaluation?:StudyEvaluation;targetId?:string;novel?:boolean;recordingId?:string;
};
