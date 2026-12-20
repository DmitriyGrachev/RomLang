import basic from '../../../content/workbook/basic.json' with {type: 'json'};
import a1 from '../../../content/workbook/a1.json' with {type: 'json'};
import basicWords from '../../../content/workbook-words/basic.json' with {type: 'json'};
import a1Words from '../../../content/workbook-words/a1.json' with {type: 'json'};

export const lessons = [...basic, ...a1];
export const words = {...basicWords, ...a1Words};
