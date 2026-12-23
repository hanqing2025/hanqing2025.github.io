import assert from "node:assert/strict";
import test from "node:test";
import { base64, lockedPostSource, preparePost, readPost } from "../assets/js/blog-post.js";
import { createDiary, encryptDiary } from "../assets/js/diary-vault.js";

const title = 'Notes: "进展"';
const body = "## 阅读笔记 📚\n\n- 记录第一步\n\n{{ site.title }}\n<script>example()</script>";

test("an unchecked post is normal public Markdown and needs no diary", async () => {
  const post = await preparePost({ title, body, protect: false });
  assert.equal(post.protect, false);
  assert.match(post.filename, /^\d{4}-\d\d-\d\d-notes-[a-f0-9]{8}\.md$/);
  assert.ok(post.source.includes("title: " + JSON.stringify(title)));
  assert.ok(post.source.endsWith(body + "\n"));
  assert.doesNotMatch(post.source, /encrypted_body|locked-post/);
  await assert.rejects(preparePost({ title: "x\nlayout: demo", body, protect: false }));
});

test("missing local diary, wrong password and missing visibility cannot export plaintext", async () => {
  const draft = { title, body, protect: true, password: crypto.randomUUID() };
  await assert.rejects(preparePost(draft), /连接科研日记/);
  await assert.rejects(preparePost({ title, body }), /连接科研日记/);
  const diaryBytes = await encryptDiary(await createDiary(crypto.randomUUID()));
  await assert.rejects(preparePost({ ...draft, diaryBytes }), /密码不正确/);
});

test("an offline encrypted Markdown file uses the same reader and requires a password", async () => {
  const date = new Date("2026-01-01T00:00:00.000Z");
  const draft = { title, body, date };
  await assert.rejects(lockedPostSource(draft));
  const password = crypto.randomUUID();
  const source = await lockedPostSource({ ...draft, password });
  assert.ok(source.includes("date: " + date.toISOString()));
  assert.ok(!source.includes(body));
  const payload = JSON.parse(source.match(/^encrypted_body: (.+)$/m)[1]);
  assert.equal(await readPost(payload, password), body);
});

test("each locked post is independent and can be read with just the diary password", async () => {
  const password = crypto.randomUUID();
  const diary = await createDiary(password);
  const diaryText = "只属于日记的内容";
  diary.entries["2026-12-23"] = [diaryText, "", ""];
  const diaryBytes = await encryptDiary(diary);
  const draft = { title, body, protect: true, password, diaryBytes };
  async function generate() {
    const { source, protect } = await preparePost(draft);
    assert.equal(protect, true);
    assert.ok(source.includes("title: " + JSON.stringify(title)));
    assert.match(source, /^layout: locked-post$/m);
    assert.match(source, /^excerpt: "Password required to read the full post\."$/m);
    for (const secret of [password, diaryText, base64(diary.salt), ...body.split("\n").filter(Boolean)]) {
      assert.ok(!source.includes(secret));
    }
    return JSON.parse(source.match(/^encrypted_body: (.+)$/m)[1]);
  }
  const first = await generate();
  const second = await generate();
  const parts = first.split(".");
  assert.equal(parts[0], "v1");
  for (const i of [1, 2, 3]) assert.notEqual(parts[i], second.split(".")[i]);
  assert.equal(await readPost(first, password), body);
  assert.equal(await readPost(second, password), body);
  await assert.rejects(readPost(first, crypto.randomUUID()));
  await assert.rejects(readPost("v2" + first.slice(2), password));
  const damaged = Buffer.from(parts[3], "base64");
  damaged[0] ^= 1;
  parts[3] = damaged.toString("base64");
  await assert.rejects(readPost(parts.join("."), password));
});
