/**
 * Deduplicate async work by key for the lifetime of the page (until full refresh).
 * Concurrent callers share the same in-flight promise. Failed attempts are cleared
 * so a later call can retry; successful results stay cached until reload.
 */
const inflight = new Map();
const settledOk = new Set();

function oncePerKey(key, run) {
  const cacheKey = String(key || "");
  if (!cacheKey) return Promise.resolve(run());

  if (inflight.has(cacheKey)) {
    return inflight.get(cacheKey);
  }

  const promise = Promise.resolve()
    .then(run)
    .then((result) => {
      const failed =
        result &&
        typeof result === "object" &&
        "ok" in result &&
        result.ok === false;
      if (failed) {
        inflight.delete(cacheKey);
        settledOk.delete(cacheKey);
      } else {
        settledOk.add(cacheKey);
      }
      return result;
    })
    .catch((error) => {
      inflight.delete(cacheKey);
      settledOk.delete(cacheKey);
      throw error;
    });

  inflight.set(cacheKey, promise);
  return promise;
}

function hasOncePerKey(key) {
  return settledOk.has(String(key || "")) || inflight.has(String(key || ""));
}

function clearOncePerKey(key) {
  const cacheKey = String(key || "");
  inflight.delete(cacheKey);
  settledOk.delete(cacheKey);
}

export { oncePerKey, hasOncePerKey, clearOncePerKey };
