import generated from '../../.generated/server/grading-catalog.json' with {type:'json'};
import type {EndingAnswerKey} from './ending-grading.ts';
import type {GradingCatalog} from './record-engine.ts';

type Encoded<T> = T extends Map<infer Key, infer Value> ? [Key, Value][]
  : T extends Set<infer Value> ? Value[]
  : T;
type ServerCatalog = Required<Omit<GradingCatalog, 'assertPreloaded' | 'assertReplayable' | 'contentError'>>;
type CatalogFields = Omit<ServerCatalog, 'endingCards' | 'transferPrompt'>;
type GradingData = {[Field in keyof CatalogFields]: Encoded<CatalogFields[Field]>} & {
  endingCards: (EndingAnswerKey & {id: string})[];
  transferPrompts: [string, string][];
};

// JSON inference widens tuple entries and enum values. check:bundles and the
// catalog parity tests verify the generated projection against its sources.
const data = generated as unknown as GradingData;

let cached: ServerCatalog | undefined;

export function serverCatalog(): ServerCatalog {
  if (cached) return cached;
  const transferPrompts = new Map(data.transferPrompts);
  cached = {
    examPapers: new Map(data.examPapers),
    examProfile: data.examProfile,
    examProfiles: new Map(data.examProfiles),
    studyChapters: new Map(data.studyChapters),
    exercises: new Map(data.exercises),
    lessonIds: new Set(data.lessonIds),
    wordIds: new Set(data.wordIds),
    missions: new Map(data.missions),
    lessonExercises: new Map(data.lessonExercises),
    productionCriteria: new Map(data.productionCriteria),
    wordRecall: new Map(data.wordRecall),
    writingTasks: new Map(data.writingTasks),
    checkpointIds: new Set(data.checkpointIds),
    endingCards: new Map(data.endingCards.map(card => [card.id, card])),
    transferPrompt: id => transferPrompts.get(id),
  };
  return cached;
}
