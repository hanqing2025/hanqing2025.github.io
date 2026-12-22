import {
  createDiary, encryptDiary, openDiary, isDay, openDatabase, readVault, writeVault, WriteConflict,
  readEntries, sealToken, unsealToken
} from "./diary-vault.js?v=2";
import { authorize, commitDiary, readRemote, mergeEntries, sameEntries, SyncError } from "./diary-sync.js";

const $ = id => document.getElementById(id);
const fields = [$("progress"), $("questions"), $("plan")];
const idleLimit = 10 * 60 * 1000;
let db, session, saveTimer, idleTimer, lastActivity;
let generation = 0;
let lockedDraft, setup, syncTimer, closing;
const connect = $("connect");
const authorization = $("authorization");
const conflict = $("conflict");

function today() {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")].join("-");
}

function showGate(vault) {
  $("loading").hidden = true;
  $("setup").append(connect);
  connect.reset();
  connect.hidden = Boolean(vault || setup);
  $("access").hidden = !connect.hidden;
  $("remote-secret").hidden = true;
  $("token-error").textContent = "";
  $("connect-title").textContent = "连接私有日记";
  $("connect-hint").textContent = "首次使用此浏览器，请授权访问 GitHub 私有仓库。令牌仅在本机加密保存。";
  if (!connect.hidden) return;
  const existing = Boolean(vault || setup?.remote);
  $("access").reset();
  $("prompt").textContent = existing ? "解锁日记" : "设置日记密码";
  $("hint").textContent = existing
    ? (vault && !vault.auth ? "先用原密码解锁本机日记，再连接私有仓库同步已有记录。" : "输入密码，继续记录科研进展。")
    : "请设置至少 12 个字符的专用密码。忘记密码后无法找回日记。";
  $("password").autocomplete = existing ? "off" : "new-password";
  $("password").placeholder = existing ? "输入密码" : "至少 12 个字符";
  $("repeat").hidden = $("confirmation").disabled = $("restore").hidden = existing;
  $("enter").textContent = existing ? "解锁日记" : "创建日记";
  $("access-error").textContent = lockedDraft ? "上次保存失败，日记暂存在本页。请解锁后导出备份。" : "";
}

async function initialize() {
  if (!window.isSecureContext || !window.crypto?.subtle || window.top !== window.self) {
    $("loading").textContent = "请使用支持加密的浏览器，通过 HTTPS 或 localhost 独立打开本页。";
    return;
  }
  try {
    db = await openDatabase();
    showGate(await readVault(db));
  } catch {
    $("loading").textContent = "无法读取本地存储。请允许此网站保存数据后刷新。";
  }
}

$("access").addEventListener("submit", async event => {
  event.preventDefault();
  const existing = $("confirmation").disabled;
  const password = $("password").value;
  const error = $("access-error");
  if (!existing && Array.from(password.trim()).length < 12) {
    error.textContent = "请使用至少 12 个字符，首尾空格不计入长度。";
    return;
  }
  if (!existing && password !== $("confirmation").value) {
    error.textContent = "两次输入的密码不一致。";
    return;
  }
  const attempt = generation;
  $("enter").disabled = $("restore").disabled = true;
  $("access").reset();
  error.textContent = "";
  try {
    await closing;
    const vault = lockedDraft || await readVault(db);
    if (existing !== Boolean(vault || setup?.remote) || (setup && vault)) {
      setup = null;
      showGate(vault);
      error.textContent = "本机日记已在其他页面更改，请重新输入密码。";
      return;
    }
    const source = vault || setup?.remote;
    const diary = source ? await openDiary(source.bytes, password) : await createDiary(password);
    if (attempt !== generation) return;
    if (vault) {
      const token = vault.auth ? await unsealToken(diary.key, vault.auth).catch(() => null) : null;
      if (attempt === generation) startSession(diary, vault, token);
    } else {
      await provision(diary, setup.remote?.bytes || await encryptDiary(diary), attempt);
    }
  } catch (e) {
    error.textContent = existing ? "密码不正确或日记数据已损坏。" :
      e instanceof WriteConflict ? "其他页面已创建日记，请刷新后解锁。" : "无法保存日记，请检查浏览器存储权限和空间。";
    $("password").focus();
  } finally {
    $("enter").disabled = $("restore").disabled = false;
  }
});

