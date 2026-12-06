import {emptySnapshot} from './record-engine.ts';
import type {SyncState} from './sync.ts';

/** Thrown by send/sendPrepared while the course catalog is still being downloaded. */
export class LearningNotReady extends Error {
  readonly code = 'LEARNING_NOT_READY';
  constructor(message = 'Курс ещё загружается, попробуй через секунду') {
    super(message);
    this.name = 'LearningNotReady';
  }
}

export const LEARNING_LOAD_ERROR = 'Не удалось загрузить материалы курса. Проверь связь и обнови страницу.';

/** The state every sync reports before its first load. Stable identity: safe for useSyncExternalStore. */
export const loadingSyncState: SyncState = Object.freeze({
  snapshot: emptySnapshot(), hasSnapshot: false, hasServerSnapshot: false, status: 'loading', error: '',
  hasPending: false, recoveryWarning: '', conflicts: [],
}) as SyncState;

type AnyFn = (...args: never[]) => unknown;
/** What the facade needs from a real sync (client-sync-v2 and the v1 adapter both satisfy it). */
export type SyncSurface = {
  getState: () => SyncState;
  subscribe: (listener: () => void) => () => void;
  send: AnyFn;
  sendPrepared: AnyFn;
  whenQueued: AnyFn;
  retry: AnyFn;
  restore: AnyFn;
  receipts: AnyFn;
  lookupReceipts: AnyFn;
  exportProgress: AnyFn;
  initialize: AnyFn;
  refresh: AnyFn;
};

const quietOnLoadFailure: ReadonlySet<string> = new Set(['retry', 'refresh', 'initialize']);
const asyncMethods = ['whenQueued', 'retry', 'restore', 'receipts', 'lookupReceipts', 'exportProgress', 'initialize', 'refresh'] as const;

/**
 * A sync with the same interface as the real one, whose real implementation is built later
 * (after the catalog has been downloaded). Nothing is loaded until the first promise-returning
 * method is called (the hook calls `initialize` from an effect), so server rendering never
 * touches the loader and always sees the loading state.
 *
 * Until ready: getState() is the stable loading state, send/sendPrepared throw LearningNotReady,
 * and every promise-returning method waits for the real sync.
 */
export function createDeferredLearningSync<S extends SyncSurface>(build: () => Promise<S>): S {
  const listeners = new Set<() => void>();
  let real: S | undefined;
  let loading: Promise<S> | undefined;
  let failedState: SyncState | undefined;
  let unlink: (() => void) | undefined;

  const notify = () => { for (const listener of [...listeners]) listener(); };
  const link = () => {
    if (real && listeners.size && !unlink) unlink = real.subscribe(notify);
  };
  const unlinkReal = () => { unlink?.(); unlink = undefined; };

  const start = (): Promise<S> => {
    if (loading) return loading;
    const attempt = build().then(sync => {
      real = sync;
      failedState = undefined;
      link();
      notify();
      return sync;
    }, error => {
      failedState = {...loadingSyncState, status: 'error', error: LEARNING_LOAD_ERROR};
      loading = undefined;
      notify();
      throw error;
    });
    loading = attempt;
    return attempt;
  };

  // After a failed load "still loading" would be wrong: say what happened.
  const notReady = () => new LearningNotReady(failedState ? LEARNING_LOAD_ERROR : undefined);

  const facade: Record<string, unknown> = {
    getState: () => real ? real.getState() : failedState ?? loadingSyncState,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      link();
      return () => {
        listeners.delete(listener);
        if (!listeners.size) unlinkReal();
      };
    },
    send: (...args: unknown[]) => {
      if (!real) throw notReady();
      return (real.send as (...a: unknown[]) => unknown)(...args);
    },
    sendPrepared: (...args: unknown[]) => {
      if (!real) throw notReady();
      return (real.sendPrepared as (...a: unknown[]) => unknown)(...args);
    },
  };
  for (const name of asyncMethods) {
    facade[name] = async (...args: unknown[]) => {
      let sync = real;
      if (!sync) {
        try {
          sync = await start();
        } catch (error) {
          // The failed download is already reported through the error state, and these callers
          // (effects, event listeners, a banner button) have nowhere to handle a rejection.
          if (quietOnLoadFailure.has(name)) return undefined;
          throw error;
        }
      }
      return (sync[name] as (...a: unknown[]) => unknown)(...args);
    };
  }
  return facade as unknown as S;
}
