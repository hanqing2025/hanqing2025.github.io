import { lexer } from "./lib/marked.esm.js";

// Share the same rendering rules between the draft and the unlocked post.
// Only construct known DOM elements. Never interpolate HTML or load images.
function append(parent, tag) {
  const element = document.createElement(tag);
  parent.append(element);
  return element;
}

function row(parent, cells) {
  const tr = append(parent, "tr");
  for (const cell of cells) {
    const column = append(tr, cell.header ? "th" : "td");
    if (cell.align) column.className = "align-" + cell.align;
    render(column, cell.tokens);
  }
}

function render(parent, tokens) {
  for (const token of tokens) {
    switch (token.type) {
      case "space": case "def":
        break;
      case "text":
        if (token.tokens) render(parent, token.tokens);
        else parent.append(token.text);
        break;
      case "paragraph":
        render(append(parent, "p"), token.tokens);
        break;
      case "heading":
        render(append(parent, "h" + Math.max(2, token.depth)), token.tokens);
        break;
      case "strong": case "em": case "del": case "blockquote":
        render(append(parent, token.type), token.tokens);
        break;
      case "hr": case "br":
        append(parent, token.type);
        break;
      case "codespan": case "code": {
        const target = token.type === "code" ? append(parent, "pre") : parent;
        append(target, "code").textContent = token.text;
        break;
      }
      case "list": {
        const list = append(parent, token.ordered ? "ol" : "ul");
        if (token.ordered && token.start !== 1) list.start = token.start;
        for (const item of token.items) render(append(list, "li"), item.tokens);
        break;
      }
      case "checkbox":
        parent.append(token.checked ? "☑ " : "☐ ");
        break;
      case "table": {
        const wrapper = append(parent, "div");
        wrapper.className = "table-scroll";
        const table = append(wrapper, "table");
        row(append(table, "thead"), token.header);
        const body = append(table, "tbody");
        for (const cells of token.rows) row(body, cells);
        break;
      }
      case "link": {
        if (!/^(?:https?:\/\/|\/(?![\/\\]))/i.test(token.href)) {
          render(parent, token.tokens);
          break;
        }
        const link = append(parent, "a");
        link.href = token.href;
        link.rel = "noopener noreferrer nofollow";
        link.target = "_blank";
        render(link, token.tokens);
        break;
      }
      case "image":
        append(parent, "span").textContent = "▧ " + (token.text || "Image");
        break;
      default:
        parent.append(token.text ?? token.raw);
    }
  }
}

export function renderMarkdown(container, text) {
  const fragment = document.createDocumentFragment();
  try {
    render(fragment, lexer(text, { gfm: true }));
    container.replaceChildren(fragment);
  } catch {
    // A parsing error must not prevent reading or copying the original source.
    container.replaceChildren();
    append(container, "pre").textContent = text;
  }
}
