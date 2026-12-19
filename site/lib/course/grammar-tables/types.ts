export type GrammarTable = {
  caption: string;
  columns: string[];
  rows: string[][];
  note?: string;
};

export type GrammarArticle = {
  id: string;
  source: { title: string; url: string; note: string };
  title: string;
  chapterId: string;
  summary: string;
  keywords: string[];
  tables: GrammarTable[];
  example: { ro: string; ru: string };
};
