// Bound fan-out without caching stock or retrying writes. A failed request rejects the batch.
export async function mapBatches<T, R>(items: readonly T[], size: number, concurrency: number,
  fetchBatch: (items: T[]) => Promise<R>, signal?: AbortSignal): Promise<R[]> {
  if (!Number.isInteger(size) || size < 1 || !Number.isInteger(concurrency) || concurrency < 1) throw new RangeError("Invalid batch limits");
  const chunks = Array.from({length: Math.ceil(items.length / size)}, (_, i) => items.slice(i * size, (i + 1) * size));
  const results: R[] = new Array(chunks.length);
  let next = 0;
  let failed = false;
  async function worker() {
    while (!failed && next < chunks.length) {
      signal?.throwIfAborted();
      const i = next++;
      try { results[i] = await fetchBatch(chunks[i]); }
      catch (error) { failed = true; throw error; }
    }
  }
  signal?.throwIfAborted();
  await Promise.all(Array.from({length: Math.min(concurrency, chunks.length)}, worker));
  signal?.throwIfAborted();
  return results;
}
