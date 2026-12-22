import test from "node:test";
import assert from "node:assert/strict";
import { createDiary, encryptDiary, openDiary, sealToken, unsealToken } from "../assets/js/diary-vault.js";
import { authorize, readRemote, commitDiary, mergeEntries } from "../assets/js/diary-sync.js";

const date = "2026-12-23";
const original = { [date]: ["paper", "idea", "plan"] };
const deviceA = { [date]: ["results", "idea", "plan"] };
const deviceB = { [date]: ["paper", "idea", "next"] };

test("independent fields and new days merge without changing either input", () => {
  const other = "2026-12-22";
  const local = { ...deviceA, [other]: ["extra", "", ""] };
  assert.deepEqual(mergeEntries(original, local, deviceB), {
    entries: { [date]: ["results", "idea", "next"], [other]: local[other] },
    conflicts: []
  });
  assert.deepEqual(local[date], ["results", "idea", "plan"]);
});

test("deletions propagate but overlapping edits and edit/delete require a decision", () => {
  assert.deepEqual(mergeEntries(original, {}, original).entries, {});
  assert.deepEqual(mergeEntries(original, original, {}).entries, {});
  assert.deepEqual(mergeEntries(original, deviceA, {}).conflicts, [date]);
  assert.deepEqual(mergeEntries({}, deviceA, deviceB).conflicts, [date]);
  assert.deepEqual(mergeEntries(original, deviceB, deviceB).conflicts, []);
});

const repo = "/repos/hanqing2025/research-diary";
const token = "github_pat_" + crypto.randomUUID().replaceAll("-", "");
const metadata = { id: 1507409433, private: true, visibility: "private", full_name: repo.slice(7) };
const sha = "a".repeat(40);
const json = (data, status = 200) => new Response(JSON.stringify(data), { status });

test("setup and writes refuse a different account, changed repository, public visibility or inaccessible contents", async t => {
  const paths = [];
  let meta = metadata;
  let login = "not-the-owner";
  t.mock.method(globalThis, "fetch", async (url, init) => {
    paths.push([new URL(url).pathname, init.method]);
    if (url.endsWith("/user")) return json({ login });
    if (url.endsWith(repo)) return json(meta);
    return json({}, 404);
  });
  await assert.rejects(authorize(token), { kind: "auth" });
  assert.equal(paths.length, 1);
  login = "hanqing2025";
  await assert.rejects(authorize(token), { kind: "auth" });
  for (const changed of [{ id: 7 }, { private: false }, { visibility: "public" }, { archived: true }]) {
    meta = { ...metadata, ...changed };
    await assert.rejects(commitDiary(token, new Uint8Array(), sha), { kind: "stop" });
  }
  assert(paths.every(([, method]) => method === "GET"));
});

test("only the encrypted snapshot reaches GitHub and writes are conditional on the known blob SHA", async t => {
  const password = crypto.randomUUID();
  const diary = await createDiary(password);
  diary.entries = original;
  const auth = await sealToken(diary.key, token);
  assert(!Buffer.from(auth.data).includes(token));
  const bytes = await encryptDiary({ ...diary, auth, token });
  const contents = Buffer.from(bytes).toString("base64");
  const expected = "b".repeat(40);
  let conflict = false;
  let missing = false;
  const writes = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const { origin, pathname } = new URL(url);
    assert.equal(origin, "https://api.github.com");
    assert.equal(init.redirect, "error");
    assert.equal(init.headers.Authorization, "Bearer " + token);
    if (pathname === repo) return json(metadata);
    if (pathname === repo + "/contents") {
      return json(missing ? [] : [{ path: "vault.diary", type: "file", sha, size: bytes.length }]);
    }
    if (pathname === repo + "/git/blobs/" + sha) return json({ sha, encoding: "base64", content: contents });
    if (pathname === repo + "/contents/vault.diary" && init.method === "PUT") {
      writes.push(JSON.parse(init.body));
      return conflict ? json({}, 409) : json({ content: { sha: expected } }, 200);
    }
    throw new Error("Unexpected request");
  });
  const remote = await readRemote(token);
  const opened = await openDiary(remote.bytes, password);
  assert.deepEqual(opened.entries, original);
  assert.equal(await unsealToken(opened.key, auth), token);
  for (const text of [token, password, date, "paper"]) assert(!Buffer.from(remote.bytes).includes(text));
  const next = await commitDiary(token, bytes, remote.sha);
  assert.equal(next.sha, expected);
  assert.deepEqual(writes, [{ message: "Update encrypted journal", branch: "main", content: contents, sha }]);
  conflict = true;
  await assert.rejects(commitDiary(token, bytes, sha), { kind: "stale" });
  missing = true;
  await assert.rejects(readRemote(token, next), { kind: "stop" });
  assert.equal(await readRemote(token), null);
});
