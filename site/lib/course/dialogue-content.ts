import A0 from '../../content/dialogues/A0.json' with {type: 'json'};
import A1 from '../../content/dialogues/A1.json' with {type: 'json'};
import A2 from '../../content/dialogues/A2.json' with {type: 'json'};
import topics from '../../content/dialogues/topics.json' with {type: 'json'};

export const dialogues = [...A0, ...A1, ...A2, ...topics];
