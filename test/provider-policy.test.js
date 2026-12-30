import test from "node:test";
import assert from "node:assert/strict";
import {chat,providers,providerOrder,groqTranscriptionOnly,containsPersonalData,canProviderProcessPersonalData,privacyOptionsFor,transcribe} from "../supabase/functions/_shared/integrations.js";

test("NVIDIA, OpenRouter e Kilo são os motores conversacionais permitidos",()=>{
  assert.deepEqual(providers,["nvidia","openrouter","kilo"]);
  assert.deepEqual(providerOrder({provider:"nvidia",fallback:"openrouter"}),["nvidia","openrouter"]);
  assert.deepEqual(providerOrder({provider:"kilo",fallback:"none"}),["kilo"]);
  assert.equal(groqTranscriptionOnly,true);
});

test("Groq e Gemini não podem ser usados como motores conversacionais",async()=>{
  await assert.rejects(()=>chat("groq","llama-3.3-70b","test-key","prompt",async()=>{throw Error("network must not be called")}),/indisponível ou não configurado/);
  await assert.rejects(()=>chat("gemini","gemini-2.5-flash","test-key","prompt",async()=>{throw Error("network must not be called")}),/indisponível ou não configurado/);
});


test("PII is detected from checkout messages, previous identity prompts and stored cart fields",()=>{
 assert.equal(containsPersonalData("Meu nome é Ivan"),true);
 assert.equal(containsPersonalData("Rua das Flores, 123"),true);
 assert.equal(containsPersonalData("Meu telefone é (86) 99999-9999"),true);
 assert.equal(containsPersonalData("ivan@example.com"),true);
 assert.equal(containsPersonalData("123.456.789-09"),true);
 assert.equal(containsPersonalData("64000-000"),true);
 assert.equal(containsPersonalData("Ivan Silva",[{role:"assistant",text:"Qual é seu nome completo?"}]),true);
 assert.equal(containsPersonalData("Ivan, por favor",[],{awaiting:"name"}),true);
 assert.equal(containsPersonalData("Rua das Flores, 123",[],{awaiting:"address"}),true);
 assert.equal(containsPersonalData("Centro",[],{awaiting:"zone"}),true);
 assert.equal(containsPersonalData("123",[],{awaiting:"number"}),true);
 assert.equal(containsPersonalData("Centro",[{role:"assistant",text:"Qual é seu bairro?"}]),true);
 assert.equal(containsPersonalData("Quero uma pizza G",[{role:"assistant",text:"Qual é seu nome?"}]),false);
 assert.equal(containsPersonalData("Quero mais uma pizza",[],{customer:"Ivan",address:"Rua Exemplo 10",zone:"Centro"}),false);
 assert.equal(containsPersonalData("Quero mais uma pizza",[],{items:[{note:"sou alérgico a camarão"}]}),true);
 assert.equal(containsPersonalData("Quero uma pizza calabresa M"),false);
});
test("customer PII is routed only to verified OpenRouter ZDR-only; NVIDIA and Kilo free stay blocked",()=>{
 assert.equal(canProviderProcessPersonalData("nvidia",{OPENROUTER_ZDR_ONLY:true}),false);
 assert.equal(canProviderProcessPersonalData("kilo",{OPENROUTER_ZDR_ONLY:true}),false);
 assert.equal(canProviderProcessPersonalData("openrouter",{}),false);
 assert.equal(canProviderProcessPersonalData("openrouter",{OPENROUTER_ZDR_ONLY:true}),true);
 assert.deepEqual(privacyOptionsFor({OPENROUTER_ZDR_ONLY:"true"},"Meu nome é Ivan").flags,{OPENROUTER_ZDR_ONLY:true,GROQ_ZDR_ONLY:false,PF_SYNTHETIC_TEST_DATA:true});
});
test("chat fails closed before network when personal data would reach an unapproved free provider",async()=>{
 for(const provider of ["nvidia","kilo"])await assert.rejects(()=>chat(provider,"model","key","prompt",async()=>{throw Error("network must not be called")},"",[],0.2,undefined,"low",{sensitive:true,flags:{}}),/PRIVACY_ROUTE_BLOCKED/);
 await assert.rejects(()=>chat("openrouter","openrouter/free","key","prompt",async()=>{throw Error("network must not be called")},"",[],0.2,undefined,"low",{sensitive:true,flags:{OPENROUTER_ZDR_ONLY:false}}),/PRIVACY_ROUTE_BLOCKED/);
});

test("Groq transcription is blocked until account-level ZDR is confirmed",async()=>{
 await assert.rejects(()=>transcribe({raw:{key:{}}},{GROQ_API_KEY:"synthetic",GROQ_ZDR_ONLY:false},async()=>{throw Error("network must not be called")}),/PRIVACY_TRANSCRIPTION_BLOCKED/);
});