async function provision(diary, bytes, attempt) {
  if (attempt !== generation || !setup) return;
  const { token, remote } = setup;
  const vault = { auth: await sealToken(diary.key, token), base: remote, bytes };
  if (attempt !== generation) return;
  vault.revision = await writeVault(db, bytes, 0, vault);
  if (attempt === generation) startSession(diary, vault, token);
}

function startSession(diary, vault, token) {
  session = { ...diary, ...vault, token, dirty: Boolean(lockedDraft) };
  setup = null;
  lockedDraft = null;
  $("access").reset();
  $("gate").hidden = true;
  $("renew").disabled = false;
  $("tools").hidden = $("journal").hidden = false;
  selectDay(today());
  if (session.dirty) save();
  lastActivity = Date.now();
  resetIdleTimer();
  setEditable(Boolean(token));
  if (token) synchronize();
  else {
    cloudStatus("请连接私有仓库以同步并开始编辑。", true);
    showAuthorization();
  }
}

function setEditable(editable) {
  for (const field of fields) field.readOnly = !editable;
  for (const id of ["save", "delete", "import"]) $(id).disabled = !editable;
}

function cloudStatus(message, error = false) {
  $("cloud-status").textContent = message;
  $("cloud-status").classList.toggle("error", error);
  $("sync").textContent = session?.token ? "立即同步" : "连接仓库";
}

function showAuthorization() {
  if (!session || session.syncing) return;
  clearTimeout(syncTimer);
  $("renew-form").append(connect);
  connect.hidden = false;
  $("connect-title").textContent = session.auth ? "更新设备授权" : "同步已有日记";
  $("connect-hint").textContent = session.auth
    ? "新令牌会替换本机保存的授权。"
    : "连接后，本机已有日记将加密同步到私有仓库。令牌仅在本机加密保存。";
  $("token-error").textContent = "";
  $("remote-secret").hidden = true;
  authorization.showModal();
}
$("renew").onclick = showAuthorization;
$("close-auth").onclick = () => authorization.close();
authorization.onclose = () => {
  generation++;
  connect.reset();
  if (session?.token) scheduleSync(0);
};

connect.onsubmit = async event => {
  event.preventDefault();
  const token = $("token").value.trim();
  const password = $("remote-password").value;
  $("remote-password").value = "";
  const book = session;
  const attempt = generation;
  const active = () => generation === attempt && (!book || (authorization.open && session === book));
  $("authorize").disabled = true;
  $("token-error").textContent = "";
  $("authorize").textContent = "正在核对私有仓库…";
  try {
    const remote = await authorize(token);
    if (!active()) return;
    if (!book) {
      setup = { token, remote };
      showGate(null);
      clearTimeout(idleTimer);
      idleTimer = setTimeout(lock, idleLimit);
      $("password").focus();
      return;
    }
    if (book.base && !remote) throw new SyncError("云端文件已移除，已停止同步。");
    if (!await save(book) || !active()) throw new SyncError("请先解决本机保存错误。");

    // A browser from the local-only version can have a different salt/password.
    // Merge under the cloud key only after both copies are authenticated.
    let next = book;
    if (!book.base && remote) {
      let incoming;
      try {
        incoming = password ? await openDiary(remote.bytes, password) :
          { key: book.key, salt: book.salt, entries: await readEntries(remote.bytes, book) };
      } catch {
        $("remote-secret").hidden = false;
        throw new SyncError("请输入云端密码。合并后将使用云端密码解锁。");
      }
      if (!active()) return;
      const entries = await reconcile({}, book.entries, incoming.entries);
      next = { ...incoming, entries, base: remote };
    }
    if (!active()) return;
    const auth = await sealToken(next.key, token);
    const bytes = next === book ? book.bytes : await encryptDiary(next);
    if (!active()) return;
    const revision = await writeVault(db, bytes, book.revision, { auth, base: next.base });
    if (!active()) return;
    Object.assign(book, { key: next.key, salt: next.salt, base: next.base, entries: next.entries,
      auth, token, revision, bytes, paused: false });
    setEditable(true);
    selectDay(book.day);
    cloudStatus("正在同步…");
    authorization.close();
  } catch (error) {
    if (active()) $("token-error").textContent = error instanceof SyncError ? error.message :
      "无法保存设备授权，请检查存储空间和其他标签页。";
  } finally {
    $("authorize").disabled = false;
    $("authorize").textContent = "连接私有仓库";
  }
};

