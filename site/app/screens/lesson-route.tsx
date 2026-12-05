'use client';

import {lazy, Suspense, type ComponentProps} from 'react';
import {LessonShell} from '../ds/LessonShell.tsx';
import type LessonFlowScreen from './LessonFlow.tsx';

const LessonFlow = lazy(() => import('./LessonFlow.tsx'));

export function LessonRoute(props: ComponentProps<typeof LessonFlowScreen> & {onClose: () => void}) {
  const {account, chapterId, onClose} = props;
  const loading = (
    <LessonShell title="Глава" steps={[]} stepKey="loading" onClose={onClose}
      feedback={{state: 'idle', actionLabel: 'Загрузка…', disabled: true, onAction: () => {}}}>
      <p role="status">Открываем урок…</p>
      {account}
    </LessonShell>
  );
  return <Suspense fallback={loading}><LessonFlow key={chapterId} {...props} /></Suspense>;
}
