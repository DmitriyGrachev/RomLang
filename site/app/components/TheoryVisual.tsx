'use client';

import {visualsForChapter} from '../../lib/course/theory-visuals';
import type {TheoryVisualSection} from '../../lib/course/theory-visual-types';
import {TheoryVisualFigure} from './TheoryVisualFigure.tsx';

export {TheoryVisualFigure};

export function ChapterTheoryVisuals({chapterId,section}: {chapterId: string;section?: TheoryVisualSection}) {
  return <>{visualsForChapter(chapterId,section).map(visual=><TheoryVisualFigure key={visual.id} visual={visual}/>)}</>;
}
