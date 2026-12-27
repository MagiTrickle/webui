import { test } from "bun:test";
import assert from "node:assert/strict";

import {
  DNS_HISTORY_MEMORY_LIMIT,
  parseCaptureState,
} from "../../../src/shared/modules/journal/capture";
import { JournalHistory } from "../../../src/shared/modules/journal/history";

test("capture rejects partial state and invalid dropped counts", () => {
  const partial = { enabled: true, capacity: 50000 };
  assert.throws(() => parseCaptureState(partial));
  const state = {
    ...partial,
    count: 5,
    memory_used: DNS_HISTORY_MEMORY_LIMIT,
    memory_limit: DNS_HISTORY_MEMORY_LIMIT,
    dropped: 3,
  };
  assert.deepEqual(parseCaptureState(state), state);
  for (const dropped of [-1, 0.1, "1", Number.MAX_SAFE_INTEGER + 1])
    assert.throws(() => parseCaptureState({ ...state, dropped }));
});

test("invalid boundaries and gaps leave the last committed journal snapshot intact", () => {
  const history = new JournalHistory<{ id: number }>();
  history.replace([{ id: 9 }, { id: 8 }], 3);
  const previous = history.rows;
  for (const from of [0, 1.1, 11]) assert.throws(() => history.ingest({ id: 10 }, from));
  assert.throws(() => history.ingest({ id: 11 }, 10));
  assert.equal(history.ingest({ id: 9 }, 9), false);
  assert.equal(history.rows, previous);
  history.ingest({ id: 10 }, 8);
  history.ingest({ id: 11 }, 9);
  history.ingest({ id: 12 }, 11);
  assert.deepEqual(history.rows, [{ id: 12 }, { id: 11 }]);
  assert.deepEqual(previous, [{ id: 9 }, { id: 8 }]);
  history.clear();
  assert.equal(history.ingest({ id: 12 }, 12), false);
  assert.deepEqual(history.rows, []);
  history.replace([], 3);
  assert.equal(history.ingest({ id: 1 }, 1), true);
  assert.deepEqual(history.rows, [{ id: 1 }]);
});
