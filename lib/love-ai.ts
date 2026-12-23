import { kieGemini } from "./kie-love";
import { getD1, getRuntimeEnv } from "@/db/quiz-store";
import { LOVE_ELIMINATION_ID, publicTradeoffQuiz } from "./tradeoff-quizzes";
import { interpolateCounterText, type TradeoffSnapshot } from "./tradeoff-types";

const models = { deepseek: "deepseek-v4-pro", gemini: "gemini-4-neon", kie: "kie/gemini-4-neon" };
type Provider = keyof typeof models;
type Preference = Provider | "off";
type Settings = { preferred: Preference; guidance: string };
const keys = () => {
  const env = getRuntimeEnv() as { DEEPSEEK_API_KEY?: string; KIE_API_KEY?: string; GEMINI_API_KEY?: string };
  return { deepseek: env.DEEPSEEK_API_KEY?.trim(), gemini: env.GEMINI_API_KEY?.trim(), kie:env.KIE_API_KEY?.trim() };
};

export async function loveSettings(save?: Settings) {
  const db = getD1();
  await db.prepare(`CREATE TABLE IF NOT EXISTS love_ai_settings (
    id INTEGER PRIMARY KEY, preferred TEXT NOT NULL, guidance TEXT NOT NULL)`).run();
  if (save) {
    await db.prepare(`INSERT INTO love_ai_settings VALUES(1,?,?)
      ON CONFLICT(id) DO UPDATE SET preferred=excluded.preferred,guidance=excluded.guidance`)
      .bind(save.preferred,save.guidance).run();
  }
  const config = await db.prepare("SELECT preferred,guidance FROM love_ai_settings WHERE id=1").first<Settings>();
  const k = keys();
  return { preferred:config?.preferred ?? "deepseek", guidance:config?.guidance ?? "",
    ready: { kie:!!k.kie, gemini:!!k.gemini, deepseek:!!k.deepseek } };
}

const prompt = `Write an English Love Cut reflection for the reader in 300–400 words total.
Return JSON only, exactly {"pattern":"...","tension":"...","conversation":"...","practice":"..."}.
Use natural, specific language. In pattern discuss the first and final cuts and the surviving card by exact label.
This is a rolling four-card choice, not a full ranking. Separate the hypothetical trade from the original decision.
In tension connect all three follow-up choices and offer another plausible explanation.
In conversation give a hypothetical everyday example and a sentence the reader could say.
In practice give one small experiment for this week. Avoid invented history, diagnoses, definitive personality labels,
treatment recommendations, sales pitches, links, markup and statistics. Editorial preferences below apply only to tone and emphasis.`;

function evidence(snapshot:TradeoffSnapshot) {
  const quiz = publicTradeoffQuiz(LOVE_ELIMINATION_ID)!;
  const labels = snapshot.submission.cuts.map(id=>quiz.cards.find(c=>c.id===id)!.label);
  const vars = {survivor:snapshot.survivor.label,first_cut:labels[0],final_cut:labels[labels.length-1]};
  const followUps = quiz.counterAttacks.map(q => {
    const answer = q.options.find(o=>o.id===snapshot.submission.counterChoices[q.id])!;
    return [q.headline,answer.label].map(s=>interpolateCounterText(s,vars));
  });
  return {eliminatedInOrder:labels,finalCard:vars.survivor,followUps};
}

async function direct(provider:Exclude<Provider,"kie">, input:ReturnType<typeof evidence>, guidance:string) {
  const endpoint = provider === "gemini" ? "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
    : "https://api.deepseek.com/chat/completions";
  const response = await fetch(endpoint,{
    method:"POST", signal:AbortSignal.timeout(24000),
    headers:{"Content-Type":"application/json", Authorization:"Bearer "+keys()[provider]},
    body:JSON.stringify({model:models[provider], max_tokens:3000,
      ...(provider==="deepseek"?{thinking:{type:"disabled"}}:{reasoning_effort:"low"}),
      response_format:{type:"json_object"},
      messages:[{role:"system",content:prompt+"\n"+guidance},{role:"user",content:JSON.stringify(input)}]})
  });
  if (!response.ok) throw new Error("Provider unavailable");
  const data = await response.json() as {choices?:{message:{content:string};finish_reason:string}[]};
  const choice = data.choices?.[0];
  if (!choice || choice.finish_reason!=="stop") throw new Error("Incomplete");
  return choice.message.content;
}

async function generate(provider:Provider,input:ReturnType<typeof evidence>,guidance:string) {
  const content = provider==="kie"
    ? await kieGemini(keys().kie!,prompt+"\n"+guidance,JSON.stringify(input))
    : await direct(provider,input,guidance);
  const obj = JSON.parse(content);
  const parts:string[] = ["pattern","tension","conversation","practice"].map(k=>obj[k]);
  if (parts.some(s=>typeof s!=="string" || s.trim().length<70 || s.length>2000 || /https?:|[<>]|\bdiagnos(?:ed|is)\b/i.test(s))
    || new Set(parts).size!==4 || !parts[0].toLowerCase().includes(input.finalCard.toLowerCase())) throw new Error("Invalid");
  return parts;
}

type Job = { status:string; started:number; content:string|null };
export async function loveReflection(reportId:string,snapshot:TradeoffSnapshot,create=false) {
  if (snapshot.quizId!==LOVE_ELIMINATION_ID || snapshot.loveAi!==1) return null;
  const db = getD1();
  await db.prepare(`CREATE TABLE IF NOT EXISTS love_ai_reports (
    report_id TEXT PRIMARY KEY,status TEXT NOT NULL,started INTEGER NOT NULL,provider TEXT,content TEXT)`).run();
  const existing = async () => {
    const job = await db.prepare("SELECT status,started,content FROM love_ai_reports WHERE report_id=?").bind(reportId).first<Job>();
    if (!job) return null;
    if (job.content) return {status:"done",parts:JSON.parse(job.content) as string[]};
    return {status:job.status==="pending" && Date.now()-job.started<65000?"pending":"failed"};
  };
  const prior = await existing();
  if (prior) return prior;
  const config = await loveSettings();
  if (config.preferred==="off") return null;
  const order:Provider[] = config.preferred==="kie" ? ["kie","deepseek","gemini"]
    : config.preferred==="gemini" ? ["gemini","kie","deepseek"] : ["deepseek","gemini","kie"];
  // Keep the two-attempt budget, skipping unconfigured endpoints.
  const available = order.filter(p=>config.ready[p]).slice(0,2);
  if (!available.length) return null;
  if (!create) return {status:"available"};
  const input = evidence(snapshot);
  const claim = await db.prepare("INSERT OR IGNORE INTO love_ai_reports(report_id,status,started) VALUES (?,'pending',?) RETURNING report_id")
    .bind(reportId,Date.now()).first();
  if (!claim) return existing();
  for (const provider of available) {
    let parts;
    try { parts=await generate(provider,input,config.guidance); }
    catch { continue; }
    await db.prepare("UPDATE love_ai_reports SET status='done',provider=?,content=? WHERE report_id=?")
      .bind(models[provider],JSON.stringify(parts),reportId).run();
    return {status:"done",parts};
  }
  await db.prepare("UPDATE love_ai_reports SET status='failed' WHERE report_id=?").bind(reportId).run();
  return {status:"failed"};
}
