import test from "node:test";
import assert from "node:assert/strict";
import {chat,providers,providerOrder,groqTranscriptionOnly,canProviderProcessPersonalData,providerPrivacyFlags} from "../supabase/functions/_shared/integrations.js";

test("NVIDIA, Kilo AI e OpenRouter são provedores conversacionais suportados",()=>{
  assert.deepEqual(providers,["nvidia","kilo","openrouter"]);
  assert.deepEqual(providerOrder({provider:"nvidia",fallback:"kilo"}),["nvidia","kilo"]);
  assert.deepEqual(providerOrder({provider:"openrouter",fallback:"nvidia"}),["openrouter","nvidia"]);
  assert.deepEqual(providerOrder({provider:"gemini",fallback:"groq"}),["nvidia"]);
  assert.equal(groqTranscriptionOnly,true);
});

test("Groq não pode ser usado como provedor de conversa",async()=>{
  await assert.rejects(()=>chat("groq","llama-3.3-70b","test-key","prompt",async()=>{throw Error("network must not be called")}),/Provedor ou modelo conversacional/);
});

test("rotas com dados pessoais exigem aprovação explícita por provedor",()=>{
  assert.equal(canProviderProcessPersonalData("nvidia",{}),false);
  assert.equal(canProviderProcessPersonalData("kilo",{}),false);
  assert.equal(canProviderProcessPersonalData("openrouter",{}),false);
  assert.equal(canProviderProcessPersonalData("kilo",{KILO_PII_APPROVED:true}),true);
  assert.equal(canProviderProcessPersonalData("openrouter",{OPENROUTER_PII_APPROVED:true}),true);
  assert.equal(canProviderProcessPersonalData("nvidia",{NVIDIA_PII_APPROVED:true}),true);
  assert.equal(canProviderProcessPersonalData("kilo",{PF_SYNTHETIC_TEST_DATA:true}),true);
});

test("Kilo e OpenRouter usam endpoints próprios e contrato JSON comum",async()=>{
  for(const [provider,host] of [["kilo","ai-gateway.kilo.ai"],["openrouter","openrouter.ai"]]){
    let body;
    const result=await chat(provider,"test/model","fake-key","prompt",async(url,opts)=>{
      assert.equal(new URL(url).hostname,host);
      body=JSON.parse(opts.body);
      return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content:'{"reply":"OK","order":null}'}}]})};
    });
    assert.equal(result.reply,"OK");
    assert.equal(body.model,"test/model");
    if(provider==="kilo"){
      assert.equal(body.response_format,undefined);
      assert.match(body.messages[0].content,/Contrato JSON obrigatório/);
    }else{
      assert.equal(body.response_format.type,"json_schema");
    }
    assert.equal(body.temperature,0.2);
  }
});

test("privacy approvals are read from explicitly supplied runtime configuration",()=>{
  const flags=providerPrivacyFlags({NVIDIA_PII_APPROVED:"true",KILO_PII_APPROVED:"1",OPENROUTER_PII_APPROVED:"false"});
  assert.equal(flags.NVIDIA_PII_APPROVED,true);
  assert.equal(flags.KILO_PII_APPROVED,true);
  assert.equal(flags.OPENROUTER_PII_APPROVED,false);
});
