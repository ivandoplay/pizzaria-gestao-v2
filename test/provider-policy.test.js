import test from "node:test";
import assert from "node:assert/strict";
import {chat,providers,providerOrder,groqTranscriptionOnly} from "../supabase/functions/_shared/integrations.js";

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
