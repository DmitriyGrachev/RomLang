import type { GrammarArticle } from './types.ts';

type Source = GrammarArticle['source'];

export function grammar(section: string): Source {
  return {
    title: 'Dana Cojocaru · Romanian Grammar (SEELRC, Duke University)',
    url: 'https://www.lafrikitiva.com/wp-content/uploads/2024/09/stand_alone_romanian.pdf',
    note: '§ ' + section,
  };
}

export function doom(section: string, note: string): Source {
  return {
    title: 'Academia Română · DOOM³',
    url: section === 'doi'
      ? 'https://doom.lingv.ro/cautare/q/.2/?orderBy=.2'
      : 'https://doom.lingv.ro/studiu_introductiv/' + section,
    note,
  };
}

export function ubb(page: string, example: string): Source {
  return {
    title: 'Universitatea Babeș-Bolyai · Descrierea minimală a limbii române',
    url: 'https://video.elearning.ubbcluj.ro/wp-content/uploads/2016/09/Descrierea-minimala-a-limbii-romane-12-IULIE-2016.pdf#page=' + page,
    note: 'PDF, с. ' + page + ' · ' + example,
  };
}

export function punctuation(article: string, note: string): Source {
  return {
    title: 'dexonline · Punctuația · ' +
      (article.startsWith('03') ? 'Semnul întrebării' : 'Virgula'),
    url: 'https://dexonline.ro/articol/' + article,
    note,
  };
}
