import assert from "node:assert/strict";
import test from "node:test";
import { formatSelection } from "../assets/js/blog-editor.js";
import { comparison } from "../assets/js/blog-charts.js";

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

test("paired bars require complete and consistently ordered series, with a fixed 0–100 scale", () => {
  const intro = "下列是“周一”的数据";
  const start = ["甲组：完成 72.5%。", "乙组：38%"];
  const rest = ['"周二"：甲组 81%，乙组 51%。', '“周三”：甲组 100%，乙组 0%'];
  assert.deepEqual(comparison(intro, start, rest), {
    labels: ["甲组", "乙组"],
    groups: [
      { title: "周一", values: [72.5, 38] },
      { title: "周二", values: [81, 51] },
      { title: "周三", values: [100, 0] }
    ]
  });
  for (const invalid of ['“周二”：乙组 81%，甲组 51%', '“周二”：甲组 101%，乙组 51%', '“周二”：甲组 5%']) {
    assert.equal(comparison(intro, start, [invalid]), undefined);
  }
  assert.equal(comparison(intro, ["甲组：0%", "乙组：缺失"], rest), undefined);
  assert.equal(comparison("不分组", start, rest), undefined);
});
