"use client";
import { useEffect, useState } from "react";
import {
  type CardEdit,
  astroId,
  categories,
  quizPath,
  validCard,
} from "@/lib/hall";
import { compressCover } from "@/lib/hall-image";
import { readCards, exportCards } from "@/lib/hall-sheet";
import { quizNumber } from "@/lib/test-search";
import { QuizCover } from "../_components/quiz-cover";
import s from "./hall-panel.module.css";

type Row = CardEdit & { count: number };
const blank: CardEdit = {
  id: "",
  title: "",
  category: "Love",
  cover: 16,
  position: 10,
  active: false,
  featured: false,
  banner: false,
  prompt: "",
  answers: ["", "", "", ""],
};
const flags = { active: "上架", featured: "热门", banner: "Banner" };
const message = (e: unknown) => (e instanceof Error ? e.message : "请求失败");

export function HallPanel({
  onSaved,
}: {
  onSaved: (changes: CardEdit[]) => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [ids, select] = useState<string[]>([]);
  const [search, searchFor] = useState("");
  const [category, setCategory] = useState("");
  const [position, setPosition] = useState(1);
  const [draft, edit] = useState<CardEdit>();
  const [pending, preview] = useState<CardEdit[]>([]);
  const [notice, report] = useState("");
  const [busy, lock] = useState(true);
  useEffect(() => {
    const ac = new AbortController();
    fetch("/api/admin/hall", { signal: ac.signal, cache: "no-store" })
      .then(async (r) => {
        const data = (await r.json()) as { cards: Row[]; error?: string };
        if (!r.ok) throw Error(data.error);
        setRows(data.cards);
      })
      .catch((e) => {
        if (!ac.signal.aborted) report(message(e));
      })
      .finally(() => {
        if (!ac.signal.aborted) lock(false);
      });
    return () => ac.abort();
  }, []);
  const filtered = rows.filter((r) =>
    [r.id, r.title, r.category, r.number ? quizNumber(r.number) : ""]
      .join(" ")
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  const selected = filtered.filter((r) => ids.includes(r.id));
  const existing = (id: string) => rows.find((r) => r.id === id);
  function prepare(next: CardEdit[]) {
    if (!next.length || next.length > 40) return report("每次请选择 1–40 项");
    for (const r of next) {
      const old = existing(r.id);
      if (!validCard(r))
        return report("请检查 " + r.id + " 的 ID、标题、分区、排序和选项");
      if (old && r.prompt)
        return report(r.id + " 已存在，请留空首题和选项，原题不变。");
      if (!old && !r.prompt)
        return report(r.id + " 为新测试，需要首题和四个选项。");
      if (old && r.active && !old.count && r.id !== astroId)
        return report(r.title + " 还没有可用题目，请先在题目管理上架。");
    }
    report("");
    preview(next);
    edit(undefined);
  }
  async function save() {
    lock(true);
    try {
      const response = await fetch("/api/admin/hall", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: pending,
          before: rows.filter((r) => pending.some((v) => v.id === r.id)),
        }),
      });
      const data = (await response.json()) as { cards: Row[]; error?: string };
      if (!response.ok) throw Error(data.error);
      setRows(data.cards);
      select([]);
      preview([]);
      onSaved(
        pending.map((r) => ({
          ...r,
          image: data.cards.find((c) => c.id === r.id)?.image,
        })),
      );
      report("已保存 " + pending.length + " 项。打开首页查看。");
    } catch (e) {
      report(message(e));
    } finally {
      lock(false);
    }
  }
  function batch(change: Partial<CardEdit>) {
    prepare(selected.map((r) => ({ ...r, ...change })));
  }
  const added = pending.filter((r) => !existing(r.id)).length;
  const disabled = busy || !!draft || !!pending.length;
  return (
    <section className={s.panel}>
      <div className="admin-page-heading">
        <div>
          <h1>首页与测试管理</h1>
          <p>
            按排序值从小到大展示。编号是用户在首页搜索用的，改排序不影响编号；视频里用过的编号请不要再改。下架后同时移出推荐位和独立入口，已购报告保留。
          </p>
        </div>
        <a href="/" target="_blank" rel="noreferrer">
          查看首页 ↗
        </a>
      </div>
      <datalist id="hall-categories">
        {[...new Set([...categories, ...rows.map((r) => r.category)])].map(
          (c) => (
            <option key={c}>{c}</option>
          ),
        )}
      </datalist>
      <p role="status">{busy ? "处理中…" : notice}</p>
      {draft && (
        <form
          className="admin-card"
          onSubmit={(e) => {
            e.preventDefault();
            prepare([draft]);
          }}
        >
          <fieldset disabled={busy}>
            <h2>{draft.answers ? "新建文字测试 · 免费" : "编辑首页卡片"}</h2>
            <div className={s.line}>
              <label>
                ID{" "}
                <input
                  required
                  pattern="[a-z0-9][a-z0-9_\-]*"
                  disabled={!draft.answers}
                  value={draft.id}
                  onChange={(e) => edit({ ...draft, id: e.target.value })}
                />
              </label>
              <label>
                标题{" "}
                <input
                  required
                  maxLength={140}
                  value={draft.title}
                  onChange={(e) => edit({ ...draft, title: e.target.value })}
                />
              </label>
              <label>
                分区{" "}
                <input
                  required
                  list="hall-categories"
                  value={draft.category}
                  onChange={(e) => edit({ ...draft, category: e.target.value })}
                />
              </label>
              <label>
                排序{" "}
                <input
                  type="number"
                  min="0"
                  required
                  value={draft.position}
                  onChange={(e) =>
                    edit({ ...draft, position: +e.target.value })
                  }
                />
              </label>
              <label>
                编号{" "}
                <input
                  type="number"
                  min="1"
                  max="999"
                  placeholder="上架时自动分配"
                  value={draft.number ?? ""}
                  onChange={(e) =>
                    edit({
                      ...draft,
                      number: e.target.value ? +e.target.value : undefined,
                    })
                  }
                />
              </label>
              {Object.entries(flags).map(([k, label]) => (
                <label key={k}>
                  <input
                    type="checkbox"
                    checked={draft[k as keyof typeof flags]}
                    onChange={(e) => edit({ ...draft, [k]: e.target.checked })}
                  />{" "}
                  {label}
                </label>
              ))}
            </div>
            <p>封面 · {draft.upload || draft.image ? "自定义" : draft.cover}</p>
            <div style={{ width: 180, height: 100 }}>
              <QuizCover
                cover={draft.cover}
                image={draft.image}
                upload={draft.upload}
              />
            </div>
            <label>
              上传封面（最大 8 MB）
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  lock(true);
                  report("");
                  try {
                    edit({ ...draft, upload: await compressCover(file) });
                  } catch (e) {
                    report(message(e));
                  } finally {
                    lock(false);
                  }
                }}
              />
            </label>
            <div className={s.picker}>
              {Array.from({ length: 21 }, (_, i) => (
                <button
                  type="button"
                  key={i}
                  aria-label={"封面 " + i}
                  aria-pressed={
                    !draft.upload && !draft.image && draft.cover === i
                  }
                  onClick={() =>
                    edit({ ...draft, image: "", upload: undefined, cover: i })
                  }
                >
                  <QuizCover cover={i} />
                </button>
              ))}
            </div>
            {draft.answers && (
              <>
                <label>
                  首题{" "}
                  <input
                    required
                    value={draft.prompt}
                    onChange={(e) => edit({ ...draft, prompt: e.target.value })}
                  />
                </label>
                <div className={s.line}>
                  {draft.answers.map((a, i) => (
                    <label key={i}>
                      选项 {i + 1}{" "}
                      <input
                        required
                        value={a}
                        onChange={(e) =>
                          edit({
                            ...draft,
                            answers: draft.answers!.map((v, j) =>
                              i === j ? e.target.value : v,
                            ),
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
                <p>保存后可在题目管理继续添加题目，测试管理设置价格。</p>
              </>
            )}
            <button className={s.main}>检查修改</button>{" "}
            <button type="button" onClick={() => edit(undefined)}>
              取消
            </button>
          </fieldset>
        </form>
      )}
      {!!pending.length && (
        <div className="admin-card">
          <h2>
            新增 {added} 项，更新 {pending.length - added} 项
          </h2>
          <div className={s.review}>
            {pending.map((r) => (
              <p key={r.id}>
                {r.number ? quizNumber(r.number) + " · " : ""}
                {r.id} · {r.title} · {r.category} ·{" "}
                {r.prompt ? 1 + (r.more?.length ?? 0) + " 题 · " : ""}封面{" "}
                {r.upload || r.image ? "自定义" : r.cover} · 排序 {r.position} ·{" "}
                {r.active ? "上架" : "草稿"} {r.featured ? "热门" : ""}{" "}
                {r.banner ? "Banner" : ""}
              </p>
            ))}
          </div>
          <button className={s.main} disabled={busy} onClick={save}>
            确认保存到数据库
          </button>{" "}
          <button disabled={busy} onClick={() => preview([])}>
            取消
          </button>
        </div>
      )}
      <fieldset disabled={disabled}>
        <div className={s.line}>
          <button
            className={s.main}
            onClick={() => {
              report("");
              edit(blank);
            }}
          >
            ＋ 新建测试
          </button>
          <button onClick={() => exportCards([])}>下载模板</button>
          <button onClick={() => exportCards(rows)}>导出 CSV</button>
          <label>
            导入表格{" "}
            <input
              type="file"
              accept=".csv,.tsv,.xlsx"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                lock(true);
                try {
                  prepare(await readCards(file));
                } catch (e) {
                  report(message(e));
                } finally {
                  lock(false);
                }
              }}
            />
          </label>
        </div>
        <p>
          支持 Excel 首张工作表、UTF-8 CSV，每批最多 40 行。开关填 1 / 0，封面
          0–20。新 ID 新建免费文字测试，每题一行，续行只填相同
          ID、题目、选项和可选的解读。四个选项与对应的四条解读分别用 |
          分隔。已有 ID 请留空题目、选项和解读，更换封面编号会移除自定义图。编号列留空则保持原编号，新测试上架时自动分配。
        </p>
        <div className={s.line}>
          <input
            type="search"
            placeholder="搜索编号 / 标题 / ID / 分区"
            value={search}
            onChange={(e) => {
              searchFor(e.target.value);
              select([]);
            }}
          />
          <b>
            已选 {selected.length} / {filtered.length}
          </b>
          {Object.entries(flags).map(([key, name]) => (
            <div key={key}>
              <button onClick={() => batch({ [key]: true })}>
                {key === "active" ? name : "设" + name}
              </button>
              <button onClick={() => batch({ [key]: false })}>
                {key === "active" ? "下架" : "取消" + name}
              </button>
            </div>
          ))}
          <input
            list="hall-categories"
            placeholder="目标分区"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          />
          <button
            disabled={!category.trim()}
            onClick={() => batch({ category: category.trim() })}
          >
            换分区
          </button>
          <input
            type="number"
            min="0"
            aria-label="起始排序"
            value={position}
            onChange={(e) => setPosition(+e.target.value)}
          />
          <button
            onClick={() =>
              prepare(
                selected.map((r, i) => ({ ...r, position: position + i })),
              )
            }
          >
            从此值连续排序
          </button>
        </div>
        <div className="table-scroll">
          <table className="lead-table-cn">
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="全选"
                    checked={
                      !!filtered.length && filtered.length === selected.length
                    }
                    onChange={(e) =>
                      select(e.target.checked ? filtered.map((r) => r.id) : [])
                    }
                  />
                </th>
                <th>编号</th>
                <th>封面</th>
                <th>测试</th>
                <th>分区</th>
                <th>状态</th>
                <th>排序</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id}>
                  <td>
                    <input
                      aria-label={r.id}
                      type="checkbox"
                      checked={ids.includes(r.id)}
                      onChange={(e) =>
                        select(
                          e.target.checked
                            ? [...ids, r.id]
                            : ids.filter((v) => v !== r.id),
                        )
                      }
                    />
                  </td>
                  <td>{r.number ? quizNumber(r.number) : "—"}</td>
                  <td>
                    <div className={s.thumb}>
                      <QuizCover image={r.image} cover={r.cover} />
                    </div>
                  </td>
                  <td>
                    {r.title}
                    <small>
                      {r.id} ·{" "}
                      {r.id === astroId ? "星座专用流程" : r.count + " 题"}
                    </small>
                  </td>
                  <td>{r.category}</td>
                  <td>
                    {r.active ? "已上架" : "草稿"} {r.featured ? "热门" : ""}{" "}
                    {r.banner ? "Banner" : ""}
                  </td>
                  <td>{r.position}</td>
                  <td>
                    <button
                      onClick={() => {
                        report("");
                        edit(r);
                        window.scrollTo(0, 0);
                      }}
                    >
                      编辑
                    </button>{" "}
                    {r.active && (
                      <a href={quizPath(r.id)} target="_blank" rel="noreferrer">
                        打开 ↗
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </fieldset>
    </section>
  );
}