// Reconcile with the last successful commit. A same-field conflict is never
// published until the owner has compared both versions.
async function reconcile(base, local, remote, book = session) {
  const { entries, conflicts } = mergeEntries(base, local, remote);
  for (const date of conflicts) {
    if (!book || session !== book) throw new SyncError("重新解锁后请处理冲突。");
    const here = local[date], there = remote[date];
    const describe = entry => entry ? ["进展", "思考", "计划"].map((title, i) =>
      title + "\n" + (entry[i] || "（空）")).join("\n\n") : "（已删除）";
    $("conflict-date").textContent = date + " 的记录有冲突，请选择要同步的内容。";
    $("local-version").textContent = describe(here);
    $("cloud-version").textContent = describe(there);
    $("keep-both").hidden = !here || !there;
    conflict.returnValue = "";
    const choice = await new Promise(resolve => {
      conflict.onclose = () => {
        $("local-version").textContent = $("cloud-version").textContent = $("conflict-date").textContent = "";
        resolve(conflict.returnValue);
      };
      conflict.showModal();
    });
    if (!choice || session !== book) throw new SyncError("存在冲突，点击立即同步继续处理。");
    let selected = choice === "local" ? here : there;
    if (choice === "both") {
      selected = here.map((text, i) => text === there[i] || !there[i] ? text :
        !text ? there[i] : text + "\n\n【另一设备】\n" + there[i]);
    }
    if (selected) entries[date] = selected;
  }
  return entries;
}
$("pause").onclick = () => conflict.close("");
for (const choice of ["local", "remote", "both"]) {
  $("keep-" + choice).onclick = () => conflict.close(choice);
}

function scheduleSync(delay) {
  if (!session?.token || session.paused || authorization.open) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => synchronize(), delay);
}

async function syncOnce(book) {
  if (!await save(book)) throw new SyncError("本机写入失败，已暂停上传。");
  const remote = await readRemote(book.token, book.base);
  const base = book.base ? await readEntries(book.base.bytes, book) : {};
  let incoming = base;
  if (remote && remote.sha !== book.base?.sha) {
    try {
      incoming = await readEntries(remote.bytes, book);
    } catch {
      throw new SyncError("云端日记密码或格式不一致，未覆盖任一版本。", book.base ? "stop" : "auth");
    }
    const merged = await reconcile(base, book.entries, incoming, book);
    const refresh = JSON.stringify(book.entries[book.day]) !== JSON.stringify(merged[book.day]);
    book.entries = merged;
    book.base = remote;
    // A pure pull can cache the verified ciphertext without encrypting it twice.
    if (!book.pending && !book.dirty && sameEntries(merged, incoming)) {
      book.bytes = remote.bytes;
      book.metadataDirty = true;
    } else book.dirty = true;
    if (refresh && book === session) selectDay(book.day);
  }
  if (!await save(book)) throw new SyncError("本机写入失败，已暂停上传。");
  if (!remote || !sameEntries(book.entries, incoming)) {
    // Commit exactly the snapshot that was saved locally. Edits made while
    // GitHub is responding belong to the next commit, never to this base.
    const bytes = book.bytes;
    book.base = await commitDiary(book.token, bytes, remote?.sha);
    book.metadataDirty = true;
    if (!await save(book)) throw new SyncError("已提交，本机状态更新失败，请重新解锁。");
    if (book.bytes !== bytes) book.again = true;
  }
}

function synchronize(book = session) {
  if (!book?.token || book.paused || authorization.open) return;
  if (book.syncing) {
    book.again = true;
    return book.syncing;
  }
  if (book === session) {
    clearTimeout(syncTimer);
    cloudStatus("正在同步私有仓库…");
    $("renew").disabled = true;
  }
  book.syncing = runSync(book);
  return book.syncing;
}

async function runSync(book) {
  try {
    let attempts = 0;
    do {
      book.again = false;
      try {
        await syncOnce(book);
      } catch (error) {
        if (error.kind !== "stale" || ++attempts > 2) throw error;
        book.again = true;
      }
    } while (book.again);
    if (session === book) {
      cloudStatus("已同步到 GitHub 私有仓库");
      if (!document.hidden) scheduleSync(90000);
    }
  } catch (error) {
    if (book !== session) return;
    if (error.kind === "auth") {
      book.token = null;
      setEditable(false);
    }
    book.paused = error.kind !== "retry";
    cloudStatus(error instanceof SyncError ? error.message : "无法验证日记，已暂停同步。", true);
    if (!book.paused && !document.hidden) scheduleSync(60000);
  } finally {
    book.syncing = null;
    if (book === session) $("renew").disabled = false;
  }
}

