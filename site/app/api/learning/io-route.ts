import {NextResponse} from 'next/server';
import type {LearningStore} from '../../../lib/course/learning-store';

export const noCache = {'Cache-Control': 'private, no-store'};

export function signInRequired() {
  return NextResponse.json({error: 'Войдите через ChatGPT, чтобы сохранять прогресс.'}, {status: 401, headers: noCache});
}

// TODO(merge): Replace this placeholder with the createD1Store export from lib/course/learning-store.
export function createD1Store(): LearningStore {
  throw new Error('Хранилище журнала пока недоступно.');
}
