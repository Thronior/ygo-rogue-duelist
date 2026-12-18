import test from "node:test";
import assert from "node:assert/strict";
import { ReplayBucket } from "./worker.mjs";
function setup(seed = []) {
  const rows = new Map(seed),
    objects = new Map();
  let writes = 0,
    objectWrites = 0;
  const storage = {
    get: async (k) => rows.get(k),
    put: async (k, v) => {
      writes++;
      rows.set(k, v);
    },
    list: async () => rows,
  };
  const env = {
    REPLAY_FILES: {
      put: async (k, v) => {
        objectWrites++;
        objects.set(k, v);
      },
      get: async (k) => (objects.has(k) ? { body: objects.get(k) } : null),
    },
  };
  return {
    rows,
    objects,
    env,
    bucket: new ReplayBucket({ storage }, env),
    writes: () => [writes, objectWrites],
  };
}
const post = () =>
  new Request("https://bucket/abc", {
    method: "POST",
    headers: { "X-Replay-Meta": '{"ended":true}' },
    body: new Uint8Array([1, 2, 3]),
  });
test("concurrent retry creates one object and metadata record; listing and download remain compatible", async () => {
  const h = setup();
  const result = await Promise.all([
    h.bucket.fetch(post()),
    h.bucket.fetch(post()),
  ]);
  assert.deepEqual(h.writes(), [1, 1]);
  assert.equal((await result[1].json()).duplicate, true);
  assert(!h.rows.get("abc").bytes);
  assert.deepEqual(
    [
      ...new Uint8Array(
        await (
          await h.bucket.fetch(new Request("https://bucket/abc"))
        ).arrayBuffer(),
      ),
    ],
    [1, 2, 3],
  );
  assert.equal(
    (await (await h.bucket.fetch(new Request("https://bucket/"))).json())
      .replays[0].bytes,
    3,
  );
});
test("legacy bytes migrate safely and stay intact if object upload fails", async () => {
  const row = {
      bytes: new Uint8Array([4, 5]).buffer,
      meta: { ended: true },
      received: 10,
    },
    h = setup([["old", row]]);
  h.env.REPLAY_FILES.put = async () => {
    throw Error("offline");
  };
  await assert.rejects(h.bucket.fetch(new Request("https://bucket/old")));
  assert(h.rows.get("old").bytes);
  h.env.REPLAY_FILES.put = async (k, v) => h.objects.set(k, v);
  assert.deepEqual(
    [
      ...new Uint8Array(
        await (
          await h.bucket.fetch(new Request("https://bucket/old"))
        ).arrayBuffer(),
      ),
    ],
    [4, 5],
  );
  assert.equal(h.rows.get("old").received, 10);
  assert(!h.rows.get("old").bytes);
});