$("sync").onclick = () => {
  if (!session.token) return showAuthorization();
  session.paused = false;
  synchronize();
};
window.addEventListener("online", () => scheduleSync(0));

function status(message, error = false) {
  $("status").textContent = message;
  $("status").classList.toggle("error", error);
}

function selectDay(day) {
  session.day = $("date").value = day;
  $("weekday").textContent = new Date(day + "T12:00:00").toLocaleDateString("zh-CN", { weekday: "long" });
  const entry = session.entries[day];
  fields.forEach((field, i) => { field.value = entry?.[i] ?? ""; });
  $("delete").hidden = !entry;
  if (!session.dirty && !session.pending) status(entry ? "本机已加密保存" : "输入后自动保存");
  renderHistory();
}

function renderHistory() {
  const { entries, day } = session;
  const dates = Object.keys(entries).sort().reverse();
  const query = $("search").value.trim().toLowerCase();
  $("count").textContent = "已记录 " + dates.length + " 天";
  const list = $("entries");
  list.replaceChildren();
  for (const date of dates) {
    const fields = entries[date];
    if (query && !date.includes(query) && !fields.some(text => text.toLowerCase().includes(query))) continue;
    const button = document.createElement("button");
    button.dataset.day = date;
    if (date === day) button.setAttribute("aria-current", "date");
    const preview = document.createElement("span");
    preview.textContent = fields.find(text => text.trim())?.trim().slice(0, 80) || "空白记录";
    button.append(date, preview);
    list.append(button);
  }
  if (!list.childElementCount) {
    list.textContent = query ? "没有匹配的记录" : "写下第一篇日记后，可以在这里回顾。";
  }
}

$("today").onclick = () => selectDay(today());
$("date").onchange = () => selectDay(isDay($("date").value) ? $("date").value : session.day);
$("search").oninput = renderHistory;
$("entries").onclick = event => {
  const button = event.target.closest("button");
  if (button) {
    selectDay(button.dataset.day);
    $("date").scrollIntoView({ block: "nearest" });
  }
};

$("editor").oninput = () => {
  const { day, entries } = session;
  const values = fields.map(field => field.value);
  if (!entries[day] && !values.some(value => value.trim())) return;
  entries[day] = values;
  session.dirty = true;
  $("delete").hidden = false;
  status("尚未保存");
  if (session.token && !session.paused) cloudStatus("等待同步");
  scheduleSync(4500);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => save(), 700);
};

// All edits, including changes of day, live in the same encrypted snapshot.
// Coalesce edits that arrive while an earlier snapshot is being committed.
function save(book = session) {
  if (book === session) clearTimeout(saveTimer);
  if (book.pending) return book.pending;
  if (!book.dirty && !book.metadataDirty) return Promise.resolve(true);
  book.pending = persist(book);
  return book.pending;
}

async function persist(book) {
  try {
    if (book === session) status("正在保存…");
    while (book.dirty || book.metadataDirty) {
      const changed = book.dirty;
      book.dirty = book.metadataDirty = false;
      const { auth, base } = book;
      const bytes = changed ? await encryptDiary(book) : book.bytes;
      book.revision = await writeVault(db, bytes, book.revision, { auth, base });
      book.bytes = bytes;
    }
    if (session === book) {
      renderHistory();
      status(book.entries[book.day] ? "本机已加密保存" : "输入后自动保存");
    }
    return true;
  } catch (error) {
    book.dirty = true;
    if (session === book) {
      status(error instanceof WriteConflict ? "其他页面已更新。请先导出本页备份，再刷新。" :
        "保存失败，请导出备份并检查存储空间。", true);
    }
    return false;
  } finally {
    book.pending = null;
  }
}

$("save").onclick = () => {
  if (!session.entries[session.day] && !session.dirty) status("请先写下记录");
  else {
    save();
    synchronize();
  }
};
document.addEventListener("keydown", event => {
  if (session && !$("backup").open && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    $("save").click();
  }
});
$("delete").onclick = () => {
  const book = session;
  if (!confirm("确定删除 " + book.day + " 的日记吗？删除将同步到其他设备，历史提交中仍保留旧密文。")) return;
  delete book.entries[book.day];
  book.dirty = true;
  selectDay(book.day);
  save();
  synchronize();
};

