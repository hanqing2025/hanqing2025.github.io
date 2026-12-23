import assert from "node:assert/strict";
import test from "node:test";
import { formatSelection } from "../assets/js/blog-editor.js";

function edit(source, selection, format) {
  const at = source.indexOf(selection);
  const { start, end, text, from, to } = formatSelection(source, at, at + selection.length, format);
  const updated = source.slice(0, start) + text + source.slice(end);
  return [updated, updated.slice(from, to)];
}

test("inline marks toggle around a selection and links select the URL", () => {
  const source = "一段测试文字。";
  for (const [format, mark] of Object.entries({ bold: "**", italic: "*", strike: "~~", code: "`" })) {
    const result = "一段" + mark + "测试" + mark + "文字。";
    assert.deepEqual(edit(source, "测试", format), [result, "测试"]);
    assert.deepEqual(edit(result, "测试", format), [source, "测试"]);
  }
  assert.deepEqual(edit(source, "测试", "link"), ["一段[测试](https://)文字。", "https://"]);
});

test("list, quote and heading commands work on complete lines", () => {
  assert.equal(edit("第一行\n第二行\n第三行", "一行\n第二", "numbers")[0], "1. 第一行\n2. 第二行\n第三行");
  assert.equal(edit("A\nB\nC", "A\nB\n", "bullets")[0], "- A\n- B\nC");
  assert.equal(edit("> A\n> B", "> A\n> B", "quote")[0], "A\nB");
  assert.equal(edit("\n第二行", "", "heading")[0], "## \n第二行");
});

test("block commands preserve adjacent text and separate blocks", () => {
  assert.deepEqual(edit("前内容后", "内容", "fence"), ["前\n\n```\n内容\n```\n\n后", "内容"]);
  const [text, selection] = edit("保留", "保留", "table");
  assert.ok(text.startsWith("保留\n\n| 列名一 | 列名二 |"));
  assert.equal(selection, "列名一");
});
