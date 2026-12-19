import assert from 'node:assert/strict';
import test from 'node:test';
import {createContentClient} from '../lib/course/content-client.ts';

test('Speaking bundles load on demand and share the index and cached cards', async () => {
  const fixtures = new Map<string, unknown>([
    ['topics/T.HOME.json', {w: {ro: 'o canapea'}}],
    ['extra-practice/all.json', {'G.A1.03': [{ro: 'Bună!'}]}],
    ['dialogues/all.json', [{id: 'D.T.HOME.1'}]],
  ]);
  const bundlePaths = Object.fromEntries([...fixtures.keys()].map(key => [key, 'revision/' + key]));
  const requests: string[] = [];
  const client = createContentClient(async path => {
    requests.push(path);
    if (path === '/content/index.json') return Response.json({bundlePaths, contentHash: 'revision'});
    return Response.json(fixtures.get(path.slice('/content/revision/'.length)));
  });

  await assert.rejects(client.loadTopicCards('../T.HOME'), {kind: 'missing'});
  assert.deepEqual(requests, []);
  const [cards, again] = await Promise.all([client.loadTopicCards('T.HOME'), client.loadTopicCards('T.HOME')]);
  assert.equal(cards, again);
  assert.deepEqual(cards, fixtures.get('topics/T.HOME.json'));
  assert.deepEqual(requests, ['/content/index.json', '/content/revision/topics/T.HOME.json']);
  assert.deepEqual(await client.loadExtraPractice(), fixtures.get('extra-practice/all.json'));
  assert.deepEqual(await client.loadDialogueCatalog(), fixtures.get('dialogues/all.json'));
  assert.deepEqual(requests.slice(2), [
    '/content/revision/extra-practice/all.json', '/content/revision/dialogues/all.json',
  ]);
});
