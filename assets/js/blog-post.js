import { createDiary, openDiary } from "./diary-vault.js";

const encoder = new TextEncoder();
const context = encoder.encode("ResearchBlog/1");

export function base64(bytes) {
  if (bytes.toBase64) return bytes.toBase64();
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

// Use a fresh key for each post, never the diary key or its salt. The only
// data needed by the reader is a version, salt, IV and authenticated ciphertext.
async function seal(body, password) {
  const { key, salt } = await createDiary(password);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: context }, key, encoder.encode(body)
  );
  return ["v1", base64(salt), base64(iv), base64(new Uint8Array(data))].join(".");
}

export async function readPost(payload, password) {
  const [version, ...parts] = payload.split(".");
  if (version !== "v1" || parts.length !== 3) throw new Error("Invalid post");
  const [salt, iv, data] = parts.map(part => Uint8Array.from(atob(part), c => c.charCodeAt(0)));
  if (salt.length !== 16 || iv.length !== 12 || data.length < 16) throw new Error("Invalid post");
  const { key } = await createDiary(password, salt);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: context }, key, data);
  return new TextDecoder().decode(plain);
}

function postHeader(title, body, date) {
  if (!title.trim() || !body.trim()) throw new Error("请填写标题和正文。");
  if (/[\r\n<>]/.test(title)) throw new Error("请使用单行纯文本标题。");
  return ["---", "title: " + JSON.stringify(title.trim()), "date: " + date.toISOString()];
}

// Also used by offline writers that already have the author's chosen password.
export async function lockedPostSource({ title, body, date, password }) {
  if (!password) throw new Error("请填写加密密码。");
  const header = postHeader(title, body, date);
  const payload = await seal(body, password);
  return [
    ...header, "layout: locked-post", "encrypted_body: " + JSON.stringify(payload),
    'excerpt: "Password required to read the full post."',
    "read_time: false", "share: false", "comments: false", "related: false",
    "---", "", "Password required to read the full post.", ""
  ].join("\n");
}

export async function preparePost({ title, body, protect, password, diaryBytes }) {
  const date = new Date();
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60).replace(/^-|-$/g, "");
  const filename = date.toISOString().slice(0, 10) + "-" + (slug || "post") + "-" + crypto.randomUUID().slice(0, 8) + ".md";
  if (protect === false) {
    return { filename, source: [...postHeader(title, body, date), "---", "", body, ""].join("\n"), protect };
  }

  // Fail closed: verification or encryption errors must never produce a public draft.
  if (!diaryBytes) throw new Error("请先在当前浏览器中连接科研日记，再用同一个密码为文章加密。");
  try {
    await openDiary(diaryBytes, password);
  } catch {
    throw new Error("日记密码不正确，或本机日记无法读取。文章尚未导出或发布。");
  }
  const source = await lockedPostSource({ title, body, date, password });
  return { filename, source, protect: true };
}
