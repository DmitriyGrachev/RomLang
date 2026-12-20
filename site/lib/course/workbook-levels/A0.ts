import start from '../../../content/workbook/start.json' with {type: 'json'};
import a0 from '../../../content/workbook/a0.json' with {type: 'json'};
import basicWords from '../../../content/workbook-words/basic.json' with {type: 'json'};
import a0Words from '../../../content/workbook-words/a0.json' with {type: 'json'};

export const lessons = [...start, ...a0];
export const words = {...basicWords, ...a0Words};
