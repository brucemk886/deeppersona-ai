"use client";
import { useEffect, useState } from "react";

type Options = {preferred:"kie"|"gemini"|"deepseek"|"off";guidance:string;ready:Record<"kie"|"gemini"|"deepseek",boolean>};
const names = {deepseek:"DeepSeek V4 Pro",gemini:"Gemini 4 Neon · Google 直连",kie:"Gemini 4 Neon · Kie.ai",off:"关闭生成"};
const url="/api/admin/love-ai";

export default function LoveAiPanel(){
  const [config,setConfig]=useState<Options>();
  const [saving,setSaving]=useState(false);
  const [note,setNote]=useState("");
  useEffect(()=>{
    const abort=new AbortController();
    fetch(url,{signal:abort.signal,cache:"no-store"}).then(async r=>{
      if(!r.ok)throw Error();
      setConfig(await r.json() as Options);
    }).catch(()=>{if(!abort.signal.aborted)setNote("读取失败，请刷新。");});
    return ()=>abort.abort();
  },[]);
  async function save(){
    setSaving(true);
    try {
      const res=await fetch(url,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(config)});
      if(!res.ok)throw Error();
      setConfig(await res.json() as Options);
      setNote("已保存，已有解读保持不变。");
    } catch {setNote("保存失败，请重试。");}
    finally { setSaving(false); }
  }
  return <section className="admin-card payment-settings-card" style={{marginTop:24}}>
    <h2>Love Cut · 付费报告 AI 解读</h2>
    <p>适用于新版两档付费报告。读者主动申请后生成一次。首选通道不可用时尝试一次备用通道，均失败时保留原报告。</p>
    {config && <fieldset className="payment-provider-options" disabled={saving}>
      <legend>首选模型与通道</legend>
      {(["deepseek","gemini","kie","off"] as const).map(id=><label key={id} className={"payment-provider-option"+(config.preferred===id?" selected":"")}>
        <input type="radio" name="love-model" checked={config.preferred===id}
          onChange={()=>{setConfig({...config,preferred:id});setNote("");}}/>
        <span>{names[id]}{id!=="off" && <small style={{display:"block"}}>{config.ready[id]?"密钥已配置":"缺少密钥，自动跳过"}</small>}</span>
      </label>)}
      <label style={{gridColumn:"1 / -1"}}>补充写作要求（选填，仅填写语气和侧重点）
        <textarea style={{display:"block",width:"100%",padding:12,marginTop:8}} rows={3} maxLength={800}
          placeholder="例如，多给出一句读者在关系中能直接说出口的话。" value={config.guidance}
          onChange={e=>{setConfig({...config,guidance:e.target.value});setNote("");}}/>
      </label>
    </fieldset>}
    <div className="payment-settings-actions"><button className="admin-primary-button" disabled={!config||saving} onClick={save}>{saving?"保存中…":"保存解读设置"}</button><span role="status">{note}</span></div>
  </section>;
}
