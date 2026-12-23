import assert from "node:assert/strict";
import test from "node:test";
import {kieGemini} from "../lib/kie-love.ts";

test("Kie sends Gemini request and reconstructs only final answer text", async t=>{
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    assert.equal(url,"https://api.kie.ai/gemini/v1/models/gemini-4-neon:streamGenerateContent");
    assert.equal(options.headers.Authorization,"Bearer mock-key");
    const body=JSON.parse(options.body);
    assert.equal(body.contents[0].parts[0].text,"instructions\n\nchoices");
    assert.equal(body.stream,true);
    const frames=[
      {candidates:[{content:{parts:[{thought:true,text:"hidden"},{text:'{"ok":'}]}}]},
      {candidates:[{content:{parts:[{text:"true}"}]},finishReason:"STOP"}]},
      {usageMetadata:{}},
    ];
    return new Response(frames.map(f=>"data: "+JSON.stringify(f)+"\r\n\r\n").join("")+"data: [DONE]\n");
  });
  assert.deepEqual(JSON.parse(await kieGemini("mock-key","instructions","choices")),{ok:true});
});

test("Kie rejects HTTP 200 provider errors, truncated and blocked output",async t=>{
  for(const data of [{code:401},{candidates:[{content:{parts:[{text:"{}"}]}}]},
    {candidates:[{finishReason:"SAFETY",content:{parts:[{text:"{}"}]}}]}]){
    const mock=t.mock.method(globalThis,"fetch",async()=>Response.json(data));
    await assert.rejects(kieGemini("mock-key","instructions","choices"));
    mock.mock.restore();
  }
});
