// Only this private repository is a valid destination, even after a rename or transfer.
const repository = "/repos/hanqing2025/research-diary";
const file = "vault.diary";
const oid = /^[a-f0-9]{40}$/;
const authorizationError = "请使用只授权给 research-diary、具有 Contents 读写权限的有效令牌。";

export class SyncError extends Error {
  constructor(message, kind = "stop") {
    super(message);
    this.kind = kind;
  }
}

// No caller-provided URL, redirects, cookies or tokens in URLs. Never echo an
// API error body, which can contain details of the request.
async function request(token, path, body) {
  if (!/^github_pat_[A-Za-z0-9_]+$/.test(token)) throw new SyncError(authorizationError, "auth");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const headers = { Accept: "application/vnd.github+json", Authorization: "Bearer " + token };
    if (body) headers["Content-Type"] = "application/json";
    const response = await fetch("https://api.github.com" + path, {
      method: body ? "PUT" : "GET", headers, body: body && JSON.stringify(body),
      cache: "no-store", redirect: "error", credentials: "omit", signal: controller.signal
    });
    const code = response.status;
    if (code === 429 || (code === 403 && response.headers.get("x-ratelimit-remaining") === "0")) {
      throw new SyncError("GitHub 请求过于频繁，稍后会自动重试。", "retry");
    }
    if ([401, 403, 404].includes(code)) throw new SyncError(authorizationError, "auth");
    if (body && [409, 422].includes(code)) {
      throw new SyncError("云端版本已变化，将重新读取并合并。", "stale");
    }
    if (!response.ok) {
      throw new SyncError("GitHub 同步失败（" + code + "）。", code >= 500 ? "retry" : "stop");
    }
    return await response.json();
  } catch (error) {
    if (error instanceof SyncError) throw error;
    throw new SyncError("暂时无法连接 GitHub，联网后会自动重试。", "retry");
  } finally {
    clearTimeout(timer);
  }
}

async function verifyRepository(token) {
  const info = await request(token, repository);
  if (info.id !== 1507409433 || info.full_name !== "hanqing2025/research-diary" ||
      info.private !== true || info.visibility !== "private" || info.archived || info.disabled) {
    throw new SyncError("仓库身份或私有状态异常，已停止同步。");
  }
}

export async function authorize(token) {
  const account = await request(token, "/user");
  if (account.login !== "hanqing2025") throw new SyncError("请使用 hanqing2025 账号授权。", "auth");
  return readRemote(token);
}

function fromBase64(content) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(content);
  return Uint8Array.from(atob(content), char => char.charCodeAt(0));
}

function toBase64(bytes) {
  if (bytes.toBase64) return bytes.toBase64();
  let data = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    data += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(data);
}

export async function readRemote(token, base) {
  await verifyRepository(token);
  // List the initialized repository first. A 404 is never treated as an empty diary.
  const files = await request(token, repository + "/contents?ref=main");
  if (!Array.isArray(files)) throw new SyncError("无法核对仓库文件。");
  const entry = files.find(item => item.path === file);
  if (!entry) {
    if (base) throw new SyncError("云端文件已移除。请先检查私有仓库，已暂停提交。");
    return null;
  }
  if (entry.type !== "file" || !oid.test(entry.sha)) throw new SyncError("云端文件格式异常。");
  if (entry.sha === base?.sha) return base;
  // A blob read pins the bytes to this revision and also works above 1 MiB.
  const blob = await request(token, repository + "/git/blobs/" + entry.sha);
  if (blob.sha !== entry.sha || blob.encoding !== "base64") throw new SyncError("云端版本校验失败。");
  const bytes = fromBase64(blob.content);
  if (bytes.length !== entry.size) throw new SyncError("云端文件不完整。");
  return { sha: entry.sha, bytes };
}

export async function commitDiary(token, bytes, expectedSha) {
  await verifyRepository(token);
  const result = await request(token, repository + "/contents/" + file, {
    message: "Update encrypted journal", branch: "main", content: toBase64(bytes), sha: expectedSha
  });
  if (!oid.test(result.content?.sha)) throw new SyncError("未收到提交确认，将重新核对。", "retry");
  return { sha: result.content.sha, bytes };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Use the last acknowledged snapshot as the common ancestor. Missing dates
// represent deletions. Never guess between two competing edits or edit/delete.
export function mergeEntries(base, local, remote) {
  const entries = {};
  const conflicts = [];
  const dates = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)]);
  for (const date of dates) {
    const before = base[date], here = local[date], there = remote[date];
    let next;
    if (same(here, before) || same(here, there)) next = there;
    else if (same(there, before)) next = here;
    else if (here && there) {
      const values = here.map((value, i) => {
        const old = before?.[i] ?? "";
        if (value === old || value === there[i]) return there[i];
        if (there[i] === old) return value;
        return null;
      });
      if (values.includes(null)) conflicts.push(date);
      else next = values;
    } else conflicts.push(date);
    if (next) entries[date] = next;
  }
  return { entries, conflicts };
}

export function sameEntries(a, b) {
  return Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every(date => same(a[date], b[date]));
}
