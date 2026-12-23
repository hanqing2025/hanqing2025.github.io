import { openDatabase, readVault } from "./diary-vault.js";
import { base64, preparePost } from "./blog-post.js";
import { setupMarkdownEditor } from "./blog-editor.js";

const $ = id => document.getElementById(id);
const editor = $("compose");
const confirmation = $("confirm");
let pending, dirty = false, generation = 0;

function visibility() {
  const locked = $("protect").checked;
  $("visibility").textContent = locked ? "正文加密" : "公开";
  $("check-diary").hidden = $("diary-password").disabled = !locked;
  $("diary-password").value = "";
  $("notice").textContent = locked
    ? "只有标题和日期公开。正文在浏览器中加密，密文保存在公开仓库。请使用强密码，切勿在标题里写敏感信息。"
    : "默认公开。发布后，任何人都可以阅读正文，公开仓库和 RSS 也会保留内容。";
  $("publish").textContent = locked ? "发布加密文章" : "发布公开文章";
  $("error").textContent = "";
}
$("protect").onchange = visibility;
editor.oninput = () => {
  dirty = Boolean($("headline").value || $("body").value);
  $("status").textContent = "草稿只在当前页面中，离开前请下载或发布。";
};

async function localDiary() {
  const db = await openDatabase();
  try {
    return (await readVault(db))?.bytes;
  } finally {
    db.close();
  }
}

function download(post) {
  const link = document.createElement("a");
  link.download = post.filename;
  link.href = URL.createObjectURL(new Blob([post.source], { type: "text/markdown;charset=utf-8" }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  $("status").textContent = (post.protect ? "已生成加密文件" : "已生成公开文件") +
    "。将它提交到主页仓库的 _posts/ 目录即可发布。";
}

editor.onsubmit = async event => {
  event.preventDefault();
  const attempt = generation;
  const protect = $("protect").checked;
  const password = $("diary-password").value;
  $("diary-password").value = "";
  $("error").textContent = "";
  editor.inert = true;
  try {
    const post = await preparePost({
      title: $("headline").value, body: $("body").value, protect, password,
      diaryBytes: protect ? await localDiary() : undefined
    });
    if (attempt !== generation) return;
    if (event.submitter === $("download")) {
      download(post);
      dirty = false;
      return;
    }
    pending = post;
    $("confirm-title").textContent = post.protect ? "发布加密文章" : "发布公开文章";
    $("summary").textContent = "《" + $("headline").value.trim() + "》" + (post.protect
      ? "的标题和日期会公开，阅读正文需要日记密码。"
      : "的标题和全文都将公开。以后再加锁也无法撤回公开的历史版本。");
    $("send-error").textContent = "";
    confirmation.showModal();
  } catch (error) {
    $("error").textContent = error.name === "Error" ? error.message : "无法生成文章，请检查浏览器的加密和存储权限。";
  } finally {
    editor.inert = false;
  }
};

// A separate, one-use homepage credential. Never retrieve the diary token or
// send a request before the author confirms the visibility of this exact file.
async function publish(post, token) {
  if (!/^github_pat_[A-Za-z0-9_]+$/.test(token)) throw new Error("请使用 GitHub 精细授权令牌。");
  const response = await fetch("https://api.github.com/repos/hanqing2025/hanqing2025.github.io/contents/_posts/" + post.filename, {
    method: "PUT", credentials: "omit", redirect: "error", cache: "no-store",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", Accept: "application/vnd.github+json" },
    body: JSON.stringify({
      branch: "main", message: "Add blog post", content: base64(new TextEncoder().encode(post.source))
    }),
    signal: AbortSignal.timeout(30000)
  });
  if ([401, 403, 404].includes(response.status)) throw new Error("请检查主页发布令牌的有效期、仓库和 Contents 权限。");
  if (response.status !== 201) throw new Error("未确认发布，请先检查主页仓库中的 _posts/ 目录。");
}

$("cancel").onclick = () => confirmation.close();
confirmation.oncancel = event => { if ($("submit").disabled) event.preventDefault(); };
confirmation.onclose = () => {
  pending = null;
  $("send").reset();
  $("summary").textContent = "";
};
$("send").onsubmit = async event => {
  event.preventDefault();
  if (!pending || $("submit").disabled) return;
  const attempt = generation;
  const token = $("token").value.trim();
  $("token").value = "";
  $("submit").disabled = $("cancel").disabled = true;
  $("submit").textContent = "正在提交…";
  try {
    await publish(pending, token);
    if (attempt !== generation) return;
    const mode = pending.protect ? "加密" : "公开";
    confirmation.close();
    editor.reset();
    visibility();
    dirty = false;
    $("status").textContent = mode + "文章已提交。GitHub Pages 构建完成后可在 Blog 查看。";
  } catch (error) {
    $("send-error").textContent = error.name === "Error" ? error.message : "未收到 GitHub 确认，请检查网络和主页仓库后再重试。";
  } finally {
    $("submit").disabled = $("cancel").disabled = false;
    $("submit").textContent = "确认发布";
  }
};

window.addEventListener("beforeunload", event => {
  if (dirty) {
    event.preventDefault();
    event.returnValue = true;
  }
});
window.addEventListener("pagehide", () => {
  generation++;
  dirty = false;
  pending = null;
  confirmation.close();
  $("send").reset();
  editor.reset();
  visibility();
});
if (window.top !== window.self || !window.crypto?.subtle) {
  $("error").textContent = "请直接在安全的浏览器窗口中打开写作页。";
} else {
  setupMarkdownEditor(editor);
  visibility();
  editor.inert = false;
}
