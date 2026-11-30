// Probe for tests/client-import-graph.test.ts: a glob import the walker must reject.
export const probe = import.meta.glob('../../content/A1.json', {eager: true, import: 'default'});