$("export").onclick = async () => {
  const book = session;
  try {
    // Export the editor's current state even if the browser could not save it.
    const bytes = await encryptDiary(book);
    if (book !== session) return;
    const link = document.createElement("a");
    link.download = "research-" + today() + ".diary";
    link.href = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  } catch {
    if (book === session) status("导出失败，请重试。", true);
  }
};

const backup = $("backup");
$("restore").onclick = $("import").onclick = () => {
  $("import-hint").textContent = session
    ? "只添加本机缺少的日期。已有记录和当前日记密码将保留。"
    : "恢复后，使用备份原来的密码解锁日记。";
  $("import-error").textContent = "";
  backup.showModal();
};
$("cancel").onclick = () => backup.close();
backup.onclose = () => {
  generation++;
  $("backup-form").reset();
};
$("backup-form").onsubmit = async event => {
  event.preventDefault();
  const attempt = generation;
  const password = $("backup-password").value;
  $("backup-password").value = "";
  $("confirm-import").disabled = true;
  $("import-error").textContent = "";
  try {
    const bytes = new Uint8Array(await $("file").files[0].arrayBuffer());
    const imported = await openDiary(bytes, password);
    if (attempt !== generation || !backup.open) return;
    if (!session) {
      await provision(imported, bytes, attempt);
      backup.close();
    } else {
      const book = session;
      const missing = Object.keys(imported.entries).filter(day => !book.entries[day]);
      if (!missing.length) {
        $("import-error").textContent = "备份中没有可新增的日期，已有记录未更改。";
        return;
      }
      for (const day of missing) book.entries[day] = imported.entries[day];
      backup.close();
      book.dirty = true;
      selectDay(book.day);
      if (await save() && book === session) {
        status("已导入 " + missing.length + " 篇日记");
        synchronize();
      }
    }
  } catch (error) {
    $("import-error").textContent = error instanceof WriteConflict ? "已有本机日记，请刷新并解锁后再导入。" :
      "无法导入，请检查备份文件、密码和本机存储空间。";
  } finally {
    $("confirm-import").disabled = false;
  }
};

async function lock() {
  generation++;
  clearTimeout(idleTimer);
  clearTimeout(saveTimer);
  clearTimeout(syncTimer);
  setup = null;
  $("access").reset();
  connect.reset();
  conflict.close("");
  authorization.close();
  backup.close();
  $("backup-form").reset();
  const book = session;
  if (!book) {
    if (!db) return;
    showGate(lockedDraft || await readVault(db));
    return;
  }
  session = null;
  $("gate").hidden = false;
  $("journal").hidden = $("tools").hidden = $("access").hidden = true;
  fields.forEach(field => { field.value = ""; });
  $("search").value = $("date").value = "";
  $("entries").replaceChildren();
  $("count").textContent = $("weekday").textContent = "";
  $("local-version").textContent = $("cloud-version").textContent = $("conflict-date").textContent = "";
  status("");
  // If disk writes fail, keep only an encrypted recovery copy behind the lock.
  if (!await save(book)) {
    lockedDraft = { revision: book.revision, bytes: await encryptDiary(book), auth: book.auth, base: book.base };
  } else if (book.syncing || book.bytes !== book.base?.bytes) {
    closing = synchronize(book);
  }
  showGate(lockedDraft || book);
}
$("lock").onclick = lock;

function resetIdleTimer() {
  if (!session) return;
  if (Date.now() - lastActivity >= idleLimit) {
    lock();
    return;
  }
  lastActivity = Date.now();
  clearTimeout(idleTimer);
  idleTimer = setTimeout(lock, idleLimit);
}

for (const event of ["keydown", "pointerdown", "input", "wheel"]) {
  document.addEventListener(event, resetIdleTimer, { passive: true });
}
document.addEventListener("visibilitychange", () => {
  if (!session) return;
  if (document.hidden) {
    if (session.dirty || session.pending) save();
    if (session.bytes !== session.base?.bytes || session.pending) synchronize();
  } else if (Date.now() - lastActivity >= idleLimit) lock();
  else scheduleSync(0);
});
window.addEventListener("beforeunload", event => {
  if (session?.dirty || session?.pending || lockedDraft) {
    event.preventDefault();
    event.returnValue = true;
  }
});
window.addEventListener("pagehide", lock);
initialize();
