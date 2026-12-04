import assert from "node:assert/strict";
import { test } from "node:test";
import { mapBatches } from "../src/api/batches.ts";

test("bounded stock requests preserve order and all items", async () => {
  let active = 0, peak = 0;
  const result = await mapBatches(Array.from({length: 15}, (_, i) => i), 2, 3, async chunk => {
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setTimeout(resolve, 5));
    active--;
    return chunk;
  });
  assert.deepEqual(result.flat(), Array.from({length: 15}, (_, i) => i));
  assert.equal(peak, 3);
});
test("empty input and already cancelled input send no requests", async () => {
  const send = async () => { throw new Error("unexpected request"); };
  assert.deepEqual(await mapBatches([], 2, 3, send), []);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(mapBatches([1], 2, 3, send, controller.signal), {name: "AbortError"});
});
test("cancel between requests prevents additional work", async () => {
  const controller = new AbortController(); let calls = 0;
  await assert.rejects(mapBatches([1,2,3], 1, 1, async chunk => { calls++; controller.abort(); return chunk; }, controller.signal), {name:"AbortError"});
  assert.equal(calls, 1);
});
test("batch failure never returns a partial result or schedules more work", async () => {
  let calls = 0;
  await assert.rejects(mapBatches([1,2,3], 1, 1, async () => { calls++; throw new Error("failed"); }), /failed/);
  assert.equal(calls, 1);
});
