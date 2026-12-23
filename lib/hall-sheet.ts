import { type Card, type CardEdit, validCard } from "./hall";

const columns = [
  "测试ID",
  "标题",
  "分区",
  "封面编号",
  "排序",
  "上架",
  "热门",
  "Banner",
  "题目",
  "选项",
  "解读",
  "编号",
];
export function exportCards(cards: Card[]) {
  const quote = (value: string | number) =>
    '"' +
    String(value)
      .replace(/^(?=[\s]*[=+@-])/, "'")
      .replaceAll('"', '""') +
    '"';
  const data = cards.length
    ? cards.map((c) => [
        c.id,
        c.title,
        c.category,
        c.cover,
        c.position,
        +c.active,
        +c.featured,
        +c.banner,
        "",
        "",
        "",
        c.number ?? "",
      ])
    : [
        [
          "sample-01",
          "How do you recharge?",
          "Personality",
          20,
          25,
          0,
          0,
          0,
          "What do you do after a busy day?",
          "Read|Take a walk|Call a friend|Cook",
          "You make time for quiet.|Movement helps you unwind.|You seek connection.|You enjoy a hands-on task.",
          "",
        ],
        [
          "sample-01",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "What would you choose on a free morning?",
          "Sleep in|Visit a café|Go hiking|Meet friends",
          "You prioritize rest.|You like a change of scene.|You seek time outside.|You make plans with others.",
          "",
        ],
      ];
  const csv = [columns, ...data]
    .map((r) => r.map(quote).join(","))
    .join("\r\n");
  const a = document.createElement("a");
  a.download = cards.length ? "homepage.csv" : "template.csv";
  a.href = URL.createObjectURL(
    new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function csv(text: string) {
  text = text.replace(/^\ufeff/, "").replaceAll("\r\n", "\n");
  const sep = text.split("\n")[0].includes("\t") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [],
    value = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (c === sep || c === "\n")) {
      row.push(value);
      value = "";
      if (c === "\n") {
        rows.push(row);
        row = [];
      }
    } else value += c;
  }
  if (quoted) throw Error("引号未闭合");
  return [...rows, [...row, value]];
}

async function excel(file: File) {
  const { unzipSync, strFromU8 } = await import("fflate");
  let size = 0;
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (e) => {
      if (!/^xl\/(sharedStrings|worksheets\/sheet1)\.xml$/.test(e.name))
        return false;
      size += e.originalSize;
      if (size > 4000000) throw Error("表格展开后过大");
      return true;
    },
  });
  function xml(key: string) {
    const bytes = files["xl/" + key + ".xml"];
    if (!bytes) throw Error("找不到工作表 sheet1");
    const doc = new DOMParser().parseFromString(
      strFromU8(bytes),
      "application/xml",
    );
    if (doc.querySelector("parsererror")) throw Error("表格格式错误");
    return doc;
  }
  const shared = files["xl/sharedStrings.xml"]
    ? [...xml("sharedStrings").querySelectorAll("si")].map(
        (n) => n.textContent ?? "",
      )
    : [];
  return [...xml("worksheets/sheet1").querySelectorAll("row")].map((row) => {
    const cells: string[] = [];
    for (const cell of row.querySelectorAll("c")) {
      if (cell.querySelector("f")) throw Error("不支持公式，请粘贴为值");
      const col = cell.getAttribute("r")?.match(/^[A-Z]+/)?.[0];
      if (!col || col.length !== 1) continue;
      const v = cell.querySelector("v")?.textContent || "";
      cells[col.charCodeAt(0) - 65] =
        cell.getAttribute("t") === "s"
          ? shared[+v]
          : cell.querySelector("is")?.textContent || v;
    }
    return cells;
  });
}
export async function readCards(file: File) {
  if (file.size > 2000000) throw Error("文件过大");
  const data = (
    /\.xlsx$/i.test(file.name) ? await excel(file) : csv(await file.text())
  ).filter((row) => row.some((v) => v?.trim()));
  const header = data.shift() ?? [];
  const ix = columns.map((name) =>
    header.findIndex(
      (s) => s?.trim() === name || (name === "题目" && s?.trim() === "首题"),
    ),
  );
  // Older templates have no 解读 or 编号 column.
  if (ix.slice(0, -2).includes(-1) || !data.length || data.length > 40)
    throw Error("请保留模板所有表头，每次导入 1–40 行");
  const cards = new Map<string, CardEdit>();
  data.forEach((row, i) => {
    const [
      id,
      title,
      category,
      cover,
      position,
      active,
      featured,
      banner,
      prompt,
      answers,
      readings,
      number,
    ] = ix.map((j) => row[j]?.trim() || "");
    const prev = cards.get(id);
    const question = {
      prompt,
      answers: answers.split("|").map((v) => v.trim()),
      ...(readings
        ? { readings: readings.split("|").map((v) => v.trim()) }
        : {}),
    };
    if (prev) {
      const values = [
        prev.title,
        prev.category,
        prev.cover,
        prev.position,
        +prev.active,
        +prev.featured,
        +prev.banner,
      ];
      if (
        !prev.prompt ||
        [title, category, cover, position, active, featured, banner].some(
          (v, j) => v && v !== String(values[j]),
        ) ||
        prev.prompt === prompt ||
        prev.more?.some((q) => q.prompt === prompt)
      )
        throw Error("第 " + (i + 2) + " 行重复或同一 ID 的信息不一致");
      (prev.more ??= []).push(question);
      if (!validCard(prev))
        throw Error("第 " + (i + 2) + " 行请检查题目、四个选项和解读");
      return;
    }
    const card: CardEdit = {
      id,
      title,
      category,
      cover: +cover,
      position: +position,
      active: active === "1",
      featured: featured === "1",
      banner: banner === "1",
      ...(number ? { number: +number } : {}),
      ...(prompt || answers || readings ? question : {}),
    };
    if (
      !validCard(card) ||
      ![cover, position].every((v) => /^\d+$/.test(v)) ||
      ![active, featured, banner].every((v) => /^[01]$/.test(v))
    )
      throw Error(
        "第 " +
          (i + 2) +
          " 行无效或 ID 重复，请检查标题、分区、封面、排序、编号、开关和四个选项",
      );
    cards.set(id, card);
  });
  return [...cards.values()];
}
