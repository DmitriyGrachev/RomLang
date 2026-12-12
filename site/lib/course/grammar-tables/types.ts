export type GrammarTable = {
  caption: string;
  columns: string[];
  rows: string[][];
  note?: string;
};

export type GrammarArticle = {
  id: string;
  title: string;
  chapterId: string;
  summary: string;
  keywords: string[];
  tables: GrammarTable[];
  example: { ro: string; ru: string };
};
