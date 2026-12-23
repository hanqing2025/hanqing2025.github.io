// Only run on opted-in posts, after decryption. Keep labels and values in
// the post itself. If either list changes shape, leave the prose untouched.
export function comparison(intro, first, rest) {
  const title = intro.match(/["“]([^"”]+)["”]/u)?.[1];
  if (!title || first.length !== 2 || !rest.length) return;
  const labels = [];
  const values = [];
  for (const line of first) {
    const match = /^([^:：]+)[:：][^\d%+-]*(\d+(?:\.\d+)?)%[^%]*$/u.exec(line);
    if (!match || Number(match[2]) > 100) return;
    labels.push(match[1].trim());
    values.push(Number(match[2]));
  }
  if (!labels.every(Boolean) || labels[0] === labels[1]) return;
  const groups = [{ title, values }];
  for (const line of rest) {
    const quote = /^["“]([^"”]+)["”]\s*[:：](.+)$/u.exec(line);
    if (!quote) return;
    const parts = quote[2].split(/[，,]/u).map(part => part.trim());
    if (parts.length !== labels.length) return;
    const rates = [];
    for (const [index, label] of labels.entries()) {
      if (!parts[index].startsWith(label)) return;
      const value = /^\s*(\d+(?:\.\d+)?)%[。.]?$/u.exec(parts[index].slice(label.length));
      if (!value || Number(value[1]) > 100) return;
      rates.push(Number(value[1]));
    }
    groups.push({ title: quote[1], values: rates });
  }
  return { groups, labels };
}

function bar(value) {
  const ns = "http://www.w3.org/2000/svg";
  const track = document.createElementNS(ns, "svg");
  track.setAttribute("class", "value-bar");
  track.setAttribute("aria-hidden", "true");
  const fill = document.createElementNS(ns, "rect");
  fill.setAttribute("height", "100%");
  fill.setAttribute("width", Number((value * 100).toFixed(6)) + "%");
  track.append(fill);
  return track;
}

function plot({ groups, labels }) {
  const figure = document.createElement("figure");
  figure.className = "rate-chart";
  figure.setAttribute("aria-label", "百分比对比");
  for (const group of groups) {
    const heading = document.createElement("strong");
    heading.textContent = group.title;
    figure.append(heading);
    for (const [i, value] of group.values.entries()) {
      const row = document.createElement("div");
      const label = document.createElement("span");
      label.textContent = labels[i];
      const number = document.createElement("b");
      number.textContent = value + "%";
      row.append(label, bar(value / 100), number);
      figure.append(row);
    }
  }
  return figure;
}

export function addDataBars(article) {
  // The first list names the two series. Each later bullet quotes one
  // condition and gives a percentage for each series in that same order.
  const items = list => Array.from(list.children, item => item.textContent.trim());
  for (const list of article.querySelectorAll(":scope > p + ul")) {
    let following = list.nextElementSibling;
    while (following?.matches("p")) following = following.nextElementSibling;
    if (!following?.matches("ul")) continue;
    const data = comparison(list.previousElementSibling.textContent, items(list), items(following));
    if (data) following.after(plot(data));
  }

  // Preserve all original cells. Unavailable values have no bar, even a zero-length one.
  for (const cell of article.querySelectorAll("tbody td")) {
    const label = cell.textContent.trim();
    if (cell.querySelector("strong") && /^(?:0\.\d+|1\.0+)$/.test(label)) {
      cell.append(bar(Number(label)));
    }
  }
}
