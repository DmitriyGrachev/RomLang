export type GrammarTable = {
  caption: string;
  columns: string[];
  rows: string[][];
  note?: string;
};

export type GrammarSource = { title: string; url: string; note: string };

export type GrammarArticle = {
  id: string;
  source: GrammarSource;
  additionalSources?: GrammarSource[];
  title: string;
  chapterId: string;
  summary: string;
  keywords: string[];
  tables: GrammarTable[];
  example: { ro: string; ru: string };
};
