// Kie Gemini uses SSE, including for non-interactive report generation.
// Read only the first candidate's visible text. Never log provider bodies.
export async function kieGemini(key:string, instructions:string, evidence:string) {
  const res = await fetch("https://api.kie.ai/gemini/v1/models/gemini-4-neon:streamGenerateContent", {
    method:"POST", redirect:"manual", signal:AbortSignal.timeout(24000),
    headers:{"Content-Type":"application/json",Authorization:"Bearer "+key},
    body:JSON.stringify({
      stream:true,
      contents:[{role:"user",parts:[{text:instructions+"\n\n"+evidence}]}],
      generationConfig:{maxOutputTokens:3000,thinkingConfig:{includeThoughts:false,thinkingLevel:"low"}},
    }),
  });
  if (!res.ok) throw new Error("Provider unavailable");
  const raw = await res.text();
  const frames = raw.split(/\r?\n/).filter(line=>line.startsWith("data:")).map(line=>line.slice(5).trim());
  let text = "";
  let finished = false;
  for(const frame of frames.length ? frames : [raw]){
    if (!frame || frame==="[DONE]") continue;
    const data = JSON.parse(frame);
    if (data.error || (data.code != null && Number(data.code)!==200)) throw new Error("Provider error");
    const candidate = data.candidates?.[0];
    if (!candidate) continue;
    if (candidate.finishReason && candidate.finishReason!=="STOP") throw new Error("Incomplete");
    for(const part of candidate.content?.parts ?? []){
      if (!part.thought && typeof part.text==="string") text+=part.text;
    }
    if (candidate.finishReason==="STOP") finished=true;
  }
  if (!finished || !text) throw new Error("Incomplete");
  return text.trim().replace(/^```(?:json)?\s*/i,"").replace(/\s*```$/,"");
}
