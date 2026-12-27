import test from "node:test";
import assert from "node:assert/strict";
import {chat,providers,providerOrder,groqTranscriptionOnly} from "../supabase/functions/_shared/integrations.js";

test("NVIDIA is the only conversational provider",()=>{
  assert.deepEqual(providers,["nvidia"]);
  assert.deepEqual(providerOrder({provider:"gemini",fallback:"groq"}),["nvidia"]);
  assert.equal(groqTranscriptionOnly,true);
});

test("Groq and Gemini cannot be used as conversational model providers",async()=>{
  await assert.rejects(()=>chat("groq","llama-3.3-70b","test-key","prompt",async()=>{throw Error("network must not be called")}),/somente NVIDIA/);
  await assert.rejects(()=>chat("gemini","gemini-2.5-flash","test-key","prompt",async()=>{throw Error("network must not be called")}),/somente NVIDIA/);
});
