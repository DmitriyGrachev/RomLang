import {NextResponse} from 'next/server';
import type {LearningStore} from '../../../lib/course/learning-store';
import {createD1LearningStore} from '../../../db/learning-store';

export const noCache = {'Cache-Control': 'private, no-store'};

export function signInRequired() {
  return NextResponse.json({error: 'Войдите через ChatGPT, чтобы сохранять прогресс.'}, {status: 401, headers: noCache});
}

export function createD1Store(): LearningStore {
  return createD1LearningStore();
}
