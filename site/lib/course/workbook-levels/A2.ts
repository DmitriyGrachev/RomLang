import basic from '../../../content/workbook/basic.json' with {type: 'json'};
import a2a from '../../../content/workbook/a2a.json' with {type: 'json'};
import a2b from '../../../content/workbook/a2b.json' with {type: 'json'};
import basicWords from '../../../content/workbook-words/basic.json' with {type: 'json'};
import a2aWords from '../../../content/workbook-words/a2a.json' with {type: 'json'};
import a2bWords from '../../../content/workbook-words/a2b.json' with {type: 'json'};

export const lessons = [...basic, ...a2a, ...a2b];
export const words = {...basicWords, ...a2aWords, ...a2bWords};
