import { readPost } from "./blog-post.js";
import { renderMarkdown } from "./blog-markdown.js";
import { addDataBars } from "./blog-charts.js";

const $ = id => document.getElementById(id);
const form = $("unlock");
const article = $("full-post");
const timeout = 10 * 60 * 1000;
let generation = 0, lastActivity, timer;

function lock() {
  generation++;
  clearTimeout(timer);
  article.replaceChildren();
  article.hidden = $("relock").hidden = true;
  form.hidden = false;
  form.reset();
  $("error").textContent = "";
}

function touch() {
  if (article.hidden) return;
  if (Date.now() - lastActivity >= timeout) return lock();
  lastActivity = Date.now();
  clearTimeout(timer);
  timer = setTimeout(lock, timeout);
}

form.onsubmit = async event => {
  event.preventDefault();
  const attempt = ++generation;
  const password = $("password").value;
  form.reset();
  $("error").textContent = "";
  $("read").disabled = true;
  try {
    const text = await readPost($("sealed-post").content.textContent.trim(), password);
    if (attempt !== generation) return;
    renderMarkdown(article, text);
    if (article.hasAttribute("data-bars")) addDataBars(article);
    form.hidden = true;
    article.hidden = $("relock").hidden = false;
    lastActivity = Date.now();
    touch();
    article.focus({ preventScroll: true });
  } catch {
    if (attempt === generation) {
      $("error").textContent = "Incorrect password or damaged post. Please try again.";
      $("password").focus();
    }
  } finally {
    $("read").disabled = false;
  }
};
$("relock").onclick = lock;
for (const event of ["keydown", "pointerdown", "wheel", "scroll"]) {
  document.addEventListener(event, touch, { passive: true });
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && Date.now() - lastActivity >= timeout) lock();
});
window.addEventListener("pagehide", lock);
$("read").textContent = "Read full post";
if (window.top !== window.self || !window.crypto?.subtle) {
  $("error").textContent = "Open this page directly in a secure browser.";
} else {
  $("password").disabled = $("read").disabled = false;
}
