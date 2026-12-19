import {AccountScopeError} from './account-scope.ts';
import type {LearningTransportV2} from './client-sync-v2.ts';
import type {LearningEnvelope} from './learning-state.ts';
import type {LearningEvent} from './types.ts';

export function connectionMessage(address: Pick<Location, 'hostname' | 'port'> | undefined = globalThis.location) {
  if (address?.hostname === '127.0.0.1' && address.port === '5173') {
    return 'Нет связи с локальным курсом. Если сервер остановился, снова запусти START_LOCAL.cmd.';
  }
  if (address && ['127.0.0.1', 'localhost', '[::1]'].includes(address.hostname)) {
    return 'Нет связи с локальным курсом. Проверь, что сервер запущен по прежнему адресу.';
  }
  return 'Нет связи с сервером курса. Проверь подключение.';
}

export async function requestProgress(path: string, init: RequestInit, request = fetch) {
  try {
    return await request(path, init);
  } catch (cause) {
    // Only a rejected fetch. HTTP errors and account checks have their own recovery steps.
    if (!(cause instanceof TypeError)) throw cause;
    throw new Error(connectionMessage(), {cause});
  }
}

export function createLearningTransport(accountScope: string, request = fetch): LearningTransportV2 {
  async function json<T>(response: Response): Promise<T> {
    if (response.ok) return response.json();
    const data = await response.json().catch(() => null) as {error?: string; code?: string} | null;
    throw Object.assign(new Error(data?.error || 'Не удалось синхронизировать прогресс.'), {
      status: response.status, code: data?.code,
    });
  }

  function get(path: string, etag?: string | null) {
    return requestProgress('/api/learning' + path, {
      cache: 'no-store',
      headers: {'X-Learning-Account-Scope': accountScope, ...(etag ? {'If-None-Match': etag} : {})},
    }, request);
  }

  async function post<T>(path: string, body: object): Promise<T> {
    return json(await requestProgress('/api/learning' + path, {
      method: 'POST', cache: 'no-store', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({...body, expectedAccountScope: accountScope}),
    }, request));
  }

  return {
    async load(etag) {
      const response = await get('?v=2', etag);
      if (response.status === 304 && etag) return null;
      const data = await json<{accountScope: string; revision: number; envelope: LearningEnvelope}>(response);
      if (data.accountScope !== accountScope) throw new AccountScopeError();
      if (!data.envelope || data.revision !== data.envelope.revision) throw new Error('Некорректное состояние прогресса.');
      return {envelope: data.envelope, etag: response.headers.get('ETag')};
    },
    async save(events, baseRevision) {
      const data = await post<Awaited<ReturnType<LearningTransportV2['save']>> & {accountScope: string}>(
        '?v=2', {events, baseRevision},
      );
      if (data.accountScope !== accountScope) throw new AccountScopeError();
      return data;
    },
    async receipts(ids) {
      const events: LearningEvent[] = [];
      const valid = [...new Set(ids)].filter(id => /^[a-zA-Z0-9_.:-]{1,100}$/.test(id));
      // Bound both the ID count and the URL length.
      for (let i = 0; i < valid.length; i += 50) {
        const query = new URLSearchParams({ids: valid.slice(i, i + 50).join(',')});
        const page = await json<{events: LearningEvent[]}>(await get('/events?' + query));
        events.push(...page.events);
      }
      return events;
    },
    async exportPage(after) {
      const query = new URLSearchParams({limit: '500'});
      if (after) query.set('after', [after.at, after.createdAt, after.id].join('|'));
      return json(await get('/export?' + query));
    },
    async importBatch(events) {
      const result = await post<{accepted: number}>('/import', {events});
      if (!Number.isInteger(result?.accepted) || result.accepted < 0 || result.accepted > events.length) {
        throw new Error('Сервер вернул некорректный результат импорта.');
      }
      return result;
    },
  };
}
