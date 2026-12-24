import { test } from "bun:test";
import { strict as assert } from "node:assert";

import { installSvelteRunesMocks } from "../../mocks/setup-svelte-runes";

// State transitions are tested here; both products' E2E tests cover real runes and scrolling.
installSvelteRunesMocks();
const { JournalBuffer } = await import("../../../src/shared/modules/journal/buffer.svelte");

const rows = (...ids: number[]) => ids.map((id) => ({ id }));
const ids = (value: { id: number }[]) => value.map((row) => row.id);

test("holds a reading snapshot and bounds arrivals until the latest history is shown", () => {
  const buffer = new JournalBuffer<{ id: number }>();
  const initial = rows(3, 2, 1);
  buffer.append(initial, 3, false);
  const visible = buffer.entries;
  buffer.append(rows(5, 4), 3, true);
  assert.equal(buffer.entries, visible);
  assert.deepEqual(ids(buffer.pending), [5, 4]);
  buffer.append(rows(7, 6), 3, true);
  assert.deepEqual(ids(buffer.entries), [3, 2, 1]);
  assert.deepEqual(ids(buffer.pending), [7, 6, 5]);
  assert.deepEqual(ids(buffer.latest), [7, 6, 5]);
  buffer.release();
  assert.deepEqual(ids(buffer.entries), [7, 6, 5]);
  assert.deepEqual(buffer.pending, []);
});

test("a server retention boundary cannot resurrect rows from the frozen view", () => {
  const buffer = new JournalBuffer<{ id: number }>();
  buffer.replace(rows(3, 2, 1), 10);
  buffer.update(rows(4), 10, true);
  assert.deepEqual(ids(buffer.entries), [3, 2, 1]);
  assert.deepEqual(ids(buffer.pending), [4]);
  buffer.release();
  assert.deepEqual(ids(buffer.entries), [4]);
});

test("a replacement snapshot discards pending rows and resets the stream identity", () => {
  const buffer = new JournalBuffer<{ id: number }>();
  buffer.replace(rows(99, 98), 4);
  buffer.append(rows(100), 4, true);
  buffer.replace(rows(1), 4);
  assert.deepEqual(ids(buffer.entries), [1]);
  assert.deepEqual(buffer.pending, []);
  buffer.append(rows(2), 4, true);
  assert.deepEqual(ids(buffer.pending), [2]);
  buffer.release();
  assert.deepEqual(ids(buffer.entries), [2, 1]);
});

test("clear discards both the visible history and buffered arrivals", () => {
  const buffer = new JournalBuffer<{ id: number }>();
  buffer.replace(rows(3, 2, 1), 3);
  buffer.append(rows(4), 3, true);
  buffer.clear();
  buffer.release();
  assert.deepEqual(buffer.entries, []);
  assert.deepEqual(buffer.pending, []);
  assert.deepEqual(buffer.latest, []);
  buffer.append(rows(5), 3, false);
  assert.deepEqual(ids(buffer.entries), [5]);
});

test("capacity changes bound every view and disabled history retains no rows", () => {
  const buffer = new JournalBuffer<{ id: number }>();
  buffer.replace(rows(5, 4, 3, 2, 1), 5);
  buffer.append(rows(8, 7, 6), 2, true);
  assert.deepEqual(ids(buffer.entries), [5, 4]);
  assert.deepEqual(ids(buffer.pending), [8, 7]);
  assert.deepEqual(ids(buffer.latest), [8, 7]);
  buffer.update(buffer.latest, 0, true);
  assert.deepEqual(buffer.entries, []);
  assert.deepEqual(buffer.pending, []);
  assert.deepEqual(buffer.latest, []);
});
