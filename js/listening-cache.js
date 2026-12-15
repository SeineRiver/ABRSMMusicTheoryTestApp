// Audio is fetched only on request. Cache Storage persists across visits on secure origins.
// Change the revision when replacing a recording to invalidate older copies.
const LISTENING_CACHE = 'music-theory-listening-v1';

function createListeningCache({ fetchAudio = (...args) => fetch(...args), cacheStorage = () => globalThis.caches } = {}) {
  const pending = new Map();

  async function load(url) {
    if (pending.has(url)) return pending.get(url);
    const request = (async () => {
      let cache;
      try { cache = await cacheStorage()?.open(LISTENING_CACHE); } catch { /* Storage may be disabled. */ }
      let response;
      try { response = await cache?.match(url); } catch { /* Fall back to HTTP cache. */ }
      if (!response) {
        response = await fetchAudio(url, { cache: 'force-cache' });
        if (!response.ok) throw new Error('Recording unavailable');
        if (cache) {
          try { await cache.put(url, response.clone()); } catch { /* Playback still works without storage. */ }
        }
      }
      return response.blob();
    })();
    pending.set(url, request);
    try { return await request; } finally { if (pending.get(url) === request) pending.delete(url); }
  }

  return { load };
}

const listeningCache = createListeningCache();
export { createListeningCache, listeningCache, LISTENING_CACHE };
