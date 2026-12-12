// Run the screen's own handlers without a browser or a React renderer dependency.
// The JSX loader uses these hooks only for the explicitly selected screens.
export {Fragment} from 'react';
let active;

export function mount() {
  const values = [];
  const effects = [];
  let cursor = 0;
  const state = {
    slot(initial) {
      const index = cursor++;
      if (!(index in values)) values[index] = initial();
      return {get value() { return values[index]; }, set value(value) { values[index] = value; }};
    },
    effects,
  };
  return {
    render(component, props) {
      cursor = 0;
      active = state;
      try {
        return component(props);
      } finally {
        active = undefined;
      }
    },
    commit() {
      for (const effect of effects.splice(0)) effect();
    },
    replayEffects() {
      for (const value of values) {
        if (!value?.setup) continue;
        value.cleanup?.();
        value.cleanup = value.setup();
      }
    },
    unmount() {
      for (const value of values) value?.cleanup?.();
    },
  };
}

const changed = (previous, next) => !next || !previous || next.some((item, index) => !Object.is(previous[index], item));

export function useState(initial) {
  const slot = active.slot(() => typeof initial === 'function' ? initial() : initial);
  return [slot.value, next => { slot.value = typeof next === 'function' ? next(slot.value) : next; }];
}

export function useRef(initial) {
  return active.slot(() => ({current: initial})).value;
}

export function useId() {
  return active.slot(() => ':reading-mode:').value;
}

function memo(factory, deps) {
  const slot = active.slot(() => ({}));
  if (changed(slot.value.deps, deps)) slot.value = {deps, value: factory()};
  return slot.value.value;
}

export {memo as useMemo};

export function useCallback(callback, deps) {
  return memo(() => callback, deps);
}

export function useEffect(callback, deps) {
  const slot = active.slot(() => ({}));
  if (changed(slot.value.deps, deps)) {
    active.effects.push(() => {
      slot.value.cleanup?.();
      slot.value = {deps, setup: callback, cleanup: callback()};
    });
  }
}

export {useEffect as useLayoutEffect};

export function useEffectEvent(callback) {
  const latest = active.slot(() => callback);
  latest.value = callback;
  return (...args) => latest.value(...args);
}
