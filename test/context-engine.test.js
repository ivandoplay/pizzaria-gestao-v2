import test from "node:test";
import assert from "node:assert/strict";
import {selectConversationContext} from "../supabase/functions/_shared/context-engine.js";
import {buildTurnContext} from "../supabase/functions/_shared/orchestrator.js";

test("short replies recover the latest question and contextual skill",()=>{
 const result=selectConversationContext({
  message:"a segunda",
  history:[{role:"assistant",text:"Qual bebida você prefere, Coca-Cola ou Guaraná?"}],
  cart:{phase:"collect",awaiting:"drink",lastQuestion:"Qual bebida você prefere, Coca-Cola ou Guaraná?",items:[]}
 });
 assert.equal(result.intent,"short_contextual_reply");
 assert.equal(result.conversationState.lastAssistantQuestion,"Qual bebida você prefere, Coca-Cola ou Guaraná?");
 assert.ok(result.selectedSkills.some(x=>x.id==="context_short_reply"));
});

test("active cart context is preserved during parallel questions",()=>{
 const result=selectConversationContext({
  message:"aceita Pix?",
  history:[{role:"assistant",text:"Qual tamanho você prefere?"}],
  cart:{phase:"collect",awaiting:"size",items:[{product:1,qty:1,size:null}]}
 });
 assert.equal(result.conversationState.hasActiveCart,true);
 assert.ok(result.selectedSkills.some(x=>x.id==="context_cart_continuity"));
 assert.ok(result.selectedSkills.some(x=>x.id==="context_payment"));
});

test("personal data embedded in the previous question is not repeated into context",()=>{
 const result=selectConversationContext({
  message:"sim",
  history:[{role:"assistant",text:"O endereço é Rua das Flores 25, Centro?"}],
  cart:{phase:"collect",awaiting:"address",address:"Rua das Flores 25",zone:"Centro",items:[]}
 });
 assert.equal(result.conversationState.lastAssistantQuestion,null);
});

test("audio and photo skills are selected only when media flags are present",()=>{
 const audio=selectConversationContext({message:"transcrição",hasAudio:true});
 const photo=selectConversationContext({message:"foto",hasPhoto:true});
 assert.ok(audio.selectedSkills.some(x=>x.id==="context_audio"));
 assert.ok(photo.selectedSkills.some(x=>x.id==="context_photo"));
 assert.ok(audio.selectedSkills.length<=7);
 assert.ok(photo.selectedSkills.length<=7);
});

test("trusted turn context exposes bounded autonomy and explicitly disables human handoff",()=>{
 const context=buildTurnContext({products:[],pizzaSizes:[],zones:[]},{items:[],phase:"collect"},"Quero pedir",{
  history:[],agentRuntime:{modelRound:3,toolActionsUsed:4}
 });
 assert.equal(context.agentRuntime.mode,"autonomous");
 assert.equal(context.agentRuntime.modelRound,3);
 assert.equal(context.agentRuntime.toolActionsUsed,4);
 assert.equal(context.policies.humanHandoffAvailable,false);
});
