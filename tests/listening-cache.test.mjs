import test from 'node:test';
import assert from 'node:assert/strict';
import { createListeningCache } from '../js/listening-cache.js';

test('audio loads on demand, shares concurrent requests and reuses persistent cache', async () => {
  let fetches = 0;
  const storage = new Map();
  const cacheStorage = () => ({ open: async () => ({
    match: async (url) => storage.get(url)?.clone(),
    put: async (url, response) => { storage.set(url, response); },
  }) });
  const fetchAudio = async () => { fetches++; return new Response('sound'); };
  const cache = createListeningCache({ fetchAudio, cacheStorage });
  assert.equal(fetches, 0);
  const [a, b] = await Promise.all([cache.load('clip.wav'), cache.load('clip.wav')]);
  assert.equal(await a.text(), 'sound');
  assert.equal(await b.text(), 'sound');
  assert.equal(fetches, 1);
  const nextVisit = createListeningCache({ fetchAudio, cacheStorage });
  assert.equal(await (await nextVisit.load('clip.wav')).text(), 'sound');
  assert.equal(fetches, 1);
});

test('blocked storage and failed downloads can recover', async () => {
  let calls = 0;
  const cache = createListeningCache({
    cacheStorage: () => { throw new Error('Storage disabled'); },
    fetchAudio: async () => ++calls === 1 ? new Response('', { status: 503 }) : new Response('sound'),
  });
  await assert.rejects(cache.load('clip.wav'));
  assert.equal(await (await cache.load('clip.wav')).text(), 'sound');
});
