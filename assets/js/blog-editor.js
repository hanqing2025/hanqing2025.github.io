import { renderMarkdown } from "./blog-markdown.js";

const inline = { bold: "**", italic: "*", strike: "~~", code: "`" };
const prefixes = { heading: "## ", quote: "> ", bullets: "- ", numbers: "1. " };

// Return both the replacement range and the part to select for the next edit.
export function formatSelection(source, start, end, format) {
  const selected = source.slice(start, end);
  function change(text, offset = 0, length = text.length) {
    return { start, end, text, from: start + offset, to: start + offset + length };
  }
  if (Object.hasOwn(inline, format)) {
    const marker = inline[format];
    if (source.slice(0, start).endsWith(marker) && source.slice(end).startsWith(marker)) {
      start -= marker.length;
      end += marker.length;
      return change(selected);
    }
    const text = selected || (format === "code" ? "代码" : "文字");
    return change(marker + text + marker, marker.length, text.length);
  }
  if (format === "link") {
    const label = selected || "链接文字";
    return change("[" + label + "](https://)", label.length + 3, 8);
  }
  if (Object.hasOwn(prefixes, format)) {
    start = source.slice(0, start).lastIndexOf("\n") + 1;
    if (end > start && selected.endsWith("\n")) end--;
    const next = source.indexOf("\n", end);
    end = next < 0 ? source.length : next;
    const lines = source.slice(start, end).split("\n");
    const prefix = index => format === "numbers" ? (index + 1) + ". " : prefixes[format];
    const remove = lines.every((line, i) => line.startsWith(prefix(i)));
    const text = lines.map((line, i) => remove ? line.slice(prefix(i).length) : prefix(i) + line).join("\n");
    if (!selected) return change(text, text.length, 0);
    return change(text);
  }
  if (format === "table") start = end;
  const before = source.slice(0, start);
  const after = source.slice(end);
  const left = !before || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const right = !after || after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
  if (format === "table") {
    return change(left + "| 列名一 | 列名二 |\n| --- | --- |\n| 内容 | 内容 |" + right, left.length + 2, 3);
  }
  const fence = selected.includes("```") ? "~~~" : "```";
  const text = selected || "代码";
  return change(left + fence + "\n" + text + "\n" + fence + right, left.length + 4, text.length);
}

export function setupMarkdownEditor(form) {
  const body = form.querySelector("#body");
  const preview = form.querySelector("#preview");
  const tools = form.querySelector("#md-tools");
  const count = form.querySelector("#md-count");
  const views = form.querySelectorAll("[data-view]");
  const wide = matchMedia("(min-width: 900px)");
  let frame;

  function syncScroll() {
    if (preview.hidden || body.hidden) return;
    const range = body.scrollHeight - body.clientHeight;
    if (range > 0) preview.scrollTop = body.scrollTop / range * (preview.scrollHeight - preview.clientHeight);
  }

  function update() {
    count.textContent = Array.from(body.value).length.toLocaleString("zh-CN") + " 字符";
    if (!preview.hidden) {
      renderMarkdown(preview, body.value);
      syncScroll();
    }
  }

  function view(mode) {
    for (const button of views) button.setAttribute("aria-pressed", button.dataset.view === mode);
    tools.hidden = body.hidden = mode === "preview";
    preview.hidden = mode === "edit";
    if (preview.hidden) preview.replaceChildren();
    update();
  }

  function format(name) {
    const edit = formatSelection(body.value, body.selectionStart, body.selectionEnd, name);
    body.focus({ preventScroll: true });
    body.setRangeText(edit.text, edit.start, edit.end);
    body.setSelectionRange(edit.from, edit.to);
    body.dispatchEvent(new Event("input", { bubbles: true }));
  }

  for (const button of views) button.onclick = () => view(button.dataset.view);
  tools.onclick = event => {
    const button = event.target.closest("[data-format]");
    if (button) format(button.dataset.format);
  };
  body.addEventListener("keydown", event => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.isComposing) return;
    const name = { b: "bold", i: "italic", k: "link" }[event.key.toLowerCase()];
    if (name) {
      event.preventDefault();
      format(name);
    }
  });
  body.addEventListener("input", () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(update);
  });
  body.addEventListener("scroll", syncScroll, { passive: true });
  body.addEventListener("invalid", () => { if (body.hidden) view("edit"); });
  const defaultView = () => view(wide.matches ? "split" : "edit");
  wide.addEventListener("change", defaultView);
  form.addEventListener("reset", () => {
    cancelAnimationFrame(frame);
    preview.replaceChildren();
    body.value = "";
    defaultView();
  });
  defaultView();
}
