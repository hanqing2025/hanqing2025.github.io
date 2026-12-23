import { readPost } from "./blog-post.js";

const $ = id => document.getElementById(id);
const form = $("unlock");
const article = $("full-post");
const timeout = 10 * 60 * 1000;
let generation = 0, lastActivity, timer;

// Render only text and a small set of Markdown blocks. Do not interpret HTML,
// run Liquid, or request images, scripts or other resources from private text.
function render(text) {
  const fragment = document.createDocumentFragment();
  let block;
  function append(tag) {
    const element = document.createElement(tag);
    fragment.append(element);
    return element;
  }
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("```")) {
      block = block?.localName === "pre" ? null : append("pre");
      continue;
    }
    if (block?.localName === "pre") {
      block.append(line + "\n");
      continue;
    }
    if (!line.trim()) {
      block = null;
      continue;
    }
    const heading = /^(#{1,6})\s+(.+)/.exec(line);
    const list = /^([-*+] |\d+\. )(.+)/.exec(line);
    if (heading) {
      append("h" + Math.min(6, heading[1].length + 1)).textContent = heading[2];
      block = null;
    } else if (list) {
      const tag = /^\d/.test(list[1]) ? "ol" : "ul";
      if (block?.localName !== tag) block = append(tag);
      const item = document.createElement("li");
      item.textContent = list[2];
      block.append(item);
    } else {
      const quote = line.startsWith("> ");
      const tag = quote ? "blockquote" : "p";
      if (block?.localName !== tag) block = append(tag);
      else block.append("\n");
      block.append(quote ? line.slice(2) : line);
    }
  }
  article.replaceChildren(fragment);
}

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
    render(text);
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
if (window.top !== window.self || !window.crypto?.subtle) {
  $("error").textContent = "Open this page directly in a secure browser.";
  $("password").disabled = $("read").disabled = true;
}
