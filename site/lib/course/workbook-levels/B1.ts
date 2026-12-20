import advanced from '../../../content/workbook/advanced.json' with {type: 'json'};
import applied from '../../../content/workbook/applied.json' with {type: 'json'};
import b1a from '../../../content/workbook/b1a.json' with {type: 'json'};
import b1b from '../../../content/workbook/b1b.json' with {type: 'json'};
import advancedWords from '../../../content/workbook-words/advanced.json' with {type: 'json'};
import b1aWords from '../../../content/workbook-words/b1a.json' with {type: 'json'};
import b1bWords from '../../../content/workbook-words/b1b.json' with {type: 'json'};

export const lessons = [...advanced, ...applied, ...b1a, ...b1b];
export const words = {...advancedWords, ...b1aWords, ...b1bWords};
