import advanced from '../../../content/workbook/advanced.json' with {type: 'json'};
import applied from '../../../content/workbook/applied.json' with {type: 'json'};
import b2a from '../../../content/workbook/b2a.json' with {type: 'json'};
import b2b from '../../../content/workbook/b2b.json' with {type: 'json'};
import advancedWords from '../../../content/workbook-words/advanced.json' with {type: 'json'};
import b2aWords from '../../../content/workbook-words/b2a.json' with {type: 'json'};
import b2bWords from '../../../content/workbook-words/b2b.json' with {type: 'json'};

export const lessons = [...advanced, ...applied, ...b2a, ...b2b];
export const words = {...advancedWords, ...b2aWords, ...b2bWords};
