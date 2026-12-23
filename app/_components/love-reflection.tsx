"use client";
import {useEffect,useState} from "react";
import s from "./tradeoff.module.css";

export type Reflection = {status:string;parts?:string[]};
const titles=["What you protected","Where it gets complicated","A conversation to try","This week"];

export default function LoveReflection({id,initial}:{id:string;initial:Reflection}){
  const [result,setResult]=useState(initial);
  const [busy,setBusy]=useState(false);
  const url="/api/tradeoff/report/"+encodeURIComponent(id);
  useEffect(()=>{
    if(result.status!=="pending")return;
    let stopped=false;
    const timer=setTimeout(async()=>{
      try {
        const r=await fetch(url,{cache:"no-store"});
        const data=await r.json();
        if(!stopped)setResult(r.ok && data.reflection || {status:"failed"});
      } catch {if(!stopped)setResult({status:"failed"});}
    },4000);
    return ()=>{stopped=true;clearTimeout(timer);};
  },[url,result]);
  async function generate(){
    setBusy(true);
    try {
      const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({generate:true})});
      const data=await r.json();
      setResult(r.ok && data.reflection || {status:"failed"});
    } catch {setResult({status:"pending"});}
    finally {setBusy(false);}
  }
  return <section className={s.reportCard} aria-live="polite">
    <h3>Your choices, in context</h3>
    {busy || result.status==="pending" ? <p>Writing your reflection. You can keep reading below.</p> :
      result.parts ? <>
        <p>AI reflection for self-exploration. This is not a clinical assessment.</p>
        {result.parts.map((text,i)=><div key={i}><h4>{titles[i]}</h4><p>{text}</p></div>)}
      </> : result.status==="available" ? <>
        <p>Explore how your final card fits with what you tend to give up in relationships. Includes a conversation starter and one thing to try this week.</p>
        <p>Optional and included in your purchase. By clicking below, you agree to share your card choices and follow-up answers with DeepSeek or Google Gemini (directly or via Kie.ai). If one service fails, another may receive the same choices. We save the result here. Your email and payment details stay out of the request.</p>
        <button type="button" className={s.btn} onClick={generate}>Generate my AI reflection</button>
      </> : <p>The optional AI reflection is unavailable. Your purchased report is ready below.</p>}
  </section>;
}
