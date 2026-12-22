import assert from "node:assert/strict";
import test from "node:test";
import { createDiary, encryptDiary, openDiary, isDay } from "../assets/js/diary-vault.js";

test("a backup restores all fields, including Unicode, without cleartext metadata", async () => {
  const password = crypto.randomUUID();
  const day = "2026-12-22";
  const diary = await createDiary(password);
  diary.entries[day] = ["阅读笔记 📖\n第二行", "实验结果为何不同？", "复现与对比"];
  const data = await encryptDiary(diary);
  for (const value of [password, day, ...diary.entries[day]]) {
    assert.equal(Buffer.from(data).includes(value), false);
  }

  const restored = await openDiary(data, password);
  assert.equal(restored.key.extractable, false);
  assert.deepEqual(restored.entries, diary.entries);
  const next = await encryptDiary(restored);
  assert.notDeepEqual(data, next);
  assert.deepEqual((await openDiary(next, password)).entries, diary.entries);
});

test("passwords, truncated files and damaged backups are checked before opening", async () => {
  const password = crypto.randomUUID();
  const data = await encryptDiary(await createDiary(password));
  await assert.rejects(openDiary(data, crypto.randomUUID()));
  await assert.rejects(openDiary(data.slice(0, 15), password));
  data[data.length - 1] ^= 1;
  await assert.rejects(openDiary(data, password));
});

test("dates and entry fields must match the diary format", async () => {
  assert(isDay("2024-02-29"));
  assert(!isDay("2026-02-29"));
  assert(!isDay("2026-12"));
  const password = crypto.randomUUID();
  const diary = await createDiary(password);
  diary.entries["2026-10-05"] = ["one", "two", null];
  const data = await encryptDiary(diary);
  await assert.rejects(openDiary(data, password), /Invalid diary entries/);
});
