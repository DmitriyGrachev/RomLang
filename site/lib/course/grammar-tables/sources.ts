import type { GrammarSource as Source } from './types.ts';

export function grammar(section: string, page?: number): Source {
  return {
    title: 'Dana Cojocaru · Romanian Grammar (SEELRC, Duke University)',
    url: 'https://www.lafrikitiva.com/wp-content/uploads/2024/09/stand_alone_romanian.pdf' +
      (page ? '#page=' + page : ''),
    note: '§ ' + section,
  };
}

export function nivelPrag(page: number, section: string): Source {
  return {
    title: 'V. Moldovan, L. Pop, L. Uricaru · Nivel prag',
    url: 'https://www.ilr.ro/wp-content/uploads/nivel_prag.pdf#page=' + page,
    note: 'PDF, с. ' + page + ' · § ' + section,
  };
}

export const niciun: Source = {
  title: 'Academia Română · DOOM³ на dexonline',
  url: 'https://dexonline.ro/definitie/niciun/1258209',
  note: 'Статья niciun · перед существительным — niciunui, niciunei, niciunor',
};

export const niciunul: Source = {
  title: 'Academia Română · DOOM³ на dexonline',
  url: 'https://dexonline.ro/definitie/niciunul/1290089',
  note: 'Статья niciunul · самостоятельные формы niciunuia, niciuneia, niciunora',
};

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
