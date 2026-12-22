import {
  createDiary, encryptDiary, openDiary, isDay, openDatabase, readVault, writeVault, WriteConflict
} from "./diary-vault.js";

const $ = id => document.getElementById(id);
const fields = [$("progress"), $("questions"), $("plan")];
const idleLimit = 10 * 60 * 1000;
let db, session, saveTimer, idleTimer, lastActivity;
let generation = 0;
let lockedDraft;

function today() {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")].join("-");
}

function showGate(existing) {
  $("loading").hidden = true;
  $("access").hidden = false;
  $("access").reset();
  $("prompt").textContent = existing ? "解锁日记" : "设置日记密码";
  $("hint").textContent = existing
    ? "输入密码，继续记录科研进展。"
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
    showGate(Boolean(await readVault(db)));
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
    const vault = lockedDraft || await readVault(db);
    if (existing !== Boolean(vault)) {
      showGate(Boolean(vault));
      error.textContent = "本机日记已在其他页面更改，请重新输入密码。";
      return;
    }
    const diary = vault ? await openDiary(vault.bytes, password) : await createDiary(password);
    if (attempt !== generation) return;
    const revision = vault ? vault.revision : await writeVault(db, await encryptDiary(diary), 0);
    if (attempt === generation) startSession(diary, revision);
  } catch (e) {
    error.textContent = existing ? "密码不正确或日记数据已损坏。" :
      e instanceof WriteConflict ? "其他页面已创建日记，请刷新后解锁。" : "无法保存日记，请检查浏览器存储权限和空间。";
    $("password").focus();
  } finally {
    $("enter").disabled = $("restore").disabled = false;
  }
});

function startSession(diary, revision) {
  session = { ...diary, revision, dirty: Boolean(lockedDraft) };
  lockedDraft = null;
  $("access").reset();
  $("gate").hidden = true;
  $("tools").hidden = $("journal").hidden = false;
  selectDay(today());
  if (session.dirty) save();
  lastActivity = Date.now();
  resetIdleTimer();
}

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
  if (!session.dirty && !session.pending) status(entry ? "已加密保存" : "输入后自动保存");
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
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => save(), 700);
};

// All edits, including changes of day, live in the same encrypted snapshot.
// Coalesce edits that arrive while an earlier snapshot is being committed.
function save(book = session) {
  clearTimeout(saveTimer);
  if (book.pending) return book.pending;
  if (!book.dirty) return Promise.resolve(true);
  book.pending = persist(book);
  return book.pending;
}

async function persist(book) {
  try {
    if (book === session) status("正在保存…");
    while (book.dirty) {
      book.dirty = false;
      const bytes = await encryptDiary(book);
      book.revision = await writeVault(db, bytes, book.revision);
    }
    if (session === book) {
      renderHistory();
      status(book.entries[book.day] ? "已加密保存" : "输入后自动保存");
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
  else save();
};
document.addEventListener("keydown", event => {
  if (session && !$("backup").open && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    $("save").click();
  }
});
$("delete").onclick = () => {
  const book = session;
  if (!confirm("确定删除 " + book.day + " 的日记吗？此操作无法撤销。")) return;
  delete book.entries[book.day];
  book.dirty = true;
  selectDay(book.day);
  save();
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
      const revision = await writeVault(db, bytes, 0);
      if (attempt !== generation || !backup.open) return;
      backup.close();
      startSession(imported, revision);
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
      if (await save() && book === session) status("已导入 " + missing.length + " 篇日记");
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
  $("access").reset();
  backup.close();
  $("backup-form").reset();
  const book = session;
  if (!book) return;
  session = null;
  $("gate").hidden = false;
  $("journal").hidden = $("tools").hidden = $("access").hidden = true;
  fields.forEach(field => { field.value = ""; });
  $("search").value = $("date").value = "";
  $("entries").replaceChildren();
  $("count").textContent = $("weekday").textContent = "";
  status("");
  // If disk writes fail, keep only an encrypted recovery copy behind the lock.
  if (!await save(book)) {
    lockedDraft = { revision: book.revision, bytes: await encryptDiary(book) };
  }
  showGate(true);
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
  if (document.hidden && session) save();
  if (!document.hidden && session && Date.now() - lastActivity >= idleLimit) lock();
});
window.addEventListener("beforeunload", event => {
  if (session?.dirty || session?.pending || lockedDraft) {
    event.preventDefault();
    event.returnValue = true;
  }
});
window.addEventListener("pagehide", lock);
initialize();
