import type {DeepChapter} from './deep-types.ts';
import a0 from '../../content/coverage/A0.json' with {type:'json'};
import a1 from '../../content/coverage/A1.json' with {type:'json'};
import a2 from '../../content/coverage/A2.json' with {type:'json'};
import b1 from '../../content/coverage/B1.json' with {type:'json'};
import b2 from '../../content/coverage/B2.json' with {type:'json'};

export type CoverageLink = {
  section?: DeepChapter['sections'][number]['key'];
  example?: string;
  genre?: string;
  vocabulary?: string[];
  transfer?: boolean;
  transferPrompt?: string;
  sourceTitle?: string;
  source?: NonNullable<DeepChapter['ruleReferences']>[number];
};

export const publishedCoverage:Record<string,CoverageLink>={...a0,...a1,...a2,...b1,...b2} as Record<string,CoverageLink>;
export function coverageLink(objectiveId:string):CoverageLink{
 return publishedCoverage[objectiveId]??{};
}
