import type {LexEntry} from './lexicon.ts';
import lexA0 from '../../content/lexicon/A0.json' with {type:'json'};
import lexA1 from '../../content/lexicon/A1.json' with {type:'json'};
import lexA2 from '../../content/lexicon/A2.json' with {type:'json'};
import lexB1 from '../../content/lexicon/B1.json' with {type:'json'};
import lexB2 from '../../content/lexicon/B2.json' with {type:'json'};
import lexA0Batch01 from '../../content/lexicon/A0-01.json' with {type:'json'};
import lexA0Batch02 from '../../content/lexicon/A0-02.json' with {type:'json'};
import lexA0Batch03 from '../../content/lexicon/A0-03.json' with {type:'json'};
import lexA1Batch01 from '../../content/lexicon/A1-01.json' with {type:'json'};
import lexA1Batch02 from '../../content/lexicon/A1-02.json' with {type:'json'};
import lexA1Batch03 from '../../content/lexicon/A1-03.json' with {type:'json'};
import lexA1Batch04 from '../../content/lexicon/A1-04.json' with {type:'json'};
import lexA1Batch05 from '../../content/lexicon/A1-05.json' with {type:'json'};
import lexA1Batch06 from '../../content/lexicon/A1-06.json' with {type:'json'};
import lexA2Batch01 from '../../content/lexicon/A2-01.json' with {type:'json'};
import lexA2Batch02 from '../../content/lexicon/A2-02.json' with {type:'json'};
import lexA2Batch03 from '../../content/lexicon/A2-03.json' with {type:'json'};
import lexA2Batch04 from '../../content/lexicon/A2-04.json' with {type:'json'};
import lexA2Batch05 from '../../content/lexicon/A2-05.json' with {type:'json'};
import lexA2Batch06 from '../../content/lexicon/A2-06.json' with {type:'json'};
import lexA2Batch07 from '../../content/lexicon/A2-07.json' with {type:'json'};
import lexA2Batch08 from '../../content/lexicon/A2-08.json' with {type:'json'};
import lexB1Batch01 from '../../content/lexicon/B1-01.json' with {type:'json'};
import lexB1Batch02 from '../../content/lexicon/B1-02.json' with {type:'json'};
import lexB1Batch03 from '../../content/lexicon/B1-03.json' with {type:'json'};
import lexB1Batch04 from '../../content/lexicon/B1-04.json' with {type:'json'};
import lexB1Batch05 from '../../content/lexicon/B1-05.json' with {type:'json'};
import lexB1Batch06 from '../../content/lexicon/B1-06.json' with {type:'json'};
import lexB1Batch07 from '../../content/lexicon/B1-07.json' with {type:'json'};
import lexB1Batch08 from '../../content/lexicon/B1-08.json' with {type:'json'};
import lexB1Batch09 from '../../content/lexicon/B1-09.json' with {type:'json'};
import lexB1Batch10 from '../../content/lexicon/B1-10.json' with {type:'json'};
import lexB2Batch01 from '../../content/lexicon/B2-01.json' with {type:'json'};
import lexB2Batch02 from '../../content/lexicon/B2-02.json' with {type:'json'};
import lexB2Batch03 from '../../content/lexicon/B2-03.json' with {type:'json'};
import lexB2Batch04 from '../../content/lexicon/B2-04.json' with {type:'json'};
import lexB2Batch05 from '../../content/lexicon/B2-05.json' with {type:'json'};
import lexB2Batch06 from '../../content/lexicon/B2-06.json' with {type:'json'};
import lexB2Batch07 from '../../content/lexicon/B2-07.json' with {type:'json'};
import lexB2Batch08 from '../../content/lexicon/B2-08.json' with {type:'json'};
import cards01 from '../../content/lexicon/cards-01.json' with {type:'json'};
import cards02 from '../../content/lexicon/cards-02.json' with {type:'json'};
import cards03 from '../../content/lexicon/cards-03.json' with {type:'json'};
import cards04 from '../../content/lexicon/cards-04.json' with {type:'json'};
import cards05 from '../../content/lexicon/cards-05.json' with {type:'json'};
import cards06 from '../../content/lexicon/cards-06.json' with {type:'json'};
import cards07 from '../../content/lexicon/cards-07.json' with {type:'json'};
import cards08 from '../../content/lexicon/cards-08.json' with {type:'json'};

export const lexiconBatches = {
  'A0-01': lexA0Batch01,
  'A0-02': lexA0Batch02,
  'A0-03': lexA0Batch03,
  'A1-01': lexA1Batch01,
  'A1-02': lexA1Batch02,
  'A1-03': lexA1Batch03,
  'A1-04': lexA1Batch04,
  'A1-05': lexA1Batch05,
  'A1-06': lexA1Batch06,
  'A2-01': lexA2Batch01,
  'A2-02': lexA2Batch02,
  'A2-03': lexA2Batch03,
  'A2-04': lexA2Batch04,
  'A2-05': lexA2Batch05,
  'A2-06': lexA2Batch06,
  'A2-07': lexA2Batch07,
  'A2-08': lexA2Batch08,
  'B1-01': lexB1Batch01,
  'B1-02': lexB1Batch02,
  'B1-03': lexB1Batch03,
  'B1-04': lexB1Batch04,
  'B1-05': lexB1Batch05,
  'B1-06': lexB1Batch06,
  'B1-07': lexB1Batch07,
  'B1-08': lexB1Batch08,
  'B1-09': lexB1Batch09,
  'B1-10': lexB1Batch10,
  'B2-01': lexB2Batch01,
  'B2-02': lexB2Batch02,
  'B2-03': lexB2Batch03,
  'B2-04': lexB2Batch04,
  'B2-05': lexB2Batch05,
  'B2-06': lexB2Batch06,
  'B2-07': lexB2Batch07,
  'B2-08': lexB2Batch08,
};

// Each level file is followed by its batches (A0, A0-01…, A1, A1-01…), so the catalog order equals the
// concatenation of the per-level dictionary shards (word-lookup.ts rebuilds it that way).
const lexiconLevelFiles = {A0: lexA0, A1: lexA1, A2: lexA2, B1: lexB1, B2: lexB2};
const lexiconInLevelOrder = Object.entries(lexiconLevelFiles).flatMap(([level, file]) => [
  ...file.entries,
  ...Object.entries(lexiconBatches).filter(([batch]) => batch.startsWith(level + '-')).flatMap<unknown>(([, entries]) => entries),
]);
export const lexiconEntries=[...lexiconInLevelOrder,...[cards01,cards02,cards03,cards04,cards05,cards06,cards07,cards08].flat()] as unknown as LexEntry[];

let byId: Map<string, LexEntry> | undefined;

export function findLexiconEntry(id: string) {
  byId ??= new Map(lexiconEntries.map(entry => [entry.id, entry]));
  return byId.get(id);
}
