import { getD1, listTests } from "./quiz-store";
import { astroId, toCard, validCard, type CardEdit } from "@/lib/hall";
import { isTradeoffQuizId } from "@/lib/tradeoff-quizzes";
import { PaymentError } from "@/lib/payment-http";
import { catalogOption } from "@/lib/public-quiz";
import { quizNumber } from "@/lib/test-search";

export async function getHall() {
  const tests = await listTests(true);
  return tests.map((t) => ({
    ...toCard(t),
    count: t.questionCount ?? 0,
    reading: !!t.home?.reading,
  }));
}

// Only homepage fields may change here. Questions and prices on existing tests
// are maintained by their own editors. All writes share one D1 transaction.
export async function editHall(rows: CardEdit[], before: CardEdit[]) {
  if (
    !Array.isArray(rows) ||
    !Array.isArray(before) ||
    !rows.length ||
    rows.length > 40 ||
    !rows.every(validCard) ||
    new Set(rows.map((r) => r.id)).size !== rows.length
  )
    throw new PaymentError("请检查字段和重复 ID，每次最多保存 40 项。");
  const current = await getHall();
  const db = getD1();
  // A blank number keeps the current one. A quiz going live without one gets the next free number.
  const numbers = new Map(current.map((t) => [t.id, t.number]));
  for (const row of rows)
    if (row.number !== undefined) numbers.set(row.id, row.number);
  for (const row of rows)
    if (row.active && !numbers.get(row.id))
      numbers.set(
        row.id,
        Math.max(0, ...[...numbers.values()].map((n) => n ?? 0)) + 1,
      );
  const owners = new Map<number, string>();
  for (const [id, number] of numbers) {
    if (!number) continue;
    if (owners.has(number))
      throw new PaymentError(
        `编号 ${quizNumber(number)} 重复：${owners.get(number)} 和 ${id}。`,
      );
    owners.set(number, id);
  }
  const statements = rows.flatMap((row) => {
    const old = current.find((t) => t.id === row.id);
    const expected = before.find((t) => t?.id === row.id);
    if (
      old
        ? !expected ||
          Object.entries(old).some(
            ([k, v]) => expected[k as keyof CardEdit] !== v,
          )
        : !!expected
    )
      throw new PaymentError("目录已被修改，请刷新再试。", 409);
    const { title, category, cover, banner, id, active, featured, position } =
      row;
    let image =
      row.image === undefined
        ? row.cover === old?.cover
          ? old.image
          : undefined
        : row.image || undefined;
    if (image && image !== old?.image)
      throw new PaymentError("封面已变更，请重新上传。");
    const assets: D1PreparedStatement[] = [];
    if (row.upload) {
      let bytes: Uint8Array;
      try {
        const binary = atob(row.upload);
        if (
          binary.slice(0, 4) !== "RIFF" ||
          binary.slice(8, 15) !== "WEBPVP8" ||
          binary.length < 32 ||
          binary.length > 230000
        )
          throw Error();
        bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      } catch {
        throw new PaymentError("封面无效或超过 230 KB");
      }
      image = crypto.randomUUID();
      assets.push(
        db
          .prepare(
            "INSERT INTO quiz_home_covers(test_id,image_id,bytes) VALUES (?,?,?) ON CONFLICT(test_id) DO UPDATE SET image_id=excluded.image_id,bytes=excluded.bytes",
          )
          .bind(id, image, bytes),
      );
    } else if (!image && old?.image)
      assets.push(
        db.prepare("DELETE FROM quiz_home_covers WHERE test_id=?").bind(id),
      );
    const home = JSON.stringify({
      image,
      category,
      cover,
      banner,
      number: numbers.get(id),
      reading: old?.reading ?? true,
    });
    if (old) {
      if (row.prompt)
        throw new PaymentError(
          "已有测试请在题目管理编辑，导入时请留空首题和选项。",
        );
      if (active && id !== astroId && !isTradeoffQuizId(id) && !old.count)
        throw new PaymentError(id + " 没有上架题目。");
      return [
        ...assets,
        db
          .prepare(
            `UPDATE quiz_tests SET title=?, position=?,active=?,featured=?,home_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`,
          )
          .bind(title, position, +active, +featured, home, id),
      ];
    }
    if (
      !row.prompt ||
      !row.answers ||
      ["attachment-style", astroId].includes(id) ||
      isTradeoffQuizId(id)
    )
      throw new PaymentError(
        "新建普通测试需要首题和四个不同的选项，不能使用系统保留 ID。",
      );
    const questions = [
      { prompt: row.prompt, answers: row.answers, readings: row.readings },
      ...(row.more ?? []),
    ];
    return [
      ...assets,
      db
        .prepare(
          `INSERT INTO quiz_tests (id,title,kicker,description,cover_atlas_path,results_json,position,active,featured,report_price_cents,presentation_mode,home_json)
        VALUES (?,?,?,'Choose the answer that best describes you.','','{}',?,?,?,0,'text',?)`,
        )
        .bind(id, title, category, position, +active, +featured, home),
      ...questions.map((q, index) =>
        db
          .prepare(
            "INSERT INTO quiz_questions (id,test_id,kicker,prompt,atlas_path,options_json,position,active) VALUES (?,?,?,?,'',?,?,1)",
          )
          .bind(
            crypto.randomUUID(),
            id,
            category,
            q.prompt,
            JSON.stringify(
              q.answers.map((label, i) => ({
                ...catalogOption({ label }, i),
                interpretation: q.readings?.[i],
              })),
            ),
            index + 1,
          ),
      ),
    ];
  });
  if (statements.length > 88)
    throw new PaymentError("本批操作超过 88 条数据库写入，请分批保存。");
  await db.batch(statements);
  return getHall();
}
