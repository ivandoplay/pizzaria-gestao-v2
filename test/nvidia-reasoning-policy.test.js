import test from "node:test";
import assert from "node:assert/strict";
import {selectReasoningEffort} from "../supabase/functions/_shared/autonomy.js";
import {chat} from "../supabase/functions/_shared/integrations.js";

const model="nvidia/nemotron-3.5-super-vl-120b-a12b";

test("routine customer turns use low-latency reasoning",()=>{
  assert.equal(selectReasoningEffort({text:"Quero uma pizza grande de calabresa"}),"low");
  assert.equal(selectReasoningEffort({text:"Vocês aceitam Pix?"}),"low");
});

test("confirmation, compound edits and failed tools escalate reasoning",()=>{
  assert.equal(selectReasoningEffort({cart:{phase:"review"},text:"Sim"}),"high");
  assert.equal(selectReasoningEffort({text:"Quero meio a meio calabresa e portuguesa"}),"high");
  assert.equal(selectReasoningEffort({text:"Pode continuar",toolResults:[{ok:false,error:"VALIDATION"}]}),"high");
  assert.equal(selectReasoningEffort({cart:{pendingDrink:true},text:"A de 18 reais"}),"high");
  assert.equal(selectReasoningEffort({cart:{items:[{},{}]},text:"Pode adicionar"}),"high");
});

test("NVIDIA receives the selected reasoning effort and a bounded output budget",async()=>{
  for (const effort of ["low","high"]) {
    let body;
    const fetcher=async(url,init)=>{
      assert.match(url,/integrate\.api\.nvidia\.com/);
      body=JSON.parse(init.body);
      return {ok:true,status:200,json:async()=>({choices:[{finish_reason:"stop",message:{content:JSON.stringify({reply:"Tudo certo.",order:null})}}]})};
    };
    const result=await chat("nvidia",model,"test-key","Responda em JSON.",fetcher,"",[],0.2,undefined,effort);
    assert.equal(result.reply,"Tudo certo.");
    assert.equal(body.reasoning_effort,effort);
    assert.equal(body.max_tokens,4096);
    assert.equal(body.chat_template_kwargs,undefined);
  }
});
